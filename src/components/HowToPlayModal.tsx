import React, { useState } from 'react';
import { X, ShieldAlert, Truck, Compass, Keyboard } from 'lucide-react';
import { UNIT_DEFS } from '../game/catalog.ts';
import { tacticalAudio } from '../game/audio.ts';

interface HowToPlayModalProps {
  onClose: () => void;
}

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ onClose }) => {
  const [section, setSection] = useState<'controls' | 'realism' | 'arsenal'>('controls');

  const unitList = Object.values(UNIT_DEFS);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-4xl bg-[#141920] border border-white/12 rounded-lg shadow-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold tracking-wide text-white">
            Field Manual — How to Play
          </h2>
          <button
            onClick={onClose}
            aria-label="Close manual"
            className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-2 px-6 pt-3 border-b border-white/10">
          <button
            onClick={() => {
              tacticalAudio.playClick();
              setSection('controls');
            }}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              section === 'controls'
                ? 'border-amber-500 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Keyboard className="w-4 h-4" />
            <span>Controls & Commands</span>
          </button>
          <button
            onClick={() => {
              tacticalAudio.playClick();
              setSection('realism');
            }}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              section === 'realism'
                ? 'border-amber-500 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Realistic Warfare Systems</span>
          </button>
          <button
            onClick={() => {
              tacticalAudio.playClick();
              setSection('arsenal');
            }}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              section === 'arsenal'
                ? 'border-amber-500 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>Units & Structures ({unitList.length})</span>
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {section === 'controls' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-amber-400">Selection & Orders</h3>
                <ul className="space-y-2.5 text-sm text-slate-300">
                  <li><strong className="text-white">Left Click / Drag Box:</strong> Select individual units, buildings, or armored formations.</li>
                  <li><strong className="text-white">Double-Click Unit:</strong> Selects all friendly units of that exact type visible on screen.</li>
                  <li><strong className="text-white">Right Click Ground:</strong> Move selected units in formation (or set Rally Point for selected factory).</li>
                  <li><strong className="text-white">Right Click Enemy:</strong> Focus fire on a priority target.</li>
                  <li><strong className="text-white">Right Click Friendly IFV (with Infantry):</strong> Embark infantry inside the armored carrier.</li>
                  <li><strong className="text-white">Press Q + Left/Right Click:</strong> Attack-Move — units advance and automatically halt to engage targets in range.</li>
                  <li><strong className="text-white">Press E:</strong> Deploy Tactical Smoke Screen (MBTs & IFVs) to break enemy target lock and reduce incoming fire.</li>
                  <li><strong className="text-white">Press X:</strong> Halt all movement and clear current orders.</li>
                </ul>
              </div>
              <div className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-amber-400">Camera & Construction</h3>
                <ul className="space-y-2.5 text-sm text-slate-300">
                  <li><strong className="text-white">WASD / Arrow Keys:</strong> Pan tactical camera across the theater.</li>
                  <li><strong className="text-white">Mouse Wheel:</strong> Smoothly zoom between close tactical view and strategic overview.</li>
                  <li><strong className="text-white">Middle-Mouse Drag:</strong> Pan camera freely in any direction.</li>
                  <li><strong className="text-white">Minimap Click:</strong> Jump camera immediately to any sector.</li>
                  <li><strong className="text-white">Combat Engineers:</strong> Select Engineers, choose a structure from the bottom bar, and click terrain (or near an Oil Node for Pumpjacks) to construct.</li>
                  <li><strong className="text-white">Spacebar:</strong> Pause or resume solo matches at any moment.</li>
                </ul>
              </div>
            </div>
          )}

          {section === 'realism' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-4 bg-[#1a212b] border border-white/10 rounded space-y-2">
                <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Directional Armor & Penetration</span>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Main Battle Tanks and IFVs carry thick composite frontal armor that deflects up to 65% of incoming damage, while their side and rear hulls are vulnerable. Flank enemy tanks with ATGM teams or mobile armor instead of charging head-on.
                </p>
              </div>
              <div className="p-4 bg-[#1a212b] border border-white/10 rounded space-y-2">
                <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                  <Truck className="w-4 h-4" />
                  <span>Ammunition & Supply Logistics</span>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Combat units carry realistic ammunition reserves. Howitzers, Tanks, and AT Teams run dry during prolonged engagements. Keep Logistics Supply Trucks or a Logistics Depot behind your frontline to automatically rearm forces, and build Airfields to rearm Strike Fighters.
                </p>
              </div>
              <div className="p-4 bg-[#1a212b] border border-white/10 rounded space-y-2">
                <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                  <Compass className="w-4 h-4" />
                  <span>Terrain, Cover & Chokepoints</span>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Infantry inside Urban Towns or Forests receive up to 42% damage reduction, and Recon Snipers stay concealed until enemies get close. Elevated Ridges grant +15% weapon range and +18% sight. Non-amphibious tanks require Bridges to cross rivers, while IFVs and infantry can ford slowly.
                </p>
              </div>
              <div className="p-4 bg-[#1a212b] border border-white/10 rounded space-y-2">
                <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Suppression & Radar Recon</span>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Sustained machine-gun, autocannon, and artillery fire pins infantry squads (PINNED), slowing their movement and reload speed. Tactical Radar Towers and Recon UAVs detect hostile armor and aircraft signatures as diamond radar blips deep inside Fog of War.
                </p>
              </div>
            </div>
          )}

          {section === 'arsenal' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {unitList.map((u) => (
                <div
                  key={u.id}
                  className="p-3.5 bg-[#1a212b] border border-white/8 rounded flex flex-col justify-between gap-2"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-sm text-white">{u.name}</span>
                    <span className="font-mono-tabular text-xs text-amber-400">${u.cost}</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{u.description}</p>
                  <div className="flex items-center gap-3 text-[11px] font-mono-tabular text-slate-400 pt-1 border-t border-white/5">
                    <span>HP {u.maxHp}</span>
                    <span>·</span>
                    <span>DMG {u.damage}</span>
                    <span>·</span>
                    <span>RNG {u.weaponRange}</span>
                    {u.maxAmmo > 0 && (
                      <>
                        <span>·</span>
                        <span>AMMO {u.maxAmmo}</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end px-6 py-4 border-t border-white/10 bg-[#10141a]">
          <button
            onClick={onClose}
            className="px-5 py-2 text-sm font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded cursor-pointer"
          >
            Return to Command
          </button>
        </div>
      </div>
    </div>
  );
};
