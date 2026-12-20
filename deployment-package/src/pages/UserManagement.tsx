import { Fragment, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormDialogLayout, formDialogPrimaryButtonClass } from "@/components/dialogs/FormDialogLayout";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Search,
  Users,
  Shield,
  UserCog,
  Loader2,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  XCircle,
  UserPlus,
  Clock,
} from "lucide-react";
import { useListPagination } from "@/hooks/useListPagination";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { PasswordRevealInput } from "@/components/ui/password-reveal-input";
import { format } from "date-fns";
import { AppRole } from "@/hooks/useAuth";
import { useTenantContext } from "@/contexts/TenantContext";
import { isMotherAccountRole } from "@/lib/mother-account";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RoleManagementPanel } from "@/components/users/RoleManagementPanel";
import { useActionConfirm } from "@/hooks/useActionConfirm";

interface UserWithRole {
  id: string;
  user_id: string;
  display_name: string | null;
  phone: string | null;
  email: string | null;
  created_at: string | null;
  role: AppRole;
  role_id: string;
  tenant_member_role?: string | null;
  membership_id?: string;
  tenant_role_id?: string | null;
  tenant_role_name?: string | null;
}

interface ModulePermission {
  module: string;
  access: boolean;
  description: string;
}

// Define module permissions for each role
const getModulePermissions = (role: AppRole): ModulePermission[] => {
  const allModules: { module: string; roles: AppRole[]; description: string }[] = [
    { module: "Dashboard", roles: ["admin", "pharmacist", "cashier"], description: "View dashboard and analytics" },
    { module: "Point of Sale", roles: ["admin", "pharmacist", "cashier"], description: "Process sales transactions" },
    { module: "Sales History", roles: ["admin", "pharmacist", "cashier"], description: "View sales history and reports" },
    { module: "Inventory Management", roles: ["admin", "pharmacist"], description: "Manage inventory and medicines" },
    { module: "Opening Stock", roles: ["admin", "pharmacist"], description: "Entry, list, and approval of opening stock" },
    { module: "Stock Adjustments", roles: ["admin", "pharmacist"], description: "Entry, list, and approval of stock adjustments" },
    { module: "Stock Reports", roles: ["admin", "pharmacist"], description: "Item-wise and batch-wise stock reports" },
    { module: "Requisition Management", roles: ["admin", "pharmacist"], description: "Create and manage requisitions" },
    { module: "Procurement Management", roles: ["admin", "pharmacist"], description: "Purchase orders and approvals" },
    { module: "Stock Operations", roles: ["admin", "pharmacist"], description: "GRN, transfers, returns, and misc operations" },
    { module: "Prescriptions", roles: ["admin", "pharmacist"], description: "Manage prescriptions and OCR" },
    { module: "Patients", roles: ["admin", "pharmacist"], description: "Manage patient records" },
    { module: "Accounts Module", roles: ["admin"], description: "Financial transactions, P&L, customer dues" },
    { module: "Organization Account (billing)", roles: ["admin"], description: "Subscription, invoices — mother account (owner) only" },
    { module: "E-commerce Management", roles: ["admin"], description: "E-commerce settings, products, orders, analytics" },
    { module: "Customer Reminders", roles: ["admin"], description: "Manage customer reminders and notifications" },
    { module: "Stock Alerts", roles: ["admin", "pharmacist"], description: "View stock alerts and notifications" },
    { module: "Master Data", roles: ["admin"], description: "Store, customer, supplier, medicine setup" },
    { module: "Customer Portal", roles: ["customer"], description: "Sign in and receive purchase reminders" },
    { module: "User Management", roles: ["admin"], description: "Manage users and roles" },
    { module: "Settings", roles: ["admin"], description: "System configuration and settings" },
    { module: "Audit Logs", roles: ["admin"], description: "View system audit logs" },
    { module: "Reports", roles: ["admin"], description: "Generate and view reports" },
  ];

  return allModules.map((mod) => ({
    module: mod.module,
    access: mod.roles.includes(role),
    description: mod.description,
  }));
};

