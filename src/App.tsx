import { useEffect, useRef, useState } from 'react';
import { DEFAULT_OPTIONS, CONQUEST_MISSIONS } from './game/catalog.ts';
import { tacticalAudio } from './game/audio.ts';
import {
  FactionId,
  GameConfig,
  GameOptions,
  GameState,
  MultiplayerRoomInfo,
  PlayerOrder,
} from './game/types.ts';
import { MainMenu } from './components/MainMenu.tsx';
import { PlayHub, LeaderboardEntry, LobbyRoomState, MultiplayerContextProps } from './components/PlayHub.tsx';
import { OptionsModal } from './components/OptionsModal.tsx';
import { HowToPlayModal } from './components/HowToPlayModal.tsx';
import { AboutModal } from './components/AboutModal.tsx';
import { BattlefieldScreen } from './components/BattlefieldScreen.tsx';

type ScreenView = 'menu' | 'play' | 'battle';

const OPTIONS_STORAGE_KEY = 'iron_doctrine_options_v1';
const PROGRESS_STORAGE_KEY = 'iron_doctrine_conquest_v1';

function loadOptions(): GameOptions {
  try {
    const raw = localStorage.getItem(OPTIONS_STORAGE_KEY);
    if (raw) return { ...DEFAULT_OPTIONS, ...JSON.parse(raw) };
  } catch {
    // ignore storage failures
  }
  return { ...DEFAULT_OPTIONS };
}

