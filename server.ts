import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { WebSocketServer, WebSocket } from 'ws';
import { createGameState, applyOrder, stepGameState } from './src/game/engine.ts';
import { FactionId, GameConfig, GameState, MultiplayerRoomInfo, PlayerOrder } from './src/game/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

interface PlayerSession {
  id: string;
  ws: WebSocket;
  callsign: string;
  elo: number;
  wins: number;
  losses: number;
  roomId: string | null;
}

interface RoomPlayer {
  sessionId: string;
  callsign: string;
  elo: number;
  faction: FactionId;
  ready: boolean;
}

interface GameRoom {
  roomId: string;
  name: string;
  ranked: boolean;
  mapId: string;
  startingFunds: number;
  fogOfWar: boolean;
  incomeMultiplier: number;
  status: 'waiting' | 'playing';
  players: RoomPlayer[];
  state: GameState | null;
  intervalId: ReturnType<typeof setInterval> | null;
}

interface LeaderboardEntry {
  callsign: string;
  elo: number;
  wins: number;
  losses: number;
}

const sessions = new Map<WebSocket, PlayerSession>();
const rooms = new Map<string, GameRoom>();
const rankedQueue: PlayerSession[] = [];
const leaderboard = new Map<string, LeaderboardEntry>();

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LB_FILE = path.join(DATA_DIR, 'leaderboard.json');

function loadLeaderboard(): void {
  try {
    if (fs.existsSync(LB_FILE)) {
      const raw = JSON.parse(fs.readFileSync(LB_FILE, 'utf-8')) as LeaderboardEntry[];
      for (const entry of raw) {
        leaderboard.set(entry.callsign.toLowerCase(), entry);
      }
    }
  } catch {
    // Ignore storage read issues in read-only sandboxes
  }
}

function saveLeaderboard(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(LB_FILE, JSON.stringify(Array.from(leaderboard.values()), null, 2));
  } catch {
    // Ignore write issues
  }
}

loadLeaderboard();

