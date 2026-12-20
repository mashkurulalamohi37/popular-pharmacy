import { Fragment, useEffect, useMemo, useState, useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { useListPagination } from "@/hooks/useListPagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { useActionConfirm } from "@/hooks/useActionConfirm";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { Loader2, Plus, Search, Building2, Phone, Edit, Trash2, X, Mail, User } from "lucide-react";

type ContactPerson = {
  id?: string;
  name: string;
  phone: string;
  email: string;
  designation: string;
  is_primary: boolean;
  notes: string;
};

type Supplier = {
  id: string;
  company_name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
  tax_id?: string | null;
  website?: string | null;
  notes?: string | null;
  is_active: boolean;
  contact_persons?: ContactPerson[];
  created_at: string;
  updated_at: string;
};

type SupplierForm = {
  company_name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  tax_id: string;
  website: string;
  notes: string;
  contact_persons: ContactPerson[];
};

const emptyForm: SupplierForm = {
  company_name: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  state: "",
  postal_code: "",
  country: "",
  tax_id: "",
  website: "",
  notes: "",
  contact_persons: [],
};

const emptyContactPerson: ContactPerson = {
  name: "",
  phone: "",
  email: "",
  designation: "",
  is_primary: false,
  notes: "",
};

export default function SupplierSetup() {
  const queryClient = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [formData, setFormData] = useState<SupplierForm>(emptyForm);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [supplierToDelete, setSupplierToDelete] = useState<Supplier | null>(null);

  const { data: suppliers, isLoading, refetch: refetchSuppliers } = useQuery<Supplier[]>({
    queryKey: ["suppliers"],
    queryFn: () => apiClient.get<Supplier[]>("/purchasing/suppliers"),
  });


  const createSupplier = useMutation({
    mutationFn: async (payload: SupplierForm) =>
      apiClient.post<Supplier>("/purchasing/suppliers", payload),
    onSuccess: () => {
      toast.success("Supplier added");
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      closeDialog();
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to add supplier");
    },
  });

  const updateSupplier = useMutation({
    mutationFn: async (payload: SupplierForm & { id: string }) =>
      apiClient.patch<Supplier>("/purchasing/suppliers", payload),
    onSuccess: () => {
      toast.success("Supplier updated");
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      closeDialog();
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to update supplier");
    },
  });

  const deleteSupplier = useMutation({
    mutationFn: async (id: string) =>
      apiClient.delete<{ message: string }>(`/purchasing/suppliers?id=${id}`),
    onSuccess: () => {
      toast.success("Supplier deleted successfully");
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to delete supplier");
    },
  });

  const toggleActiveStatus = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) =>
      apiClient.patch<Supplier>("/purchasing/suppliers", { id, is_active }),
    onSuccess: (_, variables) => {
      toast.success(`Supplier ${variables.is_active ? "activated" : "deactivated"} successfully`);
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to update supplier status");
    },
  });

  const deleteContactPerson = useMutation({
    mutationFn: async (contactPersonId: string) =>
      apiClient.delete<{ message: string }>(`/purchasing/suppliers/contact-persons/${contactPersonId}`),
    onSuccess: async () => {
      toast.success("Contact person deleted successfully");
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      // Refresh supplier data if editing to get updated contact persons list
      if (editingSupplier) {
        const result = await refetchSuppliers();
        const updatedSupplier = result.data?.find((s) => s.id === editingSupplier.id);
        if (updatedSupplier) {
          setFormData((prev) => ({
            ...prev,
            contact_persons: updatedSupplier.contact_persons || [],
          }));
        }
      }
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to delete contact person");
    },
  });

  const handleDeleteClick = (supplier: Supplier) => {
    setSupplierToDelete(supplier);
    setDeleteConfirmOpen(true);
  };

  const confirmDelete = () => {
    if (supplierToDelete) {
      deleteSupplier.mutate(supplierToDelete.id);
      setDeleteConfirmOpen(false);
      setSupplierToDelete(null);
    }
  };

  const handleToggleStatus = (supplier: Supplier) => {
    toggleActiveStatus.mutate({ id: supplier.id, is_active: !supplier.is_active });
  };

  const openDialog = (supplier?: Supplier) => {
    if (supplier) {
      setEditingSupplier(supplier);
      setFormData({
        company_name: supplier.company_name || "",
        email: supplier.email || "",
        phone: supplier.phone || "",
        address: supplier.address || "",
        city: supplier.city || "",
        state: supplier.state || "",
        postal_code: supplier.postal_code || "",
        country: supplier.country || "",
        tax_id: supplier.tax_id || "",
        website: supplier.website || "",
        notes: supplier.notes || "",
        contact_persons: supplier.contact_persons || [],
      });
    } else {
      setEditingSupplier(null);
      setFormData(emptyForm);
    }
    setIsDialogOpen(true);
  };

  const closeDialog = () => {
    setIsDialogOpen(false);
    setEditingSupplier(null);
    setFormData(emptyForm);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.company_name.trim()) {
      toast.error("Company name is required");
      return;
    }

    if (editingSupplier) {
      updateSupplier.mutate({ ...formData, id: editingSupplier.id });
    } else {
      createSupplier.mutate(formData);
    }
  };

  const addContactPerson = () => {
    setFormData({
      ...formData,
      contact_persons: [...formData.contact_persons, { ...emptyContactPerson }],
    });
  };

  const removeContactPerson = (index: number) => {
    const contactPerson = formData.contact_persons[index];
    // If contact person has an ID, it exists in database - delete it via API
    if (contactPerson.id) {
      requestConfirm({
        title: "Delete contact person?",
        description: `Delete contact "${contactPerson.name || "this contact"}"? This cannot be undone.`,
        confirmLabel: "Delete",
        variant: "destructive",
        onConfirm: () => deleteContactPerson.mutate(contactPerson.id),
      });
    } else {
      // New contact person (not saved yet), just remove from form
      setFormData({
        ...formData,
        contact_persons: formData.contact_persons.filter((_, i) => i !== index),
      });
    }
  };

  const updateContactPerson = (index: number, field: keyof ContactPerson, value: any) => {
    const updated = [...formData.contact_persons];
    updated[index] = { ...updated[index], [field]: value };
    
    // If setting is_primary to true, unset others
    if (field === 'is_primary' && value === true) {
      updated.forEach((cp, i) => {
        if (i !== index) cp.is_primary = false;
      });
    }
    
    setFormData({ ...formData, contact_persons: updated });
  };

  const filteredSuppliers = useMemo(() => {
    if (!suppliers) return [];
    let filtered = suppliers;

    // Apply status filter
    if (statusFilter === "active") {
      filtered = filtered.filter((s) => s.is_active === true);
    } else if (statusFilter === "inactive") {
      filtered = filtered.filter((s) => s.is_active === false);
    }

    // Apply search filter
    const query = searchTerm.toLowerCase();
    if (query) {
      filtered = filtered.filter(
        (s) =>
          s.company_name.toLowerCase().includes(query) ||
          (s.phone || "").toLowerCase().includes(query) ||
          (s.email || "").toLowerCase().includes(query)
      );
    }

    return filtered;
  }, [suppliers, searchTerm, statusFilter]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pageSuppliers,
    totalCount: supplierListCount,
    showingFrom,
    showingTo,
  } = useListPagination(filteredSuppliers, 10, [searchTerm, statusFilter, suppliers?.length]);

  useEffect(() => {
    if (!isDialogOpen) {
      setFormData(emptyForm);
      setEditingSupplier(null);
    }
  }, [isDialogOpen]);

  return (
    <MainLayout title="Supplier Setup" subtitle="Manage suppliers and contact persons">
      {confirmDialog}
      <div className="grid gap-4 md:grid-cols-3 mb-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Suppliers</CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{suppliers?.length ?? 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Suppliers</CardTitle>
            <Badge variant="default" className="text-xs">
              Active
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">
              {suppliers?.filter((s) => s.is_active)?.length ?? 0}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Contact Persons</CardTitle>
            <User className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {suppliers?.reduce((sum, s) => sum + (s.contact_persons?.length || 0), 0) ?? 0}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search suppliers by company name, phone, or email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={(value: "all" | "active" | "inactive") => setStatusFilter(value)}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={() => openDialog()}>
              <Plus className="mr-2 h-4 w-4" />
              Add Supplier
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Suppliers</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredSuppliers.length > 0 ? (
            <Fragment>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Company Name</TableHead>
                  <TableHead>Contact Info</TableHead>
                  <TableHead>Contact Persons</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageSuppliers.map((supplier) => (
                  <TableRow key={supplier.id}>
                    <TableCell className="font-medium">{supplier.company_name}</TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        {supplier.phone && (
                          <div className="flex items-center gap-1 text-sm">
                            <Phone className="h-3 w-3 text-muted-foreground" />
                            <span>{supplier.phone}</span>
                          </div>
                        )}
                        {supplier.email && (
                          <div className="flex items-center gap-1 text-sm">
                            <Mail className="h-3 w-3 text-muted-foreground" />
                            <span>{supplier.email}</span>
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {supplier.contact_persons && supplier.contact_persons.length > 0 ? (
                        <div className="space-y-1">
                          {supplier.contact_persons.slice(0, 2).map((cp, idx) => (
                            <div key={idx} className="text-sm">
                              {cp.name} {cp.is_primary && <Badge variant="secondary" className="text-xs ml-1">Primary</Badge>}
                            </div>
                          ))}
                          {supplier.contact_persons.length > 2 && (
                            <div className="text-xs text-muted-foreground">
                              +{supplier.contact_persons.length - 2} more
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-sm">No contacts</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">
                        {supplier.city && supplier.state
                          ? `${supplier.city}, ${supplier.state}`
                          : supplier.address || "-"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleToggleStatus(supplier)}
                        disabled={toggleActiveStatus.isPending}
                        className="h-auto p-0"
                      >
                        <Badge 
                          variant={supplier.is_active ? "default" : "secondary"}
                          className="cursor-pointer hover:opacity-80"
                        >
                          {supplier.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </Button>
                    </TableCell>
                    <TableCell>
                      {format(new Date(supplier.created_at), "MMM d, yyyy")}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openDialog(supplier)}
                          disabled={deleteSupplier.isPending || toggleActiveStatus.isPending}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDeleteClick(supplier)}
                          disabled={deleteSupplier.isPending || toggleActiveStatus.isPending}
                          className="text-destructive hover:text-destructive hover:bg-destructive/10"
                        >
                          {deleteSupplier.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {supplierListCount > 0 && (
              <TablePaginationBar
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                showingFrom={showingFrom}
                showingTo={showingTo}
                totalCount={supplierListCount}
              />
            )}
            </Fragment>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              {searchTerm
                ? "No suppliers match your search."
                : "No suppliers found. Add your first supplier to get started."}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={closeDialog} className="max-w-4xl">
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
            <DialogTitle className="text-xl font-semibold">
              {editingSupplier ? "Edit Supplier" : "Add Supplier"}
            </DialogTitle>
            <DialogDescription className="text-base">
              {editingSupplier
                ? "Update supplier details and contact persons below."
                : "Enter supplier company information and add contact persons."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="px-6 py-6 overflow-y-auto flex-1 min-h-0">
            <div className="space-y-6">
              {/* Company Information */}
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">Company Information</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="company_name">Company Name *</Label>
                    <Input
                      id="company_name"
                      placeholder="Company name"
                      value={formData.company_name}
                      onChange={(e) => setFormData({ ...formData, company_name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="tax_id">Tax ID</Label>
                    <Input
                      id="tax_id"
                      placeholder="Tax ID"
                      value={formData.tax_id}
                      onChange={(e) => setFormData({ ...formData, tax_id: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone</Label>
                    <Input
                      id="phone"
                      placeholder="Company phone"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      placeholder="Company email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="website">Website</Label>
                    <Input
                      id="website"
                      placeholder="Website URL"
                      value={formData.website}
                      onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="address">Address</Label>
                  <Input
                    id="address"
                    placeholder="Street address"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="city">City</Label>
                    <Input
                      id="city"
                      placeholder="City"
                      value={formData.city}
                      onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="state">State</Label>
                    <Input
                      id="state"
                      placeholder="State"
                      value={formData.state}
                      onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="postal_code">Postal Code</Label>
                    <Input
                      id="postal_code"
                      placeholder="Postal code"
                      value={formData.postal_code}
                      onChange={(e) => setFormData({ ...formData, postal_code: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="country">Country</Label>
                    <Input
                      id="country"
                      placeholder="Country"
                      value={formData.country}
                      onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="notes">Notes</Label>
                  <Textarea
                    id="notes"
                    placeholder="Additional notes"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    rows={2}
                  />
                </div>
              </div>

              {/* Contact Persons */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Contact Persons</h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addContactPerson}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Add Contact Person
                  </Button>
                </div>

                {formData.contact_persons.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground border border-dashed rounded-lg">
                    No contact persons added. Click "Add Contact Person" to add one.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {formData.contact_persons.map((contact, index) => (
                      <Card key={contact.id || `new-${index}`} className="p-4">
                        <div className="flex items-start justify-between mb-4">
                          <div className="flex items-center gap-2">
                            <h4 className="font-medium">Contact Person {index + 1}</h4>
                            {contact.id && (
                              <Badge variant="outline" className="text-xs">
                                Saved
                              </Badge>
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => removeContactPerson(index)}
                            disabled={deleteContactPerson.isPending}
                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                          >
                            {deleteContactPerson.isPending && contact.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label>Name *</Label>
                            <Input
                              placeholder="Contact name"
                              value={contact.name}
                              onChange={(e) =>
                                updateContactPerson(index, "name", e.target.value)
                              }
                              required
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Designation</Label>
                            <Input
                              placeholder="Job title"
                              value={contact.designation}
                              onChange={(e) =>
                                updateContactPerson(index, "designation", e.target.value)
                              }
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Phone</Label>
                            <Input
                              placeholder="Phone number"
                              value={contact.phone}
                              onChange={(e) =>
                                updateContactPerson(index, "phone", e.target.value)
                              }
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Email</Label>
                            <Input
                              type="email"
                              placeholder="Email address"
                              value={contact.email}
                              onChange={(e) =>
                                updateContactPerson(index, "email", e.target.value)
                              }
                            />
                          </div>
                          <div className="space-y-2 col-span-2">
                            <Label>Notes</Label>
                            <Input
                              placeholder="Additional notes"
                              value={contact.notes}
                              onChange={(e) =>
                                updateContactPerson(index, "notes", e.target.value)
                              }
                            />
                          </div>
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id={`primary-${index}`}
                              checked={contact.is_primary}
                              onCheckedChange={(checked) =>
                                updateContactPerson(index, "is_primary", checked)
                              }
                            />
                            <Label htmlFor={`primary-${index}`} className="cursor-pointer">
                              Primary contact
                            </Label>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0 flex gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={closeDialog}
                disabled={createSupplier.isPending || updateSupplier.isPending}
                className="h-11 text-base"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createSupplier.isPending || updateSupplier.isPending}
                className="h-11 text-base"
              >
                {(createSupplier.isPending || updateSupplier.isPending) ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {editingSupplier ? "Saving..." : "Adding..."}
                  </>
                ) : (
                  editingSupplier ? "Update Supplier" : "Add Supplier"
                )}
              </Button>
            </DialogFooter>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
            <DialogTitle className="text-xl font-semibold">Delete Supplier</DialogTitle>
            <DialogDescription className="text-base">
              Are you sure you want to delete "{supplierToDelete?.company_name}"? 
              This action cannot be undone. All contact persons associated with this supplier will also be deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0 flex gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDeleteConfirmOpen(false);
                setSupplierToDelete(null);
              }}
              disabled={deleteSupplier.isPending}
              className="h-11 text-base"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmDelete}
              disabled={deleteSupplier.isPending}
              className="h-11 text-base"
            >
              {deleteSupplier.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete Supplier"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
