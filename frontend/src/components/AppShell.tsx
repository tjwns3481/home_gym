import { useLocation } from 'react-router-dom';
import TabBar from './TabBar';

// Routes that show the full-screen view without the tab bar
const FULL_SCREEN_ROUTES = ['/workout', '/session'];

function isFullScreenRoute(pathname: string): boolean {
  return FULL_SCREEN_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(route + '/')
  );
}

interface AppShellProps {
  children: React.ReactNode;
}

export default function AppShell({ children }: AppShellProps) {
  const location = useLocation();
  const showTabBar = !isFullScreenRoute(location.pathname);

  return (
    <div className="flex flex-col min-h-screen bg-zinc-950 text-zinc-100">
      {/* Header */}
      <header className="flex items-center h-14 px-4 bg-zinc-900 border-b border-zinc-800 shrink-0">
        <span className="text-lg font-bold tracking-tight text-zinc-100">
          HomeLift
        </span>
      </header>

      {/* Main content area */}
      <main className="flex-1 overflow-auto">
        {children}
      </main>

      {/* Tab bar - hidden on full-screen routes */}
      {showTabBar && <TabBar />}
    </div>
  );
}