function loadCompletedMissions(): string[] {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

export default function App() {
  const [screen, setScreen] = useState<ScreenView>('menu');
  const [options, setOptions] = useState<GameOptions>(loadOptions);
  const [showOptions, setShowOptions] = useState<boolean>(false);
  const [showManual, setShowManual] = useState<boolean>(false);
  const [showAbout, setShowAbout] = useState<boolean>(false);
  const [completedMissions, setCompletedMissions] = useState<string[]>(loadCompletedMissions);

  // Solo match config
  const [soloConfig, setSoloConfig] = useState<GameConfig | null>(null);

  // WebSocket Multiplayer state
  const wsRef = useRef<WebSocket | null>(null);
  const mpStateRef = useRef<GameState | null>(null);
  const [mpInitialState, setMpInitialState] = useState<GameState | null>(null);
  const [isMpMatch, setIsMpMatch] = useState<boolean>(false);
  const [mpFaction, setMpFaction] = useState<FactionId>('coalition');
  const [mpOpponent, setMpOpponent] = useState<string>('');
  const [eloResult, setEloResult] = useState<{ eloDelta: number; newElo?: number } | null>(null);

  const [connected, setConnected] = useState<boolean>(false);
  const [playerId, setPlayerId] = useState<string>('');
  const [callsign, setCallsign] = useState<string>('Commander');
  const [elo, setElo] = useState<number>(1200);
  const [wins, setWins] = useState<number>(0);
  const [losses, setLosses] = useState<number>(0);
  const [inRankedQueue, setInRankedQueue] = useState<boolean>(false);
  const [queueSize, setQueueSize] = useState<number>(0);
  const [rooms, setRooms] = useState<MultiplayerRoomInfo[]>([]);
  const [currentRoom, setCurrentRoom] = useState<LobbyRoomState | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync audio volume with options
  useEffect(() => {
    tacticalAudio.setVolume(options.sfxVolume, options.radioVoiceConfirm);
  }, [options]);

  // Persistent WebSocket Connection to /ws
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setErrorMsg(null);
        const savedCallsign = localStorage.getItem('iron_doctrine_callsign');
        if (savedCallsign) {
          ws.send(JSON.stringify({ type: 'auth', callsign: savedCallsign }));
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          switch (msg.type) {
            case 'welcome':
              setPlayerId(msg.playerId);
              setCallsign(msg.callsign);
              setElo(msg.elo);
              setWins(msg.wins);
              setLosses(msg.losses);
              setRooms(msg.rooms || []);
              setQueueSize(msg.queueSize || 0);
              setLeaderboard(msg.leaderboard || []);
              break;
            case 'profile_updated':
              setCallsign(msg.callsign);
              setElo(msg.elo);
              setWins(msg.wins);
              setLosses(msg.losses);
              setLeaderboard(msg.leaderboard || []);
              break;
            case 'lobby_update':
              setRooms(msg.rooms || []);
              setQueueSize(msg.queueSize || 0);
              if (msg.leaderboard) setLeaderboard(msg.leaderboard);
              break;
            case 'room_state':
              setCurrentRoom(msg.room);
              setErrorMsg(null);
              break;
            case 'room_left':
              setCurrentRoom(null);
              break;
            case 'error':
              setErrorMsg(msg.message);
              break;
            case 'match_started':
              setInRankedQueue(false);
              setIsMpMatch(true);
              setMpFaction(msg.faction);
              setMpOpponent(`${msg.opponentCallsign} (${msg.opponentElo} ELO)`);
              setEloResult(null);
              mpStateRef.current = msg.state;
              setMpInitialState(msg.state);
              setSoloConfig(null);
              setScreen('battle');
              break;
            case 'state_sync':
              if (mpStateRef.current) {
                mpStateRef.current.tick = msg.tick;
                mpStateRef.current.elapsed = msg.elapsed;
                mpStateRef.current.units = msg.units;
                mpStateRef.current.projectiles = msg.projectiles;
                mpStateRef.current.wreckages = msg.wreckages;
                if (msg.smokeClouds) mpStateRef.current.smokeClouds = msg.smokeClouds;
                mpStateRef.current.effects = msg.effects;
                mpStateRef.current.economy = msg.economy;
                mpStateRef.current.winner = msg.winner;
                mpStateRef.current.winReason = msg.winReason;
                if (msg.oilNodes) {
                  mpStateRef.current.map.oilNodes = msg.oilNodes;
                }
              }
              break;
            case 'match_over':
              if (mpStateRef.current) {
                mpStateRef.current.winner = msg.winner;
                mpStateRef.current.winReason = msg.reason;
              }
              setEloResult({ eloDelta: msg.eloDelta || 0, newElo: msg.newElo });
              if (msg.newElo) setElo(msg.newElo);
              break;
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        setConnected(false);
        setInRankedQueue(false);
        if (!closedByUnmount) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const sendWs = (payload: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const handleSaveOptions = (next: GameOptions) => {
    setOptions(next);
    try {
      localStorage.setItem(OPTIONS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleMatchEnd = (winner: FactionId, missionId?: string) => {
    if (missionId && winner === 'coalition') {
      setCompletedMissions((prev) => {
        if (prev.includes(missionId)) return prev;
        const next = [...prev, missionId];
        try {
          localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    }
  };

  const multiplayerCtx: MultiplayerContextProps = {
    connected,
    playerId,
    callsign,
    elo,
    wins,
    losses,
    inRankedQueue,
    queueSize,
    rooms,
    currentRoom,
    leaderboard,
    errorMsg,
    onUpdateCallsign: (name) => {
      localStorage.setItem('iron_doctrine_callsign', name);
      sendWs({ type: 'auth', callsign: name });
    },
    onJoinRanked: () => {
      setInRankedQueue(true);
      sendWs({ type: 'join_ranked' });
    },
    onLeaveRanked: () => {
      setInRankedQueue(false);
      sendWs({ type: 'leave_ranked' });
    },
    onCreateRoom: (cfg) => {
      sendWs({ type: 'create_room', ...cfg });
    },
    onJoinRoom: (roomId) => {
      sendWs({ type: 'join_room', roomId });
    },
    onLeaveRoom: () => {
      sendWs({ type: 'leave_room' });
      setCurrentRoom(null);
    },
    onToggleReady: () => {
      sendWs({ type: 'toggle_ready' });
    },
    onStartMpMatch: () => {
      sendWs({ type: 'start_match' });
    },
  };

  return (
    <div className="w-full h-full overflow-hidden bg-[#0e1217]">
      {screen === 'menu' && (
        <MainMenu
          onOpenPlay={() => setScreen('play')}
          onOpenOptions={() => setShowOptions(true)}
          onOpenHowToPlay={() => setShowManual(true)}
          onOpenAbout={() => setShowAbout(true)}
          completedCount={completedMissions.length}
          totalMissions={CONQUEST_MISSIONS.length}
        />
      )}

      {screen === 'play' && (
        <PlayHub
          completedMissions={completedMissions}
          multiplayer={multiplayerCtx}
          onBack={() => setScreen('menu')}
          onStartSoloGame={(cfg) => {
            setIsMpMatch(false);
            setMpOpponent('');
            setEloResult(null);
            setSoloConfig(cfg);
            setScreen('battle');
          }}
        />
      )}

      {screen === 'battle' && (
        <BattlefieldScreen
          soloConfig={soloConfig}
          initialMpState={mpInitialState}
          mpStateRef={mpStateRef}
          isMultiplayer={isMpMatch}
          playerFaction={isMpMatch ? mpFaction : soloConfig?.playerFaction || 'coalition'}
          opponentLabel={isMpMatch ? mpOpponent : `${soloConfig?.aiDifficulty?.toUpperCase() || 'AI'} Commander`}
          eloResult={eloResult}
          options={options}
          onSendMpOrder={(order: PlayerOrder) => sendWs({ type: 'order', order })}
          onSurrenderMp={() => sendWs({ type: 'surrender' })}
          onOpenOptions={() => setShowOptions(true)}
          onOpenManual={() => setShowManual(true)}
          onMatchEnd={handleMatchEnd}
          onExitBattle={() => {
            if (isMpMatch) {
              sendWs({ type: 'leave_room' });
              setCurrentRoom(null);
              mpStateRef.current = null;
            }
            setScreen('play');
          }}
        />
      )}

      {showOptions && (
        <OptionsModal
          options={options}
          onSave={handleSaveOptions}
          onClose={() => setShowOptions(false)}
        />
      )}

      {showManual && <HowToPlayModal onClose={() => setShowManual(false)} />}

      {showAbout && <AboutModal onClose={() => setShowAbout(false)} />}
    </div>
  );
}
