import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Bell, Loader2, CheckCheck } from "lucide-react";
import { toast } from "sonner";

export default function TenantPlatformNotificationsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["tenant-platform-notifications"],
    queryFn: () => apiClient.getTenantPlatformNotifications(),
  });

  const markRead = useMutation({
    mutationFn: (id: string) => apiClient.markTenantNotificationRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tenant-platform-notifications"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const markAll = useMutation({
    mutationFn: () => apiClient.markAllTenantNotificationsRead(),
    onSuccess: () => {
      toast.success("All marked as read");
      void queryClient.invalidateQueries({ queryKey: ["tenant-platform-notifications"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const items = data?.notifications ?? [];

  return (
    <MainLayout
      title="Platform notifications"
      subtitle="Messages from your SaaS provider about billing, packages, and account updates"
    >
      <div className="flex justify-between items-center mb-4 max-w-3xl">
        <p className="text-sm text-muted-foreground">
          {data?.unread_count ? `${data.unread_count} unread` : "No unread notifications"}
        </p>
        {(data?.unread_count ?? 0) > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => markAll.mutate()}
            disabled={markAll.isPending}
          >
            <CheckCheck className="h-4 w-4 mr-2" />
            Mark all read
          </Button>
        )}
      </div>

      {isLoading ? (
        <Loader2 className="h-8 w-8 animate-spin mx-auto" />
      ) : items.length === 0 ? (
        <Card className="max-w-3xl">
          <CardContent className="py-12 text-center text-muted-foreground">
            <Bell className="h-10 w-10 mx-auto mb-3 opacity-40" />
            No notifications yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 max-w-3xl">
          {items.map((n) => (
            <Card key={n.id} className={n.is_read ? "opacity-75" : ""}>
              <CardHeader className="pb-2 flex flex-row items-start justify-between gap-2">
                <CardTitle className="text-base">{n.title}</CardTitle>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="outline">{n.severity}</Badge>
                  {!n.is_read && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => markRead.mutate(n.id)}
                      disabled={markRead.isPending}
                    >
                      Mark read
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm">{n.message}</p>
                <p className="text-xs text-muted-foreground mt-2">
                  {new Date(n.created_at).toLocaleString()}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </MainLayout>
  );
}
