import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Globe,
  Sliders,
  Trophy,
  Users,
  Plus,
  LogIn,
  Shield,
  CloudSun,
} from 'lucide-react';
import { CONQUEST_MISSIONS } from '../game/catalog.ts';
import { GAME_MAPS } from '../game/maps.ts';
import {
  AIDifficulty,
  ConquestMission,
  FactionId,
  GameConfig,
  MultiplayerRoomInfo,
  WeatherType,
} from '../game/types.ts';
import { tacticalAudio } from '../game/audio.ts';

export type PlayTab = 'conquest' | 'multiplayer' | 'custom';

export interface LobbyRoomState {
  roomId: string;
  name: string;
  ranked: boolean;
  mapId: string;
  startingFunds: number;
  fogOfWar: boolean;
  incomeMultiplier: number;
  status: 'waiting' | 'playing';
  players: {
    sessionId: string;
    callsign: string;
    elo: number;
    faction: FactionId;
    ready: boolean;
  }[];
}

export interface LeaderboardEntry {
  callsign: string;
  elo: number;
  wins: number;
  losses: number;
}

export interface MultiplayerContextProps {
  connected: boolean;
  playerId: string;
  callsign: string;
  elo: number;
  wins: number;
  losses: number;
  inRankedQueue: boolean;
  queueSize: number;
  rooms: MultiplayerRoomInfo[];
  currentRoom: LobbyRoomState | null;
  leaderboard: LeaderboardEntry[];
  errorMsg: string | null;
  onUpdateCallsign: (name: string) => void;
  onJoinRanked: () => void;
  onLeaveRanked: () => void;
  onCreateRoom: (cfg: {
    name: string;
    mapId: string;
    startingFunds: number;
    fogOfWar: boolean;
    incomeMultiplier: number;
  }) => void;
  onJoinRoom: (roomId: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onStartMpMatch: () => void;
}

interface PlayHubProps {
  initialTab?: PlayTab;
  completedMissions: string[];
  multiplayer: MultiplayerContextProps;
  onBack: () => void;
  onStartSoloGame: (config: GameConfig) => void;
}

export const PlayHub: React.FC<PlayHubProps> = ({
  initialTab = 'conquest',
  completedMissions,
  multiplayer,
  onBack,
  onStartSoloGame,
}) => {
  const [tab, setTab] = useState<PlayTab>(initialTab);
  const [selectedMission, setSelectedMission] = useState<ConquestMission>(CONQUEST_MISSIONS[0]);

  // Custom Skirmish state
  const [customMapId, setCustomMapId] = useState<string>(GAME_MAPS[0].id);
  const [customFaction, setCustomFaction] = useState<FactionId>('coalition');
  const [customDiff, setCustomDiff] = useState<AIDifficulty>('veteran');
  const [customFunds, setCustomFunds] = useState<number>(2000);
  const [customIncome, setCustomIncome] = useState<number>(1.0);
  const [customWeather, setCustomWeather] = useState<WeatherType>('clear');
  const [customFog, setCustomFog] = useState<boolean>(true);
  const [customCap, setCustomCap] = useState<number>(100);

  // Multiplayer UI state
  const [callsignInput, setCallsignInput] = useState<string>(multiplayer.callsign);
  const [joinCode, setJoinCode] = useState<string>('');
  const [newRoomName, setNewRoomName] = useState<string>('Tactical 1v1');
  const [newRoomMap, setNewRoomMap] = useState<string>('desert_basin');
  const [newRoomFunds, setNewRoomFunds] = useState<number>(2000);
  const [newRoomFog, setNewRoomFog] = useState<boolean>(true);

  const launchConquest = () => {
    tacticalAudio.playClick();
    onStartSoloGame({
      mode: 'conquest',
      mapId: selectedMission.mapId,
      startingFunds: selectedMission.startingFunds,
      incomeMultiplier: 1.0,
      fogOfWar: true,
      weather: selectedMission.weather,
      aiDifficulty: selectedMission.difficulty,
      unitCap: 110,
      playerFaction: 'coalition',
      missionId: selectedMission.id,
    });
  };

  const launchCustom = () => {
    tacticalAudio.playClick();
    onStartSoloGame({
      mode: 'custom',
      mapId: customMapId,
      startingFunds: customFunds,
      incomeMultiplier: customIncome,
      fogOfWar: customFog,
      weather: customWeather,
      aiDifficulty: customDiff,
      unitCap: customCap,
      playerFaction: customFaction,
    });
  };

  const launchRankedPractice = () => {
    tacticalAudio.playClick();
    const randomMap = GAME_MAPS[Math.floor(Math.random() * GAME_MAPS.length)];
    onStartSoloGame({
      mode: 'custom',
      mapId: randomMap.id,
      startingFunds: 2000,
      incomeMultiplier: 1.0,
      fogOfWar: true,
      weather: 'clear',
      aiDifficulty: 'commander',
      unitCap: 120,
      playerFaction: 'coalition',
    });
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#0e1217] text-slate-100">
      {/* Header */}
      <header className="flex items-center justify-between gap-6 px-6 py-4 border-b border-white/10 bg-[#12171e]">
        <div className="flex items-center gap-4">
          <button
            onClick={() => {
              tacticalAudio.playClick();
              onBack();
            }}
            className="flex items-center gap-2 px-3 py-1.5 text-sm text-slate-300 hover:text-white border border-white/10 rounded hover:bg-white/5 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Menu</span>
          </button>
          <h1 className="font-display text-2xl font-bold tracking-wide text-white whitespace-nowrap">
            Play Operations
          </h1>
        </div>

        {/* Play Mode Segmented Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#1b222c] border border-white/10 rounded-lg">
          <button
            onClick={() => {
              tacticalAudio.playClick();
              setTab('conquest');
            }}
            className={`flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'conquest'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Conquest</span>
          </button>
          <button
            onClick={() => {
              tacticalAudio.playClick();
              setTab('multiplayer');
            }}
            className={`flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'multiplayer'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe className="w-4 h-4" />
            <span>Ranked / Multiplayer</span>
          </button>
          <button
            onClick={() => {
              tacticalAudio.playClick();
              setTab('custom');
            }}
            className={`flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'custom'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Custom</span>
          </button>
        </div>

        <div className="hidden lg:flex items-center gap-3 text-xs text-slate-400 whitespace-nowrap">
          <span>Callsign: {multiplayer.callsign}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular text-amber-400">ELO {multiplayer.elo}</span>
        </div>
      </header>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-6 md:p-8">
        {/* ==================== CONQUEST TAB ==================== */}
        {tab === 'conquest' && (
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Mission List */}
            <div className="lg:col-span-5 space-y-3">
              <div className="pb-2 border-b border-white/10">
                <h2 className="font-display text-xl font-semibold text-white">Theater Campaign</h2>
                <p className="text-xs text-slate-400">
                  Progressively escalating real-world combat operations
                </p>
              </div>
              {CONQUEST_MISSIONS.map((m) => {
                const isSelected = m.id === selectedMission.id;
                const isDone = completedMissions.includes(m.id);
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      tacticalAudio.playClick();
                      setSelectedMission(m);
                    }}
                    className={`w-full text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1c2430] border-amber-500/70'
                        : 'bg-[#141920] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
                      <span>{m.theater}</span>
                      {isDone ? (
                        <span className="flex items-center gap-1 text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Cleared
                        </span>
                      ) : (
                        <span className="capitalize text-amber-400">{m.difficulty}</span>
                      )}
                    </div>
                    <div className="font-display text-lg font-bold text-white">{m.title}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{m.codename}</div>
                  </button>
                );
              })}
            </div>

            {/* Selected Mission Briefing */}
            <div className="lg:col-span-7 bg-[#141920] border border-white/10 rounded-lg overflow-hidden flex flex-col">
              <div className="relative h-56 bg-[#0d1116]">
                <img
                  src={selectedMission.image}
                  alt={selectedMission.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#141920] via-black/35 to-transparent" />
                <div className="absolute bottom-4 left-6 right-6">
                  <div className="text-xs font-medium text-amber-400 mb-1">
                    {selectedMission.codename} · {selectedMission.theater}
                  </div>
                  <h3 className="font-display text-3xl font-bold text-white">
                    {selectedMission.title}
                  </h3>
                </div>
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 border-b border-white/10 pb-3">
                    <span>Difficulty: <strong className="text-white capitalize">{selectedMission.difficulty}</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>Starting Funds: <strong className="font-mono-tabular text-amber-400">${selectedMission.startingFunds}</strong></span>
                    <span aria-hidden="true">·</span>
                    <span className="flex items-center gap-1 capitalize">
                      <CloudSun className="w-3.5 h-3.5 text-slate-400" />
                      {selectedMission.weather.replace('_', ' ')}
                    </span>
                  </div>

                  <p className="text-sm text-slate-300 leading-relaxed">{selectedMission.briefing}</p>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Tactical Objectives
                    </div>
                    <ul className="space-y-1.5 text-sm text-slate-200">
                      {selectedMission.objectives.map((obj, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono-tabular text-xs text-amber-400 mt-0.5">0{idx + 1}.</span>
                          <span>{obj}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="flex items-center justify-end pt-4 border-t border-white/10">
                  <button
                    onClick={launchConquest}
                    className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm rounded transition-colors cursor-pointer"
                  >
                    Deploy Forces
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== RANKED / MULTIPLAYER TAB ==================== */}
        {tab === 'multiplayer' && (
          <div className="max-w-6xl mx-auto space-y-6">
            {multiplayer.errorMsg && (
              <div className="p-3 bg-red-950/60 border border-red-500/40 rounded text-sm text-red-200">
                {multiplayer.errorMsg}
              </div>
            )}

            {/* Profile & Connection Strip */}
            <div className="p-5 bg-[#141920] border border-white/10 rounded-lg flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <input
                  type="text"
                  value={callsignInput}
                  maxLength={20}
                  onChange={(e) => setCallsignInput(e.target.value)}
                  aria-label="Commander callsign"
                  className="bg-[#1c232d] border border-white/15 rounded px-3 py-1.5 text-sm text-white w-48"
                />
                <button
                  onClick={() => {
                    tacticalAudio.playClick();
                    multiplayer.onUpdateCallsign(callsignInput);
                  }}
                  className="px-3.5 py-1.5 text-xs font-medium bg-[#222b37] hover:bg-[#2c3747] text-slate-100 rounded border border-white/10 cursor-pointer"
                >
                  Set Callsign
                </button>
              </div>
              <div className="flex items-center gap-5 text-xs text-slate-300">
                <span>
                  Server: <strong className={multiplayer.connected ? 'text-emerald-400' : 'text-red-400'}>
                    {multiplayer.connected ? 'Connected' : 'Connecting...'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>Rating: <strong className="font-mono-tabular text-amber-400">{multiplayer.elo} ELO</strong></span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{multiplayer.wins}W / {multiplayer.losses}L</span>
              </div>
            </div>

            {multiplayer.currentRoom ? (
              /* Active Custom Room Lobby */
              <div className="p-6 bg-[#141920] border border-amber-500/40 rounded-lg space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div>
                    <div className="text-xs text-amber-400 font-mono-tabular">
                      ROOM CODE: {multiplayer.currentRoom.roomId}
                    </div>
                    <h3 className="font-display text-2xl font-bold text-white">
                      {multiplayer.currentRoom.name}
                    </h3>
                    <div className="text-xs text-slate-400 mt-1">
                      Map: {GAME_MAPS.find((m) => m.id === multiplayer.currentRoom?.mapId)?.name || multiplayer.currentRoom.mapId}
                      {' · '}Starting Funds: ${multiplayer.currentRoom.startingFunds}
                      {' · '}Fog of War: {multiplayer.currentRoom.fogOfWar ? 'On' : 'Off'}
                    </div>
                  </div>
                  <button
                    onClick={multiplayer.onLeaveRoom}
                    className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white border border-white/15 rounded cursor-pointer"
                  >
                    Leave Room
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {multiplayer.currentRoom.players.map((p) => (
                    <div
                      key={p.sessionId}
                      className="p-4 bg-[#1a212b] border border-white/10 rounded flex items-center justify-between"
                    >
                      <div>
                        <div className="font-semibold text-white">{p.callsign}</div>
                        <div className="text-xs text-slate-400">
                          {p.faction === 'coalition' ? 'Coalition (Blue)' : 'OpFor (Red)'} · {p.elo} ELO
                        </div>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          p.ready ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {p.ready ? 'Ready' : 'Preparing'}
                      </span>
                    </div>
                  ))}
                  {multiplayer.currentRoom.players.length < 2 && (
                    <div className="p-4 bg-[#11161d] border border-dashed border-white/15 rounded flex items-center justify-center text-xs text-slate-400">
                      Waiting for opponent — share code {multiplayer.currentRoom.roomId} or open a second tab
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    onClick={multiplayer.onToggleReady}
                    className="px-4 py-2 text-sm font-medium bg-[#242e3b] hover:bg-[#2d3949] text-white rounded cursor-pointer"
                  >
                    Toggle Ready
                  </button>
                  <button
                    onClick={multiplayer.onStartMpMatch}
                    disabled={multiplayer.currentRoom.players.length < 2}
                    className="px-5 py-2 text-sm font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 rounded cursor-pointer"
                  >
                    Launch Multiplayer Match
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Ranked Matchmaking + Create Room */}
                <div className="lg:col-span-5 space-y-6">
                  <div className="p-5 bg-[#141920] border border-white/10 rounded-lg space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-xl font-bold text-white">Ranked 1v1 Queue</h3>
                      <span className="font-mono-tabular text-xs text-slate-400">
                        {multiplayer.queueSize} in queue
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Competitive server-authoritative 1v1 matches with Fog of War enabled and ELO rating adjustments. Open a second browser tab or connect with another commander to match live.
                    </p>
                    <div className="flex flex-col gap-2">
                      {!multiplayer.inRankedQueue ? (
                        <button
                          onClick={() => {
                            tacticalAudio.playClick();
                            multiplayer.onJoinRanked();
                          }}
                          disabled={!multiplayer.connected}
                          className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm rounded cursor-pointer"
                        >
                          Find Ranked Match
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            tacticalAudio.playClick();
                            multiplayer.onLeaveRanked();
                          }}
                          className="w-full py-2.5 bg-red-600 hover:bg-red-500 text-white font-semibold text-sm rounded cursor-pointer"
                        >
                          Searching for Opponent... (Cancel)
                        </button>
                      )}
                      <button
                        onClick={launchRankedPractice}
                        className="w-full py-2 bg-[#1c2430] hover:bg-[#242e3d] border border-white/10 text-slate-200 text-xs font-medium rounded cursor-pointer"
                      >
                        Spar vs Commander AI (Ranked Ruleset)
                      </button>
                    </div>
                  </div>

                  {/* Create Custom MP Room */}
                  <div className="p-5 bg-[#141920] border border-white/10 rounded-lg space-y-3">
                    <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
                      <Plus className="w-4 h-4 text-amber-400" />
                      <span>Host Custom Lobby</span>
                    </h3>
                    <div className="space-y-2.5 text-sm">
                      <input
                        type="text"
                        value={newRoomName}
                        onChange={(e) => setNewRoomName(e.target.value)}
                        placeholder="Lobby Name"
                        className="w-full bg-[#1c232d] border border-white/15 rounded px-3 py-2 text-sm text-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={newRoomMap}
                          onChange={(e) => setNewRoomMap(e.target.value)}
                          className="bg-[#1c232d] border border-white/15 rounded px-2.5 py-2 text-xs text-white"
                        >
                          {GAME_MAPS.map((m) => (
                            <option key={m.id} value={m.id}>{m.name}</option>
                          ))}
                        </select>
                        <select
                          value={newRoomFunds}
                          onChange={(e) => setNewRoomFunds(Number(e.target.value))}
                          className="bg-[#1c232d] border border-white/15 rounded px-2.5 py-2 text-xs text-white"
                        >
                          <option value={1500}>$1,500 Funds</option>
                          <option value={2000}>$2,000 Funds</option>
                          <option value={3500}>$3,500 Funds</option>
                        </select>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newRoomFog}
                          onChange={(e) => setNewRoomFog(e.target.checked)}
                          className="accent-amber-500"
                        />
                        <span>Enable Fog of War</span>
                      </label>
                      <button
                        onClick={() => {
                          tacticalAudio.playClick();
                          multiplayer.onCreateRoom({
                            name: newRoomName,
                            mapId: newRoomMap,
                            startingFunds: newRoomFunds,
                            fogOfWar: newRoomFog,
                            incomeMultiplier: 1.0,
                          });
                        }}
                        disabled={!multiplayer.connected}
                        className="w-full py-2 bg-[#253040] hover:bg-[#2f3d52] text-white font-semibold text-xs rounded border border-white/10 cursor-pointer"
                      >
                        Create Lobby Room
                      </button>
                    </div>
                  </div>
                </div>

                {/* Open Rooms & Ranked Standings */}
                <div className="lg:col-span-7 space-y-6">
                  <div className="p-5 bg-[#141920] border border-white/10 rounded-lg space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
                        <Users className="w-4 h-4 text-amber-400" />
                        <span>Active Multiplayer Rooms</span>
                      </h3>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={joinCode}
                          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                          placeholder="Room Code"
                          maxLength={6}
                          className="w-28 bg-[#1c232d] border border-white/15 rounded px-2.5 py-1.5 text-xs font-mono-tabular text-white"
                        />
                        <button
                          onClick={() => joinCode && multiplayer.onJoinRoom(joinCode)}
                          className="flex items-center gap-1 px-3 py-1.5 bg-[#242e3b] hover:bg-[#2f3c4d] text-xs font-medium rounded cursor-pointer"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>Join</span>
                        </button>
                      </div>
                    </div>

                    {multiplayer.rooms.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-white/10 rounded">
                        No open custom lobbies right now. Host a room or enter a room code.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {multiplayer.rooms.map((r) => (
                          <div
                            key={r.roomId}
                            className="flex items-center justify-between gap-4 p-3 bg-[#1a212b] border border-white/8 rounded"
                          >
                            <div>
                              <div className="text-sm font-semibold text-white">{r.name}</div>
                              <div className="text-xs text-slate-400">
                                Host: {r.hostName} · {GAME_MAPS.find((m) => m.id === r.mapId)?.name || r.mapId} · {r.playerCount}/{r.maxPlayers}
                              </div>
                            </div>
                            <button
                              onClick={() => multiplayer.onJoinRoom(r.roomId)}
                              disabled={r.status === 'playing' || r.playerCount >= 2}
                              className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-semibold text-xs rounded cursor-pointer"
                            >
                              {r.status === 'playing' ? 'In Battle' : 'Join'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Server Ranked Standings */}
                  <div className="p-5 bg-[#141920] border border-white/10 rounded-lg space-y-3">
                    <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-amber-400" />
                      <span>Ranked Standings</span>
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-white/10 text-slate-400">
                            <th className="py-2 font-medium">#</th>
                            <th className="py-2 font-medium">Commander</th>
                            <th className="py-2 font-medium text-right">ELO</th>
                            <th className="py-2 font-medium text-right">Record</th>
                          </tr>
                        </thead>
                        <tbody>
                          {multiplayer.leaderboard.map((entry, idx) => (
                            <tr key={entry.callsign} className="border-b border-white/5">
                              <td className="py-2 font-mono-tabular text-slate-400">{idx + 1}</td>
                              <td className="py-2 font-medium text-slate-100">{entry.callsign}</td>
                              <td className="py-2 font-mono-tabular text-right text-amber-400">{entry.elo}</td>
                              <td className="py-2 font-mono-tabular text-right text-slate-300">
                                {entry.wins}W - {entry.losses}L
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== CUSTOM SKIRMISH TAB ==================== */}
        {tab === 'custom' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-3">
              <div className="pb-2 border-b border-white/10">
                <h2 className="font-display text-xl font-semibold text-white">Select Battlefield Theater</h2>
                <p className="text-xs text-slate-400">Terrain features shape armor flanking, bridge chokepoints, and infantry cover</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {GAME_MAPS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      tacticalAudio.playClick();
                      setCustomMapId(m.id);
                    }}
                    className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                      customMapId === m.id
                        ? 'bg-[#1c2430] border-amber-500/75'
                        : 'bg-[#141920] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs text-amber-400 mb-1">{m.region}</div>
                    <div className="font-display text-lg font-bold text-white">{m.name}</div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{m.description}</p>
                    <div className="text-[11px] font-mono-tabular text-slate-400 mt-3">
                      {m.oilNodes.length} Oil Nodes · {m.biome.toUpperCase()}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#141920] border border-white/10 rounded-lg p-6 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <h2 className="font-display text-xl font-semibold text-white border-b border-white/10 pb-2">
                  Skirmish Ruleset
                </h2>

                <div className="space-y-1">
                  <label className="text-xs text-slate-400">Your Faction</label>
                  <select
                    value={customFaction}
                    onChange={(e) => setCustomFaction(e.target.value as FactionId)}
                    className="w-full bg-[#1c232d] border border-white/15 rounded px-3 py-2 text-sm text-white"
                  >
                    <option value="coalition">Coalition Forces (Blue · West Spawn)</option>
                    <option value="opfor">OpFor Mechanized (Red · East Spawn)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-slate-400">AI Commander Difficulty</label>
                  <select
                    value={customDiff}
                    onChange={(e) => setCustomDiff(e.target.value as AIDifficulty)}
                    className="w-full bg-[#1c232d] border border-white/15 rounded px-3 py-2 text-sm text-white"
                  >
                    <option value="recruit">Recruit (Relaxed Pace)</option>
                    <option value="veteran">Veteran (Balanced Combined Arms)</option>
                    <option value="commander">Commander (Aggressive Armor & Air)</option>
                    <option value="brutal">Brutal (High-Intensity Spearheads)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-slate-400">Starting Funds</label>
                    <select
                      value={customFunds}
                      onChange={(e) => setCustomFunds(Number(e.target.value))}
                      className="w-full bg-[#1c232d] border border-white/15 rounded px-3 py-2 text-sm text-white font-mono-tabular"
                    >
                      <option value={1000}>$1,000</option>
                      <option value={2000}>$2,000</option>
                      <option value={3500}>$3,500</option>
                      <option value={5000}>$5,000</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-slate-400">Income Rate</label>
                    <select
                      value={customIncome}
                      onChange={(e) => setCustomIncome(Number(e.target.value))}
                      className="w-full bg-[#1c232d] border border-white/15 rounded px-3 py-2 text-sm text-white font-mono-tabular"
                    >
                      <option value={0.75}>0.75x</option>
                      <option value={1}>1.0x</option>
                      <option value={1.5}>1.5x</option>
                      <option value={2}>2.0x</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-slate-400">Weather Conditions</label>
                    <select
                      value={customWeather}
                      onChange={(e) => setCustomWeather(e.target.value as WeatherType)}
                      className="w-full bg-[#1c232d] border border-white/15 rounded px-3 py-2 text-sm text-white"
                    >
                      <option value="clear">Clear Day</option>
                      <option value="overcast">Overcast</option>
                      <option value="sandstorm">Dust / Sandstorm</option>
                      <option value="night_ops">Night Operations</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-slate-400">Unit Cap</label>
                    <select
                      value={customCap}
                      onChange={(e) => setCustomCap(Number(e.target.value))}
                      className="w-full bg-[#1c232d] border border-white/15 rounded px-3 py-2 text-sm text-white font-mono-tabular"
                    >
                      <option value={60}>60 Units</option>
                      <option value={100}>100 Units</option>
                      <option value={150}>150 Units</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 pt-1 text-sm text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customFog}
                    onChange={(e) => setCustomFog(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>Enable Fog of War & Radar Recon</span>
                </label>
              </div>

              <button
                onClick={launchCustom}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm rounded transition-colors cursor-pointer"
              >
                Start Custom Skirmish
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
