import React from 'react';
import { Crosshair, SlidersHorizontal, BookOpen, Info, ChevronRight } from 'lucide-react';
import { tacticalAudio } from '../game/audio.ts';

interface MainMenuProps {
  onOpenPlay: () => void;
  onOpenOptions: () => void;
  onOpenHowToPlay: () => void;
  onOpenAbout: () => void;
  completedCount: number;
  totalMissions: number;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  onOpenPlay,
  onOpenOptions,
  onOpenHowToPlay,
  onOpenAbout,
  completedCount,
  totalMissions,
}) => {
  return (
    <div className="relative w-full h-full flex flex-col justify-between overflow-hidden bg-[#0e1217]">
      {/* Background Key Art with Measured Contrast Scrim */}
      <div className="absolute inset-0">
        <img
          src="/src/assets/images/menu_command_backdrop_1796969727958.jpg"
          alt="Armored column advancing through misty valley at dawn"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-65"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0b0f14] via-[#0b0f14]/82 to-[#0b0f14]/45" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0f14] via-transparent to-[#0b0f14]/55" />
      </div>

      {/* Clean Single-Row Top Bar */}
      <header className="relative z-10 flex items-center justify-between gap-8 px-8 py-5 border-b border-white/10">
        <span className="font-display text-2xl font-bold tracking-wider text-slate-100 whitespace-nowrap shrink-0">
          IRON DOCTRINE
        </span>
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
          <button
            onClick={() => {
              tacticalAudio.playClick();
              onOpenPlay();
            }}
            className="hover:text-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Play
          </button>
          <button
            onClick={() => {
              tacticalAudio.playClick();
              onOpenOptions();
            }}
            className="hover:text-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Options
          </button>
          <button
            onClick={() => {
              tacticalAudio.playClick();
              onOpenHowToPlay();
            }}
            className="hover:text-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            How to Play
          </button>
          <button
            onClick={() => {
              tacticalAudio.playClick();
              onOpenAbout();
            }}
            className="hover:text-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            About
          </button>
        </nav>
        <button
          onClick={() => {
            tacticalAudio.playClick();
            onOpenPlay();
          }}
          className="px-4 py-2 text-xs font-semibold tracking-wide text-slate-950 bg-amber-500 hover:bg-amber-400 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Command Center
        </button>
      </header>

      {/* Main Focal Content */}
      <main className="relative z-10 flex-1 flex items-center px-8 md:px-16 max-w-6xl">
        <div className="w-full max-w-xl space-y-8">
          <div className="space-y-3">
            <p className="text-xs font-medium tracking-widest text-amber-400/90 uppercase">
              Realistic Modern Warfare Strategy
            </p>
            <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight text-white leading-[1.02] text-balance">
              Combined Arms Command on Every Front
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-lg">
              Direct mechanized divisions, artillery batteries, and air sorties across contested terrain.
              Directional armor, supply logistics, urban cover, and Fog of War reward real tactical doctrine.
            </p>
          </div>

          {/* Primary Menu Navigation Stack (Rusted Warfare style) */}
          <div className="flex flex-col gap-2.5 max-w-sm">
            <button
              onClick={() => {
                tacticalAudio.playClick();
                onOpenPlay();
              }}
              className="group flex items-center justify-between px-5 py-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded transition-all cursor-pointer"
            >
              <span className="flex items-center gap-3 whitespace-nowrap">
                <Crosshair className="w-4 h-4" />
                <span>Play</span>
              </span>
              <span className="flex items-center gap-2 text-xs font-medium text-slate-900">
                <span>Conquest · Ranked · Custom</span>
                <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>

            <button
              onClick={() => {
                tacticalAudio.playClick();
                onOpenOptions();
              }}
              className="group flex items-center justify-between px-5 py-3 bg-[#18202b]/90 hover:bg-[#222c3a] border border-white/10 text-slate-100 font-medium rounded transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 whitespace-nowrap">
                <SlidersHorizontal className="w-4 h-4 text-slate-400 group-hover:text-amber-400 transition-colors" />
                <span>Options</span>
              </span>
              <span className="text-xs text-slate-400">Graphics · Audio · Controls</span>
            </button>

            <button
              onClick={() => {
                tacticalAudio.playClick();
                onOpenHowToPlay();
              }}
              className="group flex items-center justify-between px-5 py-3 bg-[#18202b]/90 hover:bg-[#222c3a] border border-white/10 text-slate-100 font-medium rounded transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 whitespace-nowrap">
                <BookOpen className="w-4 h-4 text-slate-400 group-hover:text-amber-400 transition-colors" />
                <span>How to Play</span>
              </span>
              <span className="text-xs text-slate-400">Field Manual & Controls</span>
            </button>

            <button
              onClick={() => {
                tacticalAudio.playClick();
                onOpenAbout();
              }}
              className="group flex items-center justify-between px-5 py-3 bg-[#18202b]/90 hover:bg-[#222c3a] border border-white/10 text-slate-100 font-medium rounded transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 whitespace-nowrap">
                <Info className="w-4 h-4 text-slate-400 group-hover:text-amber-400 transition-colors" />
                <span>About</span>
              </span>
              <span className="text-xs text-slate-400">Realism Doctrine</span>
            </button>
          </div>
        </div>
      </main>

      {/* Quiet Footer Metadata */}
      <footer className="relative z-10 px-8 py-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
        <div className="flex items-center gap-2.5">
          <span>Conquest Progress: {completedCount} / {totalMissions} Theaters Cleared</span>
          <span aria-hidden="true">·</span>
          <span>23 Realistic Modern Units & Structures</span>
        </div>
        <div>Left-drag to select · Right-click to deploy or engage</div>
      </footer>
    </div>
  );
};
