import React from 'react';
import { X } from 'lucide-react';

interface AboutModalProps {
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-xl bg-[#141920] border border-white/12 rounded-lg shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold tracking-wide text-white">
            About Iron Doctrine
          </h2>
          <button
            onClick={onClose}
            aria-label="Close about"
            className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-sm text-slate-300 leading-relaxed">
          <p>
            <strong className="text-white">Iron Doctrine</strong> is a top-down tactical real-time strategy game
            built in the fast-paced, clean spirit of classic RTS commanders while replacing arcade sci-fi units
            with grounded modern military doctrine.
          </p>
          <p>
            Victory depends on combined arms coordination rather than spamming a single unit class:
          </p>
          <ul className="space-y-1.5 text-slate-300 list-disc pl-5">
            <li>Armor battles revolve around frontal composite armor vs vulnerable flank and rear shots.</li>
            <li>Artillery, tanks, and anti-tank teams rely on Logistics Depots and Supply Trucks for ammunition.</li>
            <li>Infantry thrive in urban blocks and pine forests, ambushing unsupported tanks while vulnerable to suppression.</li>
            <li>Real-time WebSocket servers power authoritative 1v1 Ranked Matchmaking and Custom Multiplayer lobbies.</li>
          </ul>
          <div className="pt-3 border-t border-white/10 text-xs text-slate-400 flex items-center justify-between">
            <span>Iron Doctrine Tactical Engine</span>
            <span>Conquest · Ranked 1v1 · Custom Skirmish</span>
          </div>
        </div>

        <div className="flex justify-end px-6 py-4 border-t border-white/10 bg-[#10141a]">
          <button
            onClick={onClose}
            className="px-5 py-2 text-sm font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
