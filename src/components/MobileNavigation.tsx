import { Compass, FolderKanban, Home, Plus, Settings } from 'lucide-react';
import type { AppView } from '../types';

interface MobileNavigationProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenSettings: () => void;
}

export function MobileNavigation({
  activeView,
  onNavigate,
  onOpenSettings,
}: MobileNavigationProps) {
  const btnClass = (isActive: boolean) =>
    `relative flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
      isActive ? 'text-[#111111]' : 'text-[#767676]'
    }`;

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 flex h-[56px] items-center justify-around border-t border-[#E5E5E5] bg-white px-2"
    >
      <button
        type="button"
        aria-label="Vault"
        aria-current={activeView === 'home' ? 'page' : undefined}
        onClick={() => onNavigate('home')}
        className={btnClass(activeView === 'home')}
      >
        <Home className="h-6 w-6" strokeWidth={activeView === 'home' ? 2.5 : 1.9} />
      </button>

      <button
        type="button"
        aria-label="Index & Models"
        aria-current={activeView === 'explore' ? 'page' : undefined}
        onClick={() => onNavigate('explore')}
        className={btnClass(activeView === 'explore')}
      >
        <Compass className="h-6 w-6" strokeWidth={activeView === 'explore' ? 2.5 : 1.9} />
      </button>

      <button
        type="button"
        aria-label="Add to Vault"
        aria-current={activeView === 'create' ? 'page' : undefined}
        onClick={() => onNavigate('create')}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-[#111111] text-white"
      >
        <Plus className="h-6 w-6" strokeWidth={2.4} />
      </button>

      <button
        type="button"
        aria-label="Boards"
        aria-current={activeView === 'profile' || activeView === 'board' ? 'page' : undefined}
        onClick={() => onNavigate('profile')}
        className={btnClass(activeView === 'profile' || activeView === 'board')}
      >
        <FolderKanban
          className="h-6 w-6"
          strokeWidth={activeView === 'profile' || activeView === 'board' ? 2.5 : 1.9}
        />
      </button>

      <button
        type="button"
        aria-label="Settings & Backup"
        onClick={onOpenSettings}
        className={btnClass(false)}
      >
        <Settings className="h-5 w-5" strokeWidth={1.9} />
      </button>
    </nav>
  );
}
