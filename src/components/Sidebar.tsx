import {
  Compass,
  FolderKanban,
  Home,
  Moon,
  PlusSquare,
  Settings,
  Sun,
} from 'lucide-react';
import { PinterestLogo } from './PinterestLogo';
import type { AppView } from '../types';

interface SidebarProps {
  activeView: AppView;
  isDark: boolean;
  onNavigate: (view: AppView) => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({
  activeView,
  isDark,
  onNavigate,
  onToggleTheme,
  onOpenSettings,
}: SidebarProps) {
  const navItemClass = (isActive: boolean) =>
    `group relative flex h-12 w-12 items-center justify-center rounded-xl transition-colors duration-150 ${
      isActive
        ? isDark
          ? 'bg-white! text-[#111111]!'
          : 'bg-[#111111] text-white'
        : 'text-[#111111] hover:bg-[#F1F1F1]'
    }`;

  const tooltipClass =
    'pointer-events-none absolute left-14 z-50 whitespace-nowrap rounded-lg bg-[#111111] px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100';

  return (
    <aside
      aria-label="Primary navigation"
      className="hidden md:flex fixed inset-y-0 left-0 z-40 w-[72px] flex-col items-center justify-between border-r border-[#E5E5E5] bg-white py-4"
    >
      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          aria-label="PinVault Home"
          className="group relative mb-1 flex h-12 w-12 items-center justify-center rounded-xl transition-colors duration-150 hover:bg-[#F1F1F1]"
        >
          <PinterestLogo size={28} />
          <span className={tooltipClass}>PinVault</span>
        </button>

        <nav className="flex flex-col items-center gap-2" aria-label="Main menu">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            aria-label="Vault"
            aria-current={activeView === 'home' ? 'page' : undefined}
            className={navItemClass(activeView === 'home')}
          >
            <Home className="h-[22px] w-[22px]" strokeWidth={2.1} />
            <span className={tooltipClass}>Vault</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('explore')}
            aria-label="Index & Models"
            aria-current={activeView === 'explore' ? 'page' : undefined}
            className={navItemClass(activeView === 'explore')}
          >
            <Compass className="h-[22px] w-[22px]" strokeWidth={2} />
            <span className={tooltipClass}>Index &amp; Models</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('create')}
            aria-label="Add image or prompt"
            aria-current={activeView === 'create' ? 'page' : undefined}
            className={navItemClass(activeView === 'create')}
          >
            <PlusSquare className="h-[22px] w-[22px]" strokeWidth={2} />
            <span className={tooltipClass}>Add to Vault</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('profile')}
            aria-label="Boards & Saved"
            aria-current={activeView === 'profile' || activeView === 'board' ? 'page' : undefined}
            className={navItemClass(activeView === 'profile' || activeView === 'board')}
          >
            <FolderKanban className="h-[22px] w-[22px]" strokeWidth={2} />
            <span className={tooltipClass}>Boards</span>
          </button>
        </nav>
      </div>

      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className={navItemClass(false)}
        >
          {isDark ? (
            <Sun className="h-[22px] w-[22px]" strokeWidth={2} />
          ) : (
            <Moon className="h-[22px] w-[22px]" strokeWidth={2} />
          )}
          <span className={tooltipClass}>
            {isDark ? 'Light mode' : 'Dark mode'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Settings & Backup"
          className={navItemClass(false)}
        >
          <Settings className="h-[22px] w-[22px]" strokeWidth={2} />
          <span className={tooltipClass}>Settings &amp; Backup</span>
        </button>
      </div>
    </aside>
  );
}