export default function UserManagement() {
  const { isMotherAccount } = useTenantContext();
  const queryClient = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [editingUser, setEditingUser] = useState<UserWithRole | null>(null);
  const [newRole, setNewRole] = useState<AppRole>("cashier");
  const [expandedUsers, setExpandedUsers] = useState<Set<string>>(new Set());
  const [createOpen, setCreateOpen] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newUserPhone, setNewUserPhone] = useState("");
  const [newUserRole, setNewUserRole] = useState<AppRole>("cashier");
  const [staffApproveRoles, setStaffApproveRoles] = useState<Record<string, AppRole>>({});
  const [staffApproveTenantRoles, setStaffApproveTenantRoles] = useState<Record<string, string>>({});

  const { data: tenantRoles = [] } = useQuery({
    queryKey: ["tenant-roles"],
    queryFn: () => apiClient.getTenantRoles(),
  });

  const { data: pendingAccess } = useQuery({
    queryKey: ["pending-access-approvals"],
    queryFn: () => apiClient.getPendingAccessApprovals(),
  });

  const pendingStaff = (pendingAccess?.staff ?? []) as Array<{
    membership_id: string;
    email?: string;
    display_name?: string;
    portal_role?: string;
    invited_at?: string;
  }>;
  const pendingCustomers = (pendingAccess?.customers ?? []) as Array<{
    customer_id: string;
    email?: string;
    name?: string;
    phone?: string;
    display_name?: string;
  }>;

  const approveStaffMutation = useMutation({
    mutationFn: ({
      membershipId,
      role,
      tenantRoleId,
    }: {
      membershipId: string;
      role: AppRole;
      tenantRoleId?: string;
    }) => apiClient.approveStaffAccess(membershipId, role, tenantRoleId),
    onSuccess: () => {
      toast.success("Staff member approved — they can sign in with full menu access.");
      void queryClient.invalidateQueries({ queryKey: ["pending-access-approvals"] });
      void queryClient.invalidateQueries({ queryKey: ["users-with-roles"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rejectStaffMutation = useMutation({
    mutationFn: (membershipId: string) => apiClient.rejectStaffAccess(membershipId),
    onSuccess: () => {
      toast.success("Staff request rejected");
      void queryClient.invalidateQueries({ queryKey: ["pending-access-approvals"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const approveCustomerMutation = useMutation({
    mutationFn: (customerId: string) => apiClient.approveCustomerPortalAccess(customerId),
    onSuccess: () => {
      toast.success("Customer portal access approved");
      void queryClient.invalidateQueries({ queryKey: ["pending-access-approvals"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rejectCustomerMutation = useMutation({
    mutationFn: (customerId: string) => apiClient.rejectCustomerPortalAccess(customerId),
    onSuccess: () => {
      toast.success("Customer request rejected");
      void queryClient.invalidateQueries({ queryKey: ["pending-access-approvals"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const { data: users, isLoading, error } = useQuery({
    queryKey: ["users-with-roles"],
    queryFn: async () => {
      const usersList = await apiClient.get<UserWithRole[]>("/users");
      return usersList.map((row) => ({
        id: row.id,
        user_id: row.user_id,
        display_name: row.display_name || row.email?.split("@")[0] || null,
        phone: row.phone || null,
        email: row.email || null,
        created_at: row.created_at || null,
        role: (String(row.role || "cashier").toLowerCase() as AppRole) || "cashier",
        role_id: row.role_id || "",
        tenant_member_role: (row as { tenant_member_role?: string }).tenant_member_role ?? null,
        membership_id: (row as { membership_id?: string }).membership_id,
        tenant_role_id: (row as { tenant_role_id?: string }).tenant_role_id ?? null,
        tenant_role_name: (row as { tenant_role_name?: string }).tenant_role_name ?? null,
      }));
    },
  });

  const transferOwnerMutation = useMutation({
    mutationFn: (userId: string) => apiClient.transferOrganizationOwner(userId),
    onSuccess: () => {
      toast.success("Organization mother account transferred");
      void queryClient.invalidateQueries({ queryKey: ["users-with-roles"] });
      window.location.reload();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createUserMutation = useMutation({
    mutationFn: () =>
      apiClient.createUser({
        email: newUserEmail.trim(),
        password: newUserPassword,
        displayName: newUserName.trim(),
        phone: newUserPhone.trim() || undefined,
        role: newUserRole,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users-with-roles"] });
      toast.success("User created successfully");
      setCreateOpen(false);
      setNewUserEmail("");
      setNewUserPassword("");
      setNewUserName("");
      setNewUserPhone("");
      setNewUserRole("cashier");
    },
    onError: (err: Error) => toast.error(err.message || "Failed to create user"),
  });

  // Update user role mutation
  const updateRoleMutation = useMutation({
    mutationFn: async ({ userId, newRole }: { userId: string; newRole: AppRole }) => {
      await apiClient.updateUserRole(userId, newRole);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users-with-roles"] });
      toast.success("User role updated successfully");
      setEditingUser(null);
    },
    onError: (error) => {
      toast.error(`Failed to update role: ${error.message}`);
    },
  });

  const handleUpdateRole = () => {
    if (!editingUser) return;
    updateRoleMutation.mutate({ userId: editingUser.user_id, newRole });
  };

  const getRoleBadgeVariant = (role: AppRole) => {
    switch (role) {
      case "admin":
        return "destructive";
      case "pharmacist":
        return "default";
      case "cashier":
        return "secondary";
      case "customer":
        return "outline";
      default:
        return "outline";
    }
  };

  const filteredUsersList = useMemo(() => {
    if (!users) return [];
    return users.filter((user) => {
      const matchesSearch =
        user.display_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.phone?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.email?.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesRole = roleFilter === "all" || user.role === roleFilter;
      return matchesSearch && matchesRole;
    });
  }, [users, searchTerm, roleFilter]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pageUsers,
    totalCount: userListCount,
    showingFrom,
    showingTo,
  } = useListPagination(filteredUsersList, 10, [searchTerm, roleFilter, users?.length]);

  const roleCounts = {
    admin: users?.filter((u) => u.role === "admin").length || 0,
    pharmacist: users?.filter((u) => u.role === "pharmacist").length || 0,
    cashier: users?.filter((u) => u.role === "cashier").length || 0,
    customer: users?.filter((u) => u.role === "customer").length || 0,
  };

  const usersForRoleAssign = useMemo(
    () =>
      (users ?? []).map((u) => ({
        user_id: u.user_id,
        display_name: u.display_name,
        email: u.email,
        membership_id: u.membership_id,
        tenant_role_id: u.tenant_role_id,
        tenant_role_name: u.tenant_role_name,
      })),
    [users]
  );

  return (
    <MainLayout
      title="User Management"
      subtitle="Create users, assign roles, and configure menu privileges"
    >
      {confirmDialog}
      <Tabs defaultValue="users" className="space-y-6">
        <TabsList>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="roles">Roles & menu privileges</TabsTrigger>
        </TabsList>

        <TabsContent value="roles" className="mt-0">
          <RoleManagementPanel users={usersForRoleAssign} />
        </TabsContent>

        <TabsContent value="users" className="mt-0 space-y-6">
      <div className="flex justify-end">
        <Button onClick={() => setCreateOpen(true)}>
          <UserPlus className="h-4 w-4 mr-2" />
          Add User
        </Button>
      </div>

      {(pendingStaff.length > 0 || pendingCustomers.length > 0) && (
        <Card className="mb-6 border-amber-500/30 bg-amber-500/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-5 w-5 text-amber-600" />
              Pending access requests
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Approve staff and customer sign-ups from your Company ID. Assign a menu role when
              approving staff.
            </p>
          </CardHeader>
          <CardContent className="space-y-6">
            {pendingStaff.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-sm font-semibold">Staff ({pendingStaff.length})</h3>
                <div className="space-y-2">
                  {pendingStaff.map((row) => {
                    const id = String(row.membership_id);
                    const approveRole = staffApproveRoles[id] ?? "cashier";
                    return (
                      <div
                        key={id}
                        className="flex flex-col gap-2 rounded-lg border border-border/80 bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="font-medium text-sm">
                            {row.display_name || row.email || "Staff user"}
                          </p>
                          <p className="text-xs text-muted-foreground">{row.email}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Select
                            value={approveRole}
                            onValueChange={(v) => {
                              const role = v as AppRole;
                              setStaffApproveRoles((prev) => ({ ...prev, [id]: role }));
                              const match = tenantRoles.find((r) => r.legacy_app_role === role);
                              if (match) {
                                setStaffApproveTenantRoles((prev) => ({ ...prev, [id]: match.id }));
                              }
                            }}
                          >
                            <SelectTrigger className="w-[130px] h-8">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="cashier">Cashier</SelectItem>
                              <SelectItem value="pharmacist">Pharmacist</SelectItem>
                              <SelectItem value="admin">Admin</SelectItem>
                            </SelectContent>
                          </Select>
                          <Select
                            value={staffApproveTenantRoles[id] ?? ""}
                            onValueChange={(v) =>
                              setStaffApproveTenantRoles((prev) => ({ ...prev, [id]: v }))
                            }
                          >
                            <SelectTrigger className="w-[160px] h-8">
                              <SelectValue placeholder="Menu role" />
                            </SelectTrigger>
                            <SelectContent>
                              {tenantRoles.map((r) => (
                                <SelectItem key={r.id} value={r.id}>
                                  {r.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button
                            size="sm"
                            disabled={approveStaffMutation.isPending}
                            onClick={() =>
                              approveStaffMutation.mutate({
                                membershipId: id,
                                role: approveRole,
                                tenantRoleId: staffApproveTenantRoles[id],
                              })
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={rejectStaffMutation.isPending}
                            onClick={() => rejectStaffMutation.mutate(id)}
                          >
                            Reject
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {pendingCustomers.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-sm font-semibold">
                  Customer portal ({pendingCustomers.length})
                </h3>
                <div className="space-y-2">
                  {pendingCustomers.map((row) => {
                    const id = String(row.customer_id);
                    return (
                      <div
                        key={id}
                        className="flex flex-col gap-2 rounded-lg border border-border/80 bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="font-medium text-sm">
                            {row.display_name || row.name || row.email || "Customer"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {[row.phone, row.email].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            disabled={approveCustomerMutation.isPending}
                            onClick={() => approveCustomerMutation.mutate(id)}
                          >
                            Approve portal
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={rejectCustomerMutation.isPending}
                            onClick={() => rejectCustomerMutation.mutate(id)}
                          >
                            Reject
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-4 mb-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Users</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{users?.length || 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Admins</CardTitle>
            <Shield className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{roleCounts.admin}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pharmacists</CardTitle>
            <UserCog className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{roleCounts.pharmacist}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Cashiers</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{roleCounts.cashier}</div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, email, or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Filter by role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Roles</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="pharmacist">Pharmacist</SelectItem>
                <SelectItem value="cashier">Cashier</SelectItem>
                <SelectItem value="customer">Customer</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Users Table */}
      <Card>
        <CardHeader>
          <CardTitle>Team Members</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <div className="text-center py-8 text-destructive">
              <p className="font-medium">Failed to load users</p>
              <p className="text-sm text-muted-foreground mt-1">
                {error instanceof Error ? error.message : "Unknown error occurred"}
              </p>
            </div>
          ) : users && users.length > 0 ? (
            <Fragment>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[50px]"></TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Modules Access</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageUsers.map((user) => {
                  const permissions = getModulePermissions(user.role);
                  const accessibleModules = permissions.filter(p => p.access);
                  const isExpanded = expandedUsers.has(user.id);
                  
                  return (
                    <Fragment key={user.id}>
                      <TableRow>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={() => {
                              const newExpanded = new Set(expandedUsers);
                              if (isExpanded) {
                                newExpanded.delete(user.id);
                              } else {
                                newExpanded.add(user.id);
                              }
                              setExpandedUsers(newExpanded);
                            }}
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </Button>
                        </TableCell>
                        <TableCell className="font-medium">
                          {user.display_name || "Unnamed User"}
                        </TableCell>
                        <TableCell className="text-sm">{user.email || "-"}</TableCell>
                        <TableCell>{user.phone || "-"}</TableCell>
                        <TableCell>
                          <Badge variant={getRoleBadgeVariant(user.role)}>
                            {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {accessibleModules.length} modules
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {user.created_at
                            ? format(new Date(user.created_at), "MMM d, yyyy")
                            : "-"}
                        </TableCell>
                        <TableCell className="text-right space-x-2">
                          {isMotherAccountRole(user.tenant_member_role) && (
                            <Badge variant="default" className="mr-1">
                              Mother account
                            </Badge>
                          )}
                          {isMotherAccount &&
                            !isMotherAccountRole(user.tenant_member_role) &&
                            user.role !== "customer" && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  requestConfirm({
                                    title: "Transfer organization owner?",
                                    description: `Make ${user.email} the organization mother account (owner)? You will become tenant admin.`,
                                    confirmLabel: "Transfer owner",
                                    variant: "primary",
                                    onConfirm: () => transferOwnerMutation.mutate(user.user_id),
                                  })
                                }
                              >
                                Set as owner
                              </Button>
                            )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingUser(user);
                              setNewRole(user.role);
                            }}
                          >
                            Change Role
                          </Button>
                        </TableCell>
                      </TableRow>
                      {isExpanded && (
                        <TableRow>
                          <TableCell colSpan={8} className="bg-muted/50">
                            <div className="py-4 px-4">
                              <h4 className="font-semibold mb-3 text-sm">Module Permissions</h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                {permissions.map((perm) => (
                                  <div
                                    key={perm.module}
                                    className="flex items-start gap-2 p-2 rounded-md border bg-background"
                                  >
                                    {perm.access ? (
                                      <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                                    ) : (
                                      <XCircle className="h-4 w-4 text-gray-400 mt-0.5 flex-shrink-0" />
                                    )}
                                    <div className="flex-1 min-w-0">
                                      <div className={`text-sm font-medium ${perm.access ? 'text-foreground' : 'text-muted-foreground'}`}>
                                        {perm.module}
                                      </div>
                                      <div className="text-xs text-muted-foreground mt-0.5">
                                        {perm.description}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
            {userListCount > 0 && (
              <TablePaginationBar
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                showingFrom={showingFrom}
                showingTo={showingTo}
                totalCount={userListCount}
              />
            )}
            </Fragment>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              No users found matching your criteria.
            </div>
          )}
        </CardContent>
      </Card>

      <FormDialogLayout
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Add User"
        description="Create a staff or customer login. Customers should use the Customer tab on the sign-up page for phone linking."
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => createUserMutation.mutate()}
              disabled={
                createUserMutation.isPending ||
                !newUserEmail.trim() ||
                !newUserPassword ||
                newUserPassword.length < 6 ||
                !newUserName.trim()
              }
              className={formDialogPrimaryButtonClass}
            >
              {createUserMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating…
                </>
              ) : (
                "Create User"
              )}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="new-user-name" className="text-sm font-medium">Display name</Label>
            <Input
              id="new-user-name"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="Full name"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-user-email" className="text-sm font-medium">Email</Label>
            <Input
              id="new-user-email"
              type="email"
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="user@example.com"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-user-phone" className="text-sm font-medium">Phone (optional)</Label>
            <Input
              id="new-user-phone"
              value={newUserPhone}
              onChange={(e) => setNewUserPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-user-password" className="text-sm font-medium">Password</Label>
            <PasswordRevealInput
              id="new-user-password"
              value={newUserPassword}
              onChange={(e) => setNewUserPassword(e.target.value)}
              placeholder="Min. 6 characters"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-sm font-medium">Role</Label>
            <Select value={newUserRole} onValueChange={(v) => setNewUserRole(v as AppRole)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="pharmacist">Pharmacist</SelectItem>
                <SelectItem value="cashier">Cashier</SelectItem>
                <SelectItem value="customer">Customer</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </FormDialogLayout>

      <FormDialogLayout
        open={!!editingUser}
        onOpenChange={(open) => !open && setEditingUser(null)}
        title="Change User Role"
        description={`Update the role for ${editingUser?.display_name || "this user"}.`}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setEditingUser(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleUpdateRole}
              disabled={updateRoleMutation.isPending}
              className={formDialogPrimaryButtonClass}
            >
              {updateRoleMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Updating…
                </>
              ) : (
                "Update Role"
              )}
            </Button>
          </>
        }
      >
        <div className="space-y-2">
          <Label className="text-sm font-medium">New role</Label>
          <Select value={newRole} onValueChange={(v) => setNewRole(v as AppRole)}>
            <SelectTrigger>
              <SelectValue placeholder="Select a role" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-destructive" />
                  Admin — full access
                </div>
              </SelectItem>
              <SelectItem value="pharmacist">
                <div className="flex items-center gap-2">
                  <UserCog className="h-4 w-4 text-primary" />
                  Pharmacist — inventory & dispensing
                </div>
              </SelectItem>
              <SelectItem value="cashier">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Cashier — POS only
                </div>
              </SelectItem>
              <SelectItem value="customer">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Customer — portal access
                </div>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </FormDialogLayout>
        </TabsContent>
      </Tabs>
    </MainLayout>
  );
}
