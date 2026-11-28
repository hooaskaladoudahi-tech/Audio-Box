import React from 'react';
import type { AppView } from '../types/audio';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'studio', label: 'Studio' },
  { id: 'notes', label: 'Voice Notes' },
  { id: 'library', label: 'Cloud Library' },
  { id: 'downloads', label: 'Downloads' },
];

export const Navbar: React.FC<NavbarProps> = ({ activeView, onNavigate }) => {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0D12]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('overview')}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
        >
          Audio Box
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b ${
                  isActive
                    ? 'text-white border-amber-500'
                    : 'text-slate-400 border-transparent hover:text-white hover:border-white/30'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onNavigate(activeView === 'studio' ? 'downloads' : 'studio')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
          >
            {activeView === 'studio' ? 'Get Desktop App' : 'Open Studio'}
          </button>
        </div>
      </div>

      {/* Mobile single-row scroll nav */}
      <nav aria-label="Mobile Navigation" className="flex md:hidden items-center gap-4 overflow-x-auto px-4 pb-2.5 text-xs font-medium text-slate-400 border-t border-white/5 pt-2">
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`whitespace-nowrap shrink-0 pb-0.5 ${
                isActive ? 'text-amber-400 font-semibold' : 'text-slate-400'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
