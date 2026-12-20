import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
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
import { toast } from "sonner";
import { Loader2, Plus, Shield, Trash2, Pencil } from "lucide-react";
import {
  flattenMenuDefinitions,
  getMenuSectionLabel,
  type MenuDefinition,
  type MenuSectionId,
} from "@/lib/navigation-registry";
import { useActionConfirm } from "@/hooks/useActionConfirm";

export interface TenantRoleDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  is_system: boolean;
  is_full_access: boolean;
  legacy_app_role: string | null;
  menu_keys?: string[];
  member_count?: number;
}

interface UserForRoleAssign {
  user_id: string;
  display_name: string | null;
  email: string | null;
  membership_id?: string;
  tenant_role_id?: string | null;
  tenant_role_name?: string | null;
}

interface RoleManagementPanelProps {
  users?: UserForRoleAssign[];
}

function groupMenusBySection(menus: MenuDefinition[]) {
  const sections: MenuSectionId[] = ["main", "pre_system", "system"];
  return sections.map((section) => ({
    section,
    label: getMenuSectionLabel(section),
    items: menus.filter((m) => m.section === section),
  }));
}

export function RoleManagementPanel({ users = [] }: RoleManagementPanelProps) {
  const queryClient = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [createOpen, setCreateOpen] = useState(false);
  const [editRole, setEditRole] = useState<TenantRoleDto | null>(null);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [selectedMenuKeys, setSelectedMenuKeys] = useState<Set<string>>(new Set());

  const menuCatalog = useMemo(() => flattenMenuDefinitions(), []);
  const menuGroups = useMemo(() => groupMenusBySection(menuCatalog), [menuCatalog]);

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ["tenant-roles"],
    queryFn: () => apiClient.getTenantRoles(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.createTenantRole({
        name: newName.trim(),
        description: newDescription.trim() || undefined,
        menu_keys: [...selectedMenuKeys],
      }),
    onSuccess: () => {
      toast.success("Role created");
      setCreateOpen(false);
      setNewName("");
      setNewDescription("");
      setSelectedMenuKeys(new Set());
      void queryClient.invalidateQueries({ queryKey: ["tenant-roles"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveMenusMutation = useMutation({
    mutationFn: ({ roleId, keys }: { roleId: string; keys: string[] }) =>
      apiClient.setTenantRoleMenus(roleId, keys),
    onSuccess: () => {
      toast.success("Menu privileges saved");
      setEditRole(null);
      void queryClient.invalidateQueries({ queryKey: ["tenant-roles"] });
      void queryClient.invalidateQueries({ queryKey: ["users-with-roles"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (roleId: string) => apiClient.deleteTenantRole(roleId),
    onSuccess: () => {
      toast.success("Role deleted");
      void queryClient.invalidateQueries({ queryKey: ["tenant-roles"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const assignMutation = useMutation({
    mutationFn: ({ userId, tenantRoleId }: { userId: string; tenantRoleId: string | null }) =>
      apiClient.assignUserTenantRole(userId, tenantRoleId),
    onSuccess: () => {
      toast.success("User role updated");
      void queryClient.invalidateQueries({ queryKey: ["users-with-roles"] });
      void queryClient.invalidateQueries({ queryKey: ["tenant-roles"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openEditMenus = (role: TenantRoleDto) => {
    setEditRole(role);
    if (role.is_full_access) {
      setSelectedMenuKeys(new Set(menuCatalog.map((m) => m.menu_key)));
    } else {
      setSelectedMenuKeys(new Set(role.menu_keys ?? []));
    }
  };

  const toggleMenuKey = (key: string, checked: boolean) => {
    setSelectedMenuKeys((prev) => {
      const next = new Set(prev);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const toggleSection = (section: MenuSectionId, checked: boolean) => {
    const keys = menuCatalog.filter((m) => m.section === section).map((m) => m.menu_key);
    setSelectedMenuKeys((prev) => {
      const next = new Set(prev);
      for (const k of keys) {
        if (checked) next.add(k);
        else next.delete(k);
      }
      return next;
    });
  };

  const renderMenuTree = (forFullAccess: boolean) => (
    <div className="max-h-[min(60vh,480px)] overflow-y-auto space-y-4 pr-2">
      {forFullAccess && (
        <p className="text-sm text-muted-foreground">
          This role has full access. Menu checkboxes are informational only.
        </p>
      )}
      {menuGroups.map((group) => {
        const sectionKeys = group.items.map((m) => m.menu_key);
        const allChecked = sectionKeys.every((k) => selectedMenuKeys.has(k));
        const someChecked = sectionKeys.some((k) => selectedMenuKeys.has(k));
        return (
          <div key={group.section} className="space-y-2">
            <div className="flex items-center gap-2 border-b pb-2">
              <Checkbox
                id={`section-${group.section}`}
                checked={allChecked}
                disabled={forFullAccess}
                onCheckedChange={(v) => toggleSection(group.section, v === true)}
                className={someChecked && !allChecked ? "opacity-70" : undefined}
              />
              <Label htmlFor={`section-${group.section}`} className="font-semibold cursor-pointer">
                {group.label}
              </Label>
            </div>
            <ul className="ml-6 space-y-1.5">
              {group.items.map((item) => (
                <li key={item.menu_key} className="flex items-start gap-2">
                  <Checkbox
                    id={item.menu_key}
                    checked={selectedMenuKeys.has(item.menu_key) || forFullAccess}
                    disabled={forFullAccess}
                    onCheckedChange={(v) => toggleMenuKey(item.menu_key, v === true)}
                  />
                  <Label htmlFor={item.menu_key} className="text-sm font-normal cursor-pointer leading-snug">
                    {item.label}
                    {item.href && (
                      <span className="block text-xs text-muted-foreground">{item.href}</span>
                    )}
                    {item.is_group && !item.href && (
                      <span className="block text-xs text-muted-foreground">Menu group</span>
                    )}
                  </Label>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6">
      {confirmDialog}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              Roles & menu privileges
            </CardTitle>
            <CardDescription>
              Menus are loaded automatically from your sidebar navigation. Create roles and assign menu access.
            </CardDescription>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            New role
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Role</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Menus</TableHead>
                  <TableHead>Users</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {roles.map((role) => (
                  <TableRow key={role.id}>
                    <TableCell>
                      <div className="font-medium">{role.name}</div>
                      {role.description && (
                        <div className="text-xs text-muted-foreground">{role.description}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      {role.is_system ? (
                        <Badge variant="secondary">System</Badge>
                      ) : (
                        <Badge variant="outline">Custom</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {role.is_full_access ? (
                        <span className="text-sm">All menus</span>
                      ) : (
                        <span className="text-sm">{role.menu_keys?.length ?? 0} items</span>
                      )}
                    </TableCell>
                    <TableCell>{role.member_count ?? 0}</TableCell>
                    <TableCell className="text-right space-x-2">
                      <Button variant="outline" size="sm" onClick={() => openEditMenus(role)}>
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Menus
                      </Button>
                      {!role.is_system && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() =>
                            requestConfirm({
                              title: "Delete role?",
                              description: `Delete custom role "${role.name}"? Users assigned to it will lose this menu set.`,
                              confirmLabel: "Delete",
                              variant: "destructive",
                              onConfirm: () => deleteMutation.mutate(role.id),
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {users.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Assign role to user</CardTitle>
            <CardDescription>
              Custom tenant role controls sidebar menus. Legacy portal role (admin/pharmacist/cashier) still applies for API permissions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Current role</TableHead>
                  <TableHead>Assign</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.user_id}>
                    <TableCell>
                      <div className="font-medium">{u.display_name || u.email}</div>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                    </TableCell>
                    <TableCell>{u.tenant_role_name || "—"}</TableCell>
                    <TableCell>
                      <Select
                        value={u.tenant_role_id ?? "__none__"}
                        onValueChange={(v) =>
                          assignMutation.mutate({
                            userId: u.user_id,
                            tenantRoleId: v === "__none__" ? null : v,
                          })
                        }
                      >
                        <SelectTrigger className="w-[200px]">
                          <SelectValue placeholder="Select role" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Default (by portal role)</SelectItem>
                          {roles.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <FormDialogLayout
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create role"
        description="Select which sidebar menus this role can access."
        footer={
          <Button
            className={formDialogPrimaryButtonClass}
            disabled={!newName.trim() || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            {createMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Create role
          </Button>
        }
      >
        <div className="space-y-4">
          <div>
            <Label htmlFor="role-name">Role name</Label>
            <Input
              id="role-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Store Manager"
            />
          </div>
          <div>
            <Label htmlFor="role-desc">Description</Label>
            <Textarea
              id="role-desc"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              rows={2}
            />
          </div>
          <div>
            <Label>Menu privileges ({selectedMenuKeys.size} selected)</Label>
            {renderMenuTree(false)}
          </div>
        </div>
      </FormDialogLayout>

      <FormDialogLayout
        open={Boolean(editRole)}
        onOpenChange={(open) => !open && setEditRole(null)}
        title={editRole ? `Menu privileges — ${editRole.name}` : "Edit menus"}
        description="All current sidebar items are listed below."
        footer={
          <Button
            className={formDialogPrimaryButtonClass}
            disabled={!editRole || editRole.is_full_access || saveMenusMutation.isPending}
            onClick={() => {
              if (!editRole) return;
              saveMenusMutation.mutate({
                roleId: editRole.id,
                keys: [...selectedMenuKeys],
              });
            }}
          >
            {saveMenusMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Save menus
          </Button>
        }
      >
        {editRole && renderMenuTree(editRole.is_full_access)}
      </FormDialogLayout>
    </div>
  );
}
