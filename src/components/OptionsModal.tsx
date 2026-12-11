import React, { useState } from 'react';
import { X, RotateCcw, Monitor, Volume2, Gamepad2 } from 'lucide-react';
import { DEFAULT_OPTIONS } from '../game/catalog.ts';
import { GameOptions } from '../game/types.ts';
import { tacticalAudio } from '../game/audio.ts';

interface OptionsModalProps {
  options: GameOptions;
  onSave: (next: GameOptions) => void;
  onClose: () => void;
}

type OptionsTab = 'graphics' | 'audio' | 'controls';

export const OptionsModal: React.FC<OptionsModalProps> = ({ options, onSave, onClose }) => {
  const [draft, setDraft] = useState<GameOptions>({ ...options });
  const [tab, setTab] = useState<OptionsTab>('graphics');

  const update = <K extends keyof GameOptions>(key: K, val: GameOptions[K]) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
  };

  const handleReset = () => {
    tacticalAudio.playClick();
    setDraft({ ...DEFAULT_OPTIONS });
  };

  const handleSave = () => {
    tacticalAudio.playClick();
    onSave(draft);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl bg-[#141920] border border-white/12 rounded-lg shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold tracking-wide text-white">
            Command Options
          </h2>
          <button
            onClick={onClose}
            aria-label="Close options"
            className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 px-6 pt-4 border-b border-white/10">
          <button
            onClick={() => {
              tacticalAudio.playClick();
              setTab('graphics');
            }}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'graphics'
                ? 'border-amber-500 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Monitor className="w-4 h-4" />
            <span>Graphics & HUD</span>
          </button>
          <button
            onClick={() => {
              tacticalAudio.playClick();
              setTab('audio');
            }}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'audio'
                ? 'border-amber-500 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Volume2 className="w-4 h-4" />
            <span>Audio</span>
          </button>
          <button
            onClick={() => {
              tacticalAudio.playClick();
              setTab('controls');
            }}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'controls'
                ? 'border-amber-500 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Gamepad2 className="w-4 h-4" />
            <span>Controls & Gameplay</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {tab === 'graphics' && (
            <>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-100">Render Resolution Scale</div>
                  <div className="text-xs text-slate-400">Lower scale improves frame rate in large armor battles</div>
                </div>
                <select
                  value={draft.renderScale}
                  onChange={(e) => update('renderScale', Number(e.target.value))}
                  className="bg-[#1c232d] border border-white/15 rounded px-3 py-1.5 text-sm text-slate-100"
                >
                  <option value={0.75}>0.75x (Performance)</option>
                  <option value={1}>1.0x (Native)</option>
                  <option value={1.25}>1.25x (Crisp)</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-100">Unit Health Bars</div>
                  <div className="text-xs text-slate-400">Choose when hull integrity bars appear on the battlefield</div>
                </div>
                <select
                  value={draft.showUnitHealth}
                  onChange={(e) => update('showUnitHealth', e.target.value as GameOptions['showUnitHealth'])}
                  className="bg-[#1c232d] border border-white/15 rounded px-3 py-1.5 text-sm text-slate-100"
                >
                  <option value="always">Always Visible</option>
                  <option value="damaged">Damaged & Selected</option>
                  <option value="selected">Selected Only</option>
                </select>
              </div>

              <ToggleRow
                label="Show Ammunition Indicators"
                desc="Display magazine status bars beneath artillery, armor, and anti-tank teams"
                checked={draft.showAmmoIndicators}
                onChange={(v) => update('showAmmoIndicators', v)}
              />
              <ToggleRow
                label="Show Weapon & Resupply Rings"
                desc="Render engagement range and logistics aura circles when units are selected"
                checked={draft.showRangeRings}
                onChange={(v) => update('showRangeRings', v)}
              />
              <ToggleRow
                label="Combat Screen Shake"
                desc="Subtle camera tremor on artillery impacts and tank detonations"
                checked={draft.screenShake}
                onChange={(v) => update('screenShake', v)}
              />
              <ToggleRow
                label="Atmospheric Weather Overlays"
                desc="Enable sandstorm, night operations, and overcast lighting layers"
                checked={draft.weatherEffects}
                onChange={(v) => update('weatherEffects', v)}
              />
              <ToggleRow
                label="High-Contrast Faction Colors"
                desc="Switch faction identifiers to Sky Blue vs Amber-Orange for colorblind clarity"
                checked={draft.highContrastTeamColors}
                onChange={(v) => update('highContrastTeamColors', v)}
              />
            </>
          )}

          {tab === 'audio' && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-100">Combat & UI Effects Volume</span>
                  <span className="font-mono-tabular text-xs text-amber-400">{draft.sfxVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={draft.sfxVolume}
                  onChange={(e) => update('sfxVolume', Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-100">Battlefield Ambient Volume</span>
                  <span className="font-mono-tabular text-xs text-amber-400">{draft.ambientVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={draft.ambientVolume}
                  onChange={(e) => update('ambientVolume', Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>

              <ToggleRow
                label="Radio Squelch Order Confirmations"
                desc="Play crisp tactical radio tone when issuing movement and attack orders"
                checked={draft.radioVoiceConfirm}
                onChange={(v) => update('radioVoiceConfirm', v)}
              />
            </>
          )}

          {tab === 'controls' && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-100">Camera Pan Speed</span>
                  <span className="font-mono-tabular text-xs text-amber-400">{draft.scrollSpeed.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={draft.scrollSpeed}
                  onChange={(e) => update('scrollSpeed', Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-100">Default Solo Game Speed</div>
                  <div className="text-xs text-slate-400">Initial simulation pace for Conquest and Custom Skirmish</div>
                </div>
                <select
                  value={draft.defaultGameSpeed}
                  onChange={(e) => update('defaultGameSpeed', Number(e.target.value))}
                  className="bg-[#1c232d] border border-white/15 rounded px-3 py-1.5 text-sm text-slate-100"
                >
                  <option value={1}>1.0x (Standard)</option>
                  <option value={1.5}>1.5x (Fast)</option>
                  <option value={2}>2.0x (Rapid)</option>
                </select>
              </div>

              <ToggleRow
                label="Screen Edge Camera Scrolling"
                desc="Pan tactical map automatically when cursor rests near viewport edges"
                checked={draft.edgeScrolling}
                onChange={(v) => update('edgeScrolling', v)}
              />
              <ToggleRow
                label="Double-Click Smart Selection"
                desc="Double-clicking a unit selects all matching units currently in viewport"
                checked={draft.smartSelection}
                onChange={(v) => update('smartSelection', v)}
              />
              <ToggleRow
                label="Auto-Pause in Solo Command Menu"
                desc="Automatically pause solo matches when opening Options or Field Manual"
                checked={draft.autoPauseOnMenu}
                onChange={(v) => update('autoPauseOnMenu', v)}
              />
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-white/10 bg-[#10141a]">
          <button
            onClick={handleReset}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white border border-white/10 rounded hover:bg-white/5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              className="px-5 py-2 text-sm font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded cursor-pointer"
            >
              Save Options
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ToggleRowProps {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, desc, checked, onChange }) => (
  <label className="flex items-center justify-between gap-4 cursor-pointer">
    <div>
      <div className="text-sm font-medium text-slate-100">{label}</div>
      <div className="text-xs text-slate-400">{desc}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        tacticalAudio.playClick();
        onChange(!checked);
      }}
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
        checked ? 'bg-amber-500' : 'bg-slate-700'
      }`}
    >
      <span
        className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </label>
);