function getOrCreateProfile(callsign: string): LeaderboardEntry {
  const clean = callsign.trim().slice(0, 24) || 'Commander';
  const key = clean.toLowerCase();
  const existing = leaderboard.get(key);
  if (existing) return existing;
  const created: LeaderboardEntry = { callsign: clean, elo: 1200, wins: 0, losses: 0 };
  leaderboard.set(key, created);
  saveLeaderboard();
  return created;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getRoomSummaries(): MultiplayerRoomInfo[] {
  return Array.from(rooms.values())
    .filter((r) => !r.ranked)
    .map((r) => ({
      roomId: r.roomId,
      name: r.name,
      hostName: r.players[0]?.callsign || 'Host',
      mapId: r.mapId,
      playerCount: r.players.length,
      maxPlayers: 2,
      status: r.status,
      ranked: r.ranked,
    }));
}

function getTopLeaderboard(): LeaderboardEntry[] {
  return Array.from(leaderboard.values())
    .sort((a, b) => b.elo - a.elo)
    .slice(0, 15);
}

function broadcastLobbyUpdate(): void {
  const roomList = getRoomSummaries();
  const lb = getTopLeaderboard();
  for (const s of sessions.values()) {
    sendJson(s.ws, {
      type: 'lobby_update',
      rooms: roomList,
      queueSize: rankedQueue.length,
      leaderboard: lb,
    });
  }
}

function findSessionById(id: string): PlayerSession | undefined {
  for (const s of sessions.values()) {
    if (s.id === id) return s;
  }
  return undefined;
}

function broadcastToRoom(room: GameRoom, payload: unknown): void {
  for (const rp of room.players) {
    const s = findSessionById(rp.sessionId);
    if (s) sendJson(s.ws, payload);
  }
}

function startRoomSimulation(room: GameRoom): void {
  const config: GameConfig = {
    mode: room.ranked ? 'ranked_mp' : 'custom_mp',
    mapId: room.mapId,
    startingFunds: room.startingFunds,
    incomeMultiplier: room.incomeMultiplier,
    fogOfWar: room.fogOfWar,
    weather: 'clear',
    aiDifficulty: 'commander',
    unitCap: 120,
    playerFaction: 'coalition',
  };
  room.status = 'playing';
  room.state = createGameState(config);

  for (const rp of room.players) {
    const s = findSessionById(rp.sessionId);
    const opponent = room.players.find((p) => p.sessionId !== rp.sessionId);
    if (s) {
      sendJson(s.ws, {
        type: 'match_started',
        roomId: room.roomId,
        ranked: room.ranked,
        faction: rp.faction,
        opponentCallsign: opponent?.callsign || 'Opponent',
        opponentElo: opponent?.elo || 1200,
        state: room.state,
      });
    }
  }

  broadcastLobbyUpdate();

  room.intervalId = setInterval(() => {
    if (!room.state) return;
    stepGameState(room.state, 0.05);

    const deltaPayload = {
      type: 'state_sync',
      tick: room.state.tick,
      elapsed: room.state.elapsed,
      units: room.state.units,
      projectiles: room.state.projectiles,
      wreckages: room.state.wreckages,
      smokeClouds: room.state.smokeClouds,
      effects: room.state.effects,
      economy: room.state.economy,
      winner: room.state.winner,
      winReason: room.state.winReason,
      oilNodes: room.state.map.oilNodes,
    };
    broadcastToRoom(room, deltaPayload);

    if (room.state.winner) {
      finishRoomMatch(room, room.state.winner, room.state.winReason || 'Victory achieved.');
    }
  }, 50);
}

function finishRoomMatch(room: GameRoom, winner: FactionId, reason: string): void {
  if (room.intervalId) {
    clearInterval(room.intervalId);
    room.intervalId = null;
  }

  const p1 = room.players[0];
  const p2 = room.players[1];

  if (room.ranked && p1 && p2) {
    const prof1 = getOrCreateProfile(p1.callsign);
    const prof2 = getOrCreateProfile(p2.callsign);
    const expected1 = 1 / (1 + Math.pow(10, (prof2.elo - prof1.elo) / 400));
    const score1 = winner === p1.faction ? 1 : 0;
    const delta1 = Math.round(32 * (score1 - expected1));
    const delta2 = -delta1;

    prof1.elo = Math.max(400, prof1.elo + delta1);
    prof2.elo = Math.max(400, prof2.elo + delta2);
    if (winner === p1.faction) {
      prof1.wins += 1;
      prof2.losses += 1;
    } else {
      prof2.wins += 1;
      prof1.losses += 1;
    }
    saveLeaderboard();

    const s1 = findSessionById(p1.sessionId);
    const s2 = findSessionById(p2.sessionId);
    if (s1) {
      s1.elo = prof1.elo;
      s1.wins = prof1.wins;
      s1.losses = prof1.losses;
      sendJson(s1.ws, { type: 'match_over', winner, reason, eloDelta: delta1, newElo: prof1.elo });
    }
    if (s2) {
      s2.elo = prof2.elo;
      s2.wins = prof2.wins;
      s2.losses = prof2.losses;
      sendJson(s2.ws, { type: 'match_over', winner, reason, eloDelta: delta2, newElo: prof2.elo });
    }
  } else {
    broadcastToRoom(room, { type: 'match_over', winner, reason, eloDelta: 0 });
  }

  room.status = 'waiting';
  room.state = null;
  for (const rp of room.players) {
    rp.ready = false;
  }
  broadcastLobbyUpdate();
}

function leaveCurrentRoom(session: PlayerSession): void {
  const qIdx = rankedQueue.findIndex((s) => s.id === session.id);
  if (qIdx !== -1) rankedQueue.splice(qIdx, 1);

  if (!session.roomId) return;
  const room = rooms.get(session.roomId);
  session.roomId = null;
  if (!room) return;

  const leavingPlayer = room.players.find((p) => p.sessionId === session.id);
  room.players = room.players.filter((p) => p.sessionId !== session.id);

  if (room.status === 'playing' && room.state && leavingPlayer) {
    const otherFaction: FactionId = leavingPlayer.faction === 'coalition' ? 'opfor' : 'coalition';
    room.state.winner = otherFaction;
    room.state.winReason = `${leavingPlayer.callsign} disconnected from the theater.`;
    finishRoomMatch(room, otherFaction, room.state.winReason);
  }

  if (room.players.length === 0) {
    if (room.intervalId) clearInterval(room.intervalId);
    rooms.delete(room.roomId);
  } else {
    room.players[0].faction = 'coalition';
    broadcastToRoom(room, { type: 'room_state', room: serializeRoom(room) });
  }
  broadcastLobbyUpdate();
}

function serializeRoom(room: GameRoom) {
  return {
    roomId: room.roomId,
    name: room.name,
    ranked: room.ranked,
    mapId: room.mapId,
    startingFunds: room.startingFunds,
    fogOfWar: room.fogOfWar,
    incomeMultiplier: room.incomeMultiplier,
    status: room.status,
    players: room.players,
  };
}

async function bootstrap() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, playersOnline: sessions.size, activeRooms: rooms.size });
  });

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    const sessionId = `p_${Math.random().toString(36).slice(2, 10)}`;
    const defaultProfile = getOrCreateProfile(`Commander-${sessionId.slice(-4).toUpperCase()}`);
    const session: PlayerSession = {
      id: sessionId,
      ws,
      callsign: defaultProfile.callsign,
      elo: defaultProfile.elo,
      wins: defaultProfile.wins,
      losses: defaultProfile.losses,
      roomId: null,
    };
    sessions.set(ws, session);

    sendJson(ws, {
      type: 'welcome',
      playerId: session.id,
      callsign: session.callsign,
      elo: session.elo,
      wins: session.wins,
      losses: session.losses,
      rooms: getRoomSummaries(),
      queueSize: rankedQueue.length,
      leaderboard: getTopLeaderboard(),
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        switch (msg.type) {
          case 'auth': {
            const prof = getOrCreateProfile(String(msg.callsign || 'Commander'));
            session.callsign = prof.callsign;
            session.elo = prof.elo;
            session.wins = prof.wins;
            session.losses = prof.losses;
            sendJson(ws, {
              type: 'profile_updated',
              callsign: session.callsign,
              elo: session.elo,
              wins: session.wins,
              losses: session.losses,
              leaderboard: getTopLeaderboard(),
            });
            break;
          }

          case 'join_ranked': {
            leaveCurrentRoom(session);
            if (!rankedQueue.some((s) => s.id === session.id)) {
              rankedQueue.push(session);
            }
            if (rankedQueue.length >= 2) {
              const p1 = rankedQueue.shift()!;
              const p2 = rankedQueue.shift()!;
              const roomId = `RNK-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
              const rankedMaps = ['desert_basin', 'iron_corridor', 'black_sea_littoral', 'alpine_pass'];
              const chosenMap = rankedMaps[Math.floor(Math.random() * rankedMaps.length)];
              const room: GameRoom = {
                roomId,
                name: 'Ranked 1v1 Theater',
                ranked: true,
                mapId: chosenMap,
                startingFunds: 2000,
                fogOfWar: true,
                incomeMultiplier: 1.0,
                status: 'waiting',
                players: [
                  { sessionId: p1.id, callsign: p1.callsign, elo: p1.elo, faction: 'coalition', ready: true },
                  { sessionId: p2.id, callsign: p2.callsign, elo: p2.elo, faction: 'opfor', ready: true },
                ],
                state: null,
                intervalId: null,
              };
              rooms.set(roomId, room);
              p1.roomId = roomId;
              p2.roomId = roomId;
              startRoomSimulation(room);
            } else {
              broadcastLobbyUpdate();
            }
            break;
          }

          case 'leave_ranked': {
            const idx = rankedQueue.findIndex((s) => s.id === session.id);
            if (idx !== -1) rankedQueue.splice(idx, 1);
            broadcastLobbyUpdate();
            break;
          }

          case 'create_room': {
            leaveCurrentRoom(session);
            const roomId = Math.random().toString(36).slice(2, 7).toUpperCase();
            const room: GameRoom = {
              roomId,
              name: String(msg.name || `${session.callsign}'s Skirmish`).slice(0, 36),
              ranked: false,
              mapId: String(msg.mapId || 'desert_basin'),
              startingFunds: Math.max(800, Math.min(8000, Number(msg.startingFunds) || 2000)),
              fogOfWar: msg.fogOfWar !== false,
              incomeMultiplier: Math.max(0.5, Math.min(2.5, Number(msg.incomeMultiplier) || 1)),
              status: 'waiting',
              players: [
                { sessionId: session.id, callsign: session.callsign, elo: session.elo, faction: 'coalition', ready: true },
              ],
              state: null,
              intervalId: null,
            };
            rooms.set(roomId, room);
            session.roomId = roomId;
            sendJson(ws, { type: 'room_state', room: serializeRoom(room) });
            broadcastLobbyUpdate();
            break;
          }

          case 'join_room': {
            const targetId = String(msg.roomId || '').trim().toUpperCase();
            const room = rooms.get(targetId);
            if (!room || room.status !== 'waiting' || room.players.length >= 2) {
              sendJson(ws, { type: 'error', message: 'Room is unavailable or full.' });
              return;
            }
            leaveCurrentRoom(session);
            session.roomId = room.roomId;
            room.players.push({
              sessionId: session.id,
              callsign: session.callsign,
              elo: session.elo,
              faction: 'opfor',
              ready: false,
            });
            broadcastToRoom(room, { type: 'room_state', room: serializeRoom(room) });
            broadcastLobbyUpdate();
            break;
          }

          case 'leave_room': {
            leaveCurrentRoom(session);
            sendJson(ws, { type: 'room_left' });
            break;
          }

          case 'toggle_ready': {
            if (!session.roomId) return;
            const room = rooms.get(session.roomId);
            if (!room || room.status !== 'waiting') return;
            const rp = room.players.find((p) => p.sessionId === session.id);
            if (rp) rp.ready = !rp.ready;
            broadcastToRoom(room, { type: 'room_state', room: serializeRoom(room) });
            break;
          }

          case 'start_match': {
            if (!session.roomId) return;
            const room = rooms.get(session.roomId);
            if (!room || room.status !== 'waiting') return;
            if (room.players.length < 2) {
              sendJson(ws, { type: 'error', message: 'Waiting for second commander to join.' });
              return;
            }
            startRoomSimulation(room);
            break;
          }

          case 'order': {
            if (!session.roomId) return;
            const room = rooms.get(session.roomId);
            if (!room || !room.state || room.status !== 'playing') return;
            const rp = room.players.find((p) => p.sessionId === session.id);
            if (!rp) return;
            const order = msg.order as PlayerOrder;
            if (!order || order.faction !== rp.faction) return;
            applyOrder(room.state, order);
            break;
          }

          case 'surrender': {
            if (!session.roomId) return;
            const room = rooms.get(session.roomId);
            if (!room || !room.state || room.status !== 'playing') return;
            const rp = room.players.find((p) => p.sessionId === session.id);
            if (!rp) return;
            const winner: FactionId = rp.faction === 'coalition' ? 'opfor' : 'coalition';
            room.state.winner = winner;
            room.state.winReason = `${rp.callsign} surrendered the sector.`;
            finishRoomMatch(room, winner, room.state.winReason);
            break;
          }
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(session);
      sessions.delete(ws);
      broadcastLobbyUpdate();
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Iron Doctrine server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap();
