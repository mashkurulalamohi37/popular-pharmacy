import { Navigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Bell, Check, Loader2, Pill } from 'lucide-react';
import { useAuthContext } from '@/contexts/AuthContext';
import { CustomerLayout } from '@/components/layout/CustomerLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { apiClient } from '@/lib/api-client';
import { toast } from 'sonner';

interface ReminderNotification {
  id: string;
  medicine_name?: string;
  message_sent: string;
  sent_at?: string;
  read_at?: string | null;
  status?: string;
}

export default function CustomerNotificationsPage() {
  const { role, loading: authLoading } = useAuthContext();
  const queryClient = useQueryClient();
  const isCustomer = role === 'customer';

  const { data: notifications = [], isLoading, refetch } = useQuery({
    queryKey: ['my-reminder-notifications'],
    queryFn: () => apiClient.getMyReminderNotifications({ limit: 100 }),
    enabled: isCustomer,
    refetchInterval: isCustomer ? 30_000 : false,
  });

  if (!authLoading && role && role !== 'customer') {
    return <Navigate to="/" replace />;
  }

  const markRead = useMutation({
    mutationFn: (id: string) => apiClient.markReminderNotificationRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-reminder-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['my-reminder-unread-count'] });
    },
    onError: (err: Error) => toast.error(err.message || 'Could not mark as read'),
  });

  const unread = (notifications as ReminderNotification[]).filter((n) => !n.read_at);

  const markAllRead = async () => {
    const pending = unread;
    if (pending.length === 0) return;
    try {
      await Promise.all(pending.map((n) => apiClient.markReminderNotificationRead(n.id)));
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['my-reminder-unread-count'] });
      toast.success('All reminders marked as read');
    } catch {
      toast.error('Failed to update some reminders');
    }
  };

  return (
    <CustomerLayout
      title="My reminders"
      subtitle="Purchase reminders from your pharmacy"
    >
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5" />
              Notifications
            </CardTitle>
            <CardDescription>
              {unread.length > 0
                ? `${unread.length} unread reminder${unread.length === 1 ? '' : 's'}`
                : 'You are up to date'}
            </CardDescription>
          </div>
          {unread.length > 0 && (
            <Button variant="outline" size="sm" onClick={markAllRead}>
              <Check className="h-4 w-4 mr-1" />
              Mark all read
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : notifications.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              <Pill className="mx-auto mb-3 h-10 w-10 opacity-40" />
              <p>No reminders yet.</p>
              <p className="text-sm mt-1">
                When your pharmacy schedules a refill reminder, it will appear here.
              </p>
            </div>
          ) : (
            (notifications as ReminderNotification[]).map((n) => (
              <div
                key={n.id}
                className={`rounded-lg border p-4 ${!n.read_at ? 'border-primary/40 bg-primary/5' : 'bg-card'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <p className="font-medium">{n.medicine_name || 'Medicine'}</p>
                      {!n.read_at && <Badge variant="default">New</Badge>}
                    </div>
                    <p className="text-sm text-foreground">{n.message_sent}</p>
                    {n.sent_at && (
                      <p className="text-xs text-muted-foreground mt-2">
                        {format(new Date(n.sent_at), 'dd MMM yyyy, h:mm a')}
                      </p>
                    )}
                  </div>
                  {!n.read_at && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={markRead.isPending}
                      onClick={() => markRead.mutate(n.id)}
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </CustomerLayout>
  );
}
