import { ReactNode } from 'react';
import { NavLink } from '@/components/NavLink';
import { Bell, LogOut, Pill } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuthContext } from '@/contexts/AuthContext';
import { useInAppNotifications } from '@/hooks/useInAppNotifications';

interface CustomerLayoutProps {
  children: ReactNode;
  title: string;
  subtitle?: string;
}

export function CustomerLayout({ children, title, subtitle }: CustomerLayoutProps) {
  const { profile, signOut } = useAuthContext();
  const { unreadCount } = useInAppNotifications();

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-background px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Pill className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold">{title}</p>
            {subtitle ? (
              <p className="text-xs text-muted-foreground">{subtitle}</p>
            ) : (
              <p className="text-xs text-muted-foreground">Customer portal</p>
            )}
          </div>
        </div>
        <nav className="flex items-center gap-2">
          <NavLink
            to="/customer/notifications"
            className="relative inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-accent"
            activeClassName="bg-accent font-medium"
          >
            <Bell className="h-4 w-4" />
            Reminders
            {unreadCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </NavLink>
          <span className="hidden text-sm text-muted-foreground sm:inline">
            {profile?.display_name || 'Customer'}
          </span>
          <Button variant="ghost" size="sm" onClick={() => signOut()}>
            <LogOut className="h-4 w-4 mr-1" />
            Sign out
          </Button>
        </nav>
      </header>
      <main className="mx-auto max-w-3xl p-6">{children}</main>
    </div>
  );
}
