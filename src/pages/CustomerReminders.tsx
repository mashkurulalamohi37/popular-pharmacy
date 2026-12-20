import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { Loader2, Bell, Calendar, Users, Activity, Send, RefreshCw, Plus, Trash2, Edit } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useActionConfirm } from "@/hooks/useActionConfirm";

interface ReminderSchedule {
  id: string;
  customer_name: string;
  customer_phone: string;
  medicine_name: string;
  reminder_type: string;
  days_before: number;
  preferred_time: string;
  next_reminder_at: string;
  is_active: boolean;
}

interface PurchasePattern {
  id: string;
  customer_name: string;
  customer_phone: string;
  medicine_name: string;
  pattern_type: string;
  interval_days: number;
  expected_next_purchase_date: string;
  confidence_score: number;
}

interface ReminderNotification {
  id: string;
  customer_name: string;
  medicine_name: string;
  message_sent: string;
  status: string;
  sent_at: string;
  response_received: string | null;
}

export default function CustomerReminders() {
  const queryClient = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [selectedTab, setSelectedTab] = useState("schedules");
  const [selectedPattern, setSelectedPattern] = useState<PurchasePattern | null>(null);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  
  // Form state
  const [reminderType, setReminderType] = useState("whatsapp");
  const [daysBefore, setDaysBefore] = useState("2");
  const [preferredTime, setPreferredTime] = useState("10:00");
  const [messageTemplate, setMessageTemplate] = useState("");

  // Fetch schedules
  const { data: schedules = [], isLoading: schedulesLoading } = useQuery<ReminderSchedule[]>({
    queryKey: ["reminder-schedules"],
    queryFn: () => apiClient.getReminderSchedules(),
  });

  // Fetch patterns
  const { data: patterns = [], isLoading: patternsLoading } = useQuery<PurchasePattern[]>({
    queryKey: ["purchase-patterns"],
    queryFn: () => apiClient.getAllPatterns(),
  });

  // Fetch upcoming reminders (next 7 days)
  const { data: upcomingReminders = [] } = useQuery<ReminderSchedule[]>({
    queryKey: ["upcoming-reminders"],
    queryFn: () => apiClient.getUpcomingReminders(7),
  });

  // Fetch notifications
  const { data: notifications = [], isLoading: notificationsLoading } = useQuery<ReminderNotification[]>({
    queryKey: ["reminder-notifications"],
    queryFn: () => apiClient.getReminderNotifications({ limit: 50 }),
  });

  // Create schedule mutation
  const createScheduleMutation = useMutation({
    mutationFn: (data: any) => apiClient.createReminderSchedule(data),
    onSuccess: () => {
      toast.success("Reminder schedule created");
      queryClient.invalidateQueries({ queryKey: ["reminder-schedules"] });
      setIsCreateDialogOpen(false);
      resetForm();
    },
    onError: (err: any) => toast.error(err?.message || "Failed to create schedule"),
  });

  // Send reminder mutation
  const sendReminderMutation = useMutation({
    mutationFn: (scheduleId: string) => apiClient.sendReminder(scheduleId),
    onSuccess: () => {
      toast.success("Reminder sent successfully");
      queryClient.invalidateQueries({ queryKey: ["reminder-notifications"] });
      queryClient.invalidateQueries({ queryKey: ["reminder-schedules"] });
    },
    onError: (err: any) => toast.error(err?.message || "Failed to send reminder"),
  });

  // Delete schedule mutation
  const deleteScheduleMutation = useMutation({
    mutationFn: (id: string) => apiClient.deleteReminderSchedule(id),
    onSuccess: () => {
      toast.success("Schedule deleted");
      queryClient.invalidateQueries({ queryKey: ["reminder-schedules"] });
    },
    onError: (err: any) => toast.error(err?.message || "Failed to delete schedule"),
  });

  // Backfill purchase history mutation
  const backfillHistoryMutation = useMutation({
    mutationFn: () => apiClient.backfillPurchaseHistory(),
    onSuccess: (data) => {
      toast.success(`Purchase history backfilled: ${data.inserted} inserted, ${data.updated} updated`);
    },
    onError: (err: any) => toast.error(err?.message || "Failed to backfill history"),
  });

  // Analyze patterns mutation
  const analyzePatternsMutation = useMutation({
    mutationFn: () => apiClient.analyzeAllPatterns(),
    onSuccess: (data) => {
      toast.success(`Pattern analysis completed: ${data.analyzed} analyzed, ${data.errors} errors`);
      queryClient.invalidateQueries({ queryKey: ["purchase-patterns"] });
    },
    onError: (err: any) => toast.error(err?.message || "Failed to analyze patterns"),
  });

  const resetForm = () => {
    setReminderType("whatsapp");
    setDaysBefore("2");
    setPreferredTime("10:00");
    setMessageTemplate("");
    setSelectedPattern(null);
  };

  const handleCreateSchedule = () => {
    if (!selectedPattern) {
      toast.error("Please select a pattern");
      return;
    }

    createScheduleMutation.mutate({
      pattern_id: selectedPattern.id,
      reminder_type: reminderType,
      days_before: parseInt(daysBefore),
      preferred_time: preferredTime + ":00",
      message_template: messageTemplate || undefined,
    });
  };

  const handleSendReminder = (scheduleId: string) => {
    requestConfirm({
      title: "Send reminder now?",
      description: "Send this reminder to the customer immediately?",
      confirmLabel: "Send",
      variant: "primary",
      onConfirm: () => sendReminderMutation.mutate(scheduleId),
    });
  };

  const handleDeleteSchedule = (id: string) => {
    requestConfirm({
      title: "Delete schedule?",
      description: "Delete this reminder schedule? This cannot be undone.",
      confirmLabel: "Delete",
      variant: "destructive",
      onConfirm: () => deleteScheduleMutation.mutate(id),
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "sent":
        return <Badge variant="default" className="bg-blue-100 text-blue-800">Sent</Badge>;
      case "delivered":
        return <Badge variant="default" className="bg-green-100 text-green-800">Delivered</Badge>;
      case "read":
        return <Badge variant="default" className="bg-purple-100 text-purple-800">Read</Badge>;
      case "responded":
        return <Badge variant="default" className="bg-teal-100 text-teal-800">Responded</Badge>;
      case "failed":
        return <Badge variant="destructive">Failed</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getPatternTypeBadge = (patternType: string) => {
    const colors: Record<string, string> = {
      weekly: "bg-blue-100 text-blue-800",
      biweekly: "bg-indigo-100 text-indigo-800",
      monthly: "bg-purple-100 text-purple-800",
      irregular: "bg-gray-100 text-gray-800",
    };
    return (
      <Badge className={colors[patternType] || colors.irregular}>
        {patternType.charAt(0).toUpperCase() + patternType.slice(1)}
      </Badge>
    );
  };

  return (
    <MainLayout title="Customer Purchase Reminders" subtitle="Manage customer purchase reminders and notifications">
      {confirmDialog}
      <div className="space-y-6">
        {/* Stats Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <div className="bg-white p-4 rounded-lg border">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Active Schedules</p>
                <p className="text-2xl font-bold">{schedules.length}</p>
              </div>
              <Bell className="h-8 w-8 text-blue-500" />
            </div>
          </div>
          <div className="bg-white p-4 rounded-lg border">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Detected Patterns</p>
                <p className="text-2xl font-bold">{patterns.length}</p>
              </div>
              <Activity className="h-8 w-8 text-green-500" />
            </div>
          </div>
          <div className="bg-white p-4 rounded-lg border">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Upcoming (7 days)</p>
                <p className="text-2xl font-bold">{upcomingReminders.length}</p>
              </div>
              <Calendar className="h-8 w-8 text-orange-500" />
            </div>
          </div>
          <div className="bg-white p-4 rounded-lg border">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Notifications Sent</p>
                <p className="text-2xl font-bold">{notifications.length}</p>
              </div>
              <Send className="h-8 w-8 text-purple-500" />
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            <Button
              onClick={() => backfillHistoryMutation.mutate()}
              disabled={backfillHistoryMutation.isPending}
              variant="outline"
            >
              {backfillHistoryMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4 mr-2" />
              )}
              Backfill Purchase History
            </Button>
            <Button
              onClick={() => analyzePatternsMutation.mutate()}
              disabled={analyzePatternsMutation.isPending}
              variant="outline"
            >
              {analyzePatternsMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4 mr-2" />
              )}
              Analyze All Patterns
            </Button>
          </div>
          <Dialog 
            open={isCreateDialogOpen} 
            onOpenChange={(open) => {
              setIsCreateDialogOpen(open);
              if (open) {
                // Refetch patterns when dialog opens
                queryClient.invalidateQueries({ queryKey: ["purchase-patterns"] });
              } else {
                resetForm();
              }
            }}
          >
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                Create Reminder Schedule
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Create Reminder Schedule</DialogTitle>
                <DialogDescription>
                  Select a purchase pattern and configure reminder settings
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Purchase Pattern *</Label>
                  {patternsLoading ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground p-3 bg-gray-50 border border-gray-200 rounded">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading patterns...
                    </div>
                  ) : patterns.length === 0 ? (
                    <div className="text-sm text-muted-foreground p-3 bg-yellow-50 border border-yellow-200 rounded">
                      <div className="font-medium mb-1">No patterns found</div>
                      <div>Please follow these steps:</div>
                      <ol className="list-decimal list-inside mt-2 space-y-1">
                        <li>Click "Backfill Purchase History" to process existing sales data</li>
                        <li>Click "Analyze All Patterns" to detect purchase patterns</li>
                        <li>Then return here to create reminder schedules</li>
                      </ol>
                    </div>
                  ) : (
                    <>
                      <Select
                        value={selectedPattern?.id || ""}
                        onValueChange={(value) => {
                          const pattern = patterns.find((p) => p.id === value);
                          setSelectedPattern(pattern || null);
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select a purchase pattern">
                            {selectedPattern 
                              ? `${selectedPattern.customer_name} - ${selectedPattern.medicine_name}`
                              : "Select a purchase pattern"
                            }
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent className="max-h-[300px]">
                          {patterns.map((pattern) => (
                            <SelectItem key={pattern.id} value={pattern.id} className="py-2">
                              <div className="flex flex-col gap-1">
                                <span className="font-medium">{pattern.customer_name} - {pattern.medicine_name}</span>
                                <span className="text-xs text-muted-foreground">
                                  {pattern.pattern_type} pattern, every {pattern.interval_days} days
                                  {pattern.confidence_score !== null && ` (${Number(pattern.confidence_score || 0).toFixed(1)}% confidence)`}
                                </span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {selectedPattern && (
                        <div className="text-sm p-3 bg-blue-50 border border-blue-200 rounded">
                          <div className="font-medium mb-2 text-blue-900">Selected Pattern Details:</div>
                          <div className="space-y-1 text-blue-800">
                            <div><span className="font-medium">Customer:</span> {selectedPattern.customer_name} ({selectedPattern.customer_phone})</div>
                            <div><span className="font-medium">Medicine:</span> {selectedPattern.medicine_name}</div>
                            <div><span className="font-medium">Pattern:</span> {selectedPattern.pattern_type} (every {selectedPattern.interval_days} days)</div>
                            <div><span className="font-medium">Next expected purchase:</span> {format(new Date(selectedPattern.expected_next_purchase_date), "MMM dd, yyyy")}</div>
                            <div><span className="font-medium">Confidence:</span> {Number(selectedPattern.confidence_score || 0).toFixed(1)}%</div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Reminder Type</Label>
                    <Select value={reminderType} onValueChange={setReminderType}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="whatsapp">WhatsApp</SelectItem>
                        <SelectItem value="sms">SMS</SelectItem>
                        <SelectItem value="email">Email</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>Days Before Purchase</Label>
                    <Input
                      type="number"
                      min="1"
                      max="30"
                      value={daysBefore}
                      onChange={(e) => setDaysBefore(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Preferred Time</Label>
                  <Input
                    type="time"
                    value={preferredTime}
                    onChange={(e) => setPreferredTime(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Message Template (Optional)</Label>
                  <Textarea
                    placeholder="Hi {customer_name}, this is a reminder to order your {medicine_name}..."
                    value={messageTemplate}
                    onChange={(e) => setMessageTemplate(e.target.value)}
                    rows={4}
                  />
                  <p className="text-xs text-muted-foreground">
                    Use {"{customer_name}"} and {"{medicine_name}"} as placeholders
                  </p>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    onClick={handleCreateSchedule}
                    disabled={!selectedPattern || patterns.length === 0 || createScheduleMutation.isPending}
                  >
                    {createScheduleMutation.isPending ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : null}
                    Create Schedule
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {/* Tabs */}
        <Tabs value={selectedTab} onValueChange={setSelectedTab}>
          <TabsList>
            <TabsTrigger value="schedules">Reminder Schedules</TabsTrigger>
            <TabsTrigger value="patterns">Purchase Patterns</TabsTrigger>
            <TabsTrigger value="notifications">Notification History</TabsTrigger>
          </TabsList>

          <TabsContent value="schedules" className="space-y-4">
            <div className="bg-white rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead>Medicine</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Days Before</TableHead>
                    <TableHead>Preferred Time</TableHead>
                    <TableHead>Next Reminder</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {schedulesLoading ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                      </TableCell>
                    </TableRow>
                  ) : schedules.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        No reminder schedules found
                      </TableCell>
                    </TableRow>
                  ) : (
                    schedules.map((schedule) => (
                      <TableRow key={schedule.id}>
                        <TableCell>
                          <div>
                            <div className="font-medium">{schedule.customer_name}</div>
                            <div className="text-sm text-muted-foreground">{schedule.customer_phone}</div>
                          </div>
                        </TableCell>
                        <TableCell>{schedule.medicine_name}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{schedule.reminder_type}</Badge>
                        </TableCell>
                        <TableCell>{schedule.days_before} days</TableCell>
                        <TableCell>{schedule.preferred_time}</TableCell>
                        <TableCell>
                          {schedule.next_reminder_at
                            ? format(new Date(schedule.next_reminder_at), "MMM dd, yyyy HH:mm")
                            : "N/A"}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleSendReminder(schedule.id)}
                              disabled={sendReminderMutation.isPending}
                            >
                              <Send className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDeleteSchedule(schedule.id)}
                              disabled={deleteScheduleMutation.isPending}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          <TabsContent value="patterns" className="space-y-4">
            <div className="bg-white rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead>Medicine</TableHead>
                    <TableHead>Pattern Type</TableHead>
                    <TableHead>Interval (Days)</TableHead>
                    <TableHead>Expected Next Purchase</TableHead>
                    <TableHead>Confidence</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {patternsLoading ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                      </TableCell>
                    </TableRow>
                  ) : patterns.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                        No purchase patterns detected. Click "Analyze All Patterns" to start.
                      </TableCell>
                    </TableRow>
                  ) : (
                    patterns.map((pattern) => (
                      <TableRow key={pattern.id}>
                        <TableCell>
                          <div>
                            <div className="font-medium">{pattern.customer_name}</div>
                            <div className="text-sm text-muted-foreground">{pattern.customer_phone}</div>
                          </div>
                        </TableCell>
                        <TableCell>{pattern.medicine_name}</TableCell>
                        <TableCell>{getPatternTypeBadge(pattern.pattern_type)}</TableCell>
                        <TableCell>{pattern.interval_days} days</TableCell>
                        <TableCell>
                          {format(new Date(pattern.expected_next_purchase_date), "MMM dd, yyyy")}
                        </TableCell>
                        <TableCell>
                          <Badge variant={pattern.confidence_score >= 70 ? "default" : "secondary"}>
                            {Number(pattern.confidence_score || 0).toFixed(1)}%
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          <TabsContent value="notifications" className="space-y-4">
            <div className="bg-white rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead>Medicine</TableHead>
                    <TableHead>Message</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Response</TableHead>
                    <TableHead>Sent At</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {notificationsLoading ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                      </TableCell>
                    </TableRow>
                  ) : notifications.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                        No notifications sent yet
                      </TableCell>
                    </TableRow>
                  ) : (
                    notifications.map((notification) => (
                      <TableRow key={notification.id}>
                        <TableCell>{notification.customer_name}</TableCell>
                        <TableCell>{notification.medicine_name}</TableCell>
                        <TableCell className="max-w-xs truncate">{notification.message_sent}</TableCell>
                        <TableCell>{getStatusBadge(notification.status)}</TableCell>
                        <TableCell>
                          {notification.response_received ? (
                            <Badge variant="outline">{notification.response_received}</Badge>
                          ) : (
                            "-"
                          )}
                        </TableCell>
                        <TableCell>
                          {format(new Date(notification.sent_at), "MMM dd, yyyy HH:mm")}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </MainLayout>
  );
}
