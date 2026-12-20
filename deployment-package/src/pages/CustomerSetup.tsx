import { Fragment, useEffect, useMemo, useState } from "react";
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
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useActionConfirm } from "@/hooks/useActionConfirm";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { Loader2, Plus, Search, User, Phone, Edit } from "lucide-react";

type Customer = {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  created_at: string;
  updated_at: string;
};

type CustomerForm = {
  name: string;
  phone: string;
  email: string;
  address: string;
};

const emptyForm: CustomerForm = {
  name: "",
  phone: "",
  email: "",
  address: "",
};

export default function CustomerSetup() {
  const queryClient = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [searchTerm, setSearchTerm] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [formData, setFormData] = useState<CustomerForm>(emptyForm);

  const { data: customers, isLoading } = useQuery<Customer[]>({
    queryKey: ["customers"],
    queryFn: () => apiClient.get<Customer[]>("/customers?limit=200"),
  });

  const createCustomer = useMutation({
    mutationFn: async (payload: CustomerForm) =>
      apiClient.post<Customer>("/customers", payload),
    onSuccess: () => {
      toast.success("Customer added");
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      closeDialog();
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to add customer");
    },
  });

  const updateCustomer = useMutation({
    mutationFn: async (payload: CustomerForm & { id: string }) =>
      apiClient.patch<Customer>("/customers", payload),
    onSuccess: () => {
      toast.success("Customer updated");
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      closeDialog();
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to update customer");
    },
  });

  const openDialog = (customer?: Customer) => {
    if (customer) {
      setEditingCustomer(customer);
      setFormData({
        name: customer.name,
        phone: customer.phone,
        email: customer.email || "",
        address: customer.address || "",
      });
    } else {
      setEditingCustomer(null);
      setFormData(emptyForm);
    }
    setIsDialogOpen(true);
  };

  const closeDialog = () => {
    setIsDialogOpen(false);
    setEditingCustomer(null);
    setFormData(emptyForm);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Customer name is required");
      return;
    }
    if (!formData.phone.trim()) {
      toast.error("Mobile number is required");
      return;
    }

    const label = formData.name.trim();
    requestConfirm({
      title: editingCustomer ? "Update customer?" : "Add customer?",
      description: editingCustomer
        ? `Save changes to customer "${label}"?`
        : `Create customer "${label}"?`,
      confirmLabel: editingCustomer ? "Update" : "Add",
      variant: "success",
      onConfirm: () => {
        if (editingCustomer) {
          updateCustomer.mutate({ ...formData, id: editingCustomer.id });
        } else {
          createCustomer.mutate(formData);
        }
      },
    });
  };

  const filteredCustomers = useMemo(() => {
    if (!customers) return [];
    const query = searchTerm.toLowerCase();
    if (!query) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        c.phone.toLowerCase().includes(query) ||
        (c.email || "").toLowerCase().includes(query)
    );
  }, [customers, searchTerm]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pageCustomers,
    totalCount: customerListCount,
    showingFrom,
    showingTo,
  } = useListPagination(filteredCustomers, 10, [searchTerm, customers?.length]);

  useEffect(() => {
    if (!isDialogOpen) {
      setFormData(emptyForm);
      setEditingCustomer(null);
    }
  }, [isDialogOpen]);

  return (
    <MainLayout title="Customer Setup" subtitle="Manage customers for POS">
      {confirmDialog}
      <div className="grid gap-4 md:grid-cols-3 mb-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Customers</CardTitle>
            <User className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{customers?.length ?? 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">With Phone</CardTitle>
            <Phone className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">
              {customers?.filter((c) => c.phone)?.length ?? 0}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Recently Added</CardTitle>
            <Badge variant="secondary" className="text-xs">
              30d
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {customers
                ? customers.filter((c) => {
                    const created = new Date(c.created_at).getTime();
                    const thirtyDaysAgo = Date.now() - 1000 * 60 * 60 * 24 * 30;
                    return created >= thirtyDaysAgo;
                  }).length
                : 0}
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
                placeholder="Search customers by name, phone, or email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Button onClick={() => openDialog()}>
              <Plus className="mr-2 h-4 w-4" />
              Add Customer
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Customers</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredCustomers.length > 0 ? (
            <Fragment>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageCustomers.map((customer) => (
                  <TableRow key={customer.id}>
                    <TableCell className="font-medium">{customer.name}</TableCell>
                    <TableCell>{customer.phone}</TableCell>
                    <TableCell>{customer.email || "-"}</TableCell>
                    <TableCell className="max-w-[240px]">
                      <span className="line-clamp-2">
                        {customer.address || "-"}
                      </span>
                    </TableCell>
                    <TableCell>
                      {format(new Date(customer.created_at), "MMM d, yyyy")}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openDialog(customer)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {customerListCount > 0 && (
              <TablePaginationBar
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                showingFrom={showingFrom}
                showingTo={showingTo}
                totalCount={customerListCount}
              />
            )}
            </Fragment>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              {searchTerm
                ? "No customers match your search."
                : "No customers found. Add your first customer to get started."}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={closeDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">
              {editingCustomer ? "Edit Customer" : "Add Customer"}
            </DialogTitle>
            <DialogDescription className="text-base">
              {editingCustomer
                ? "Update customer details below."
                : "Enter customer information to add a new record."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit}>
            <div className="space-y-4 py-4 px-6">
              <div className="space-y-2">
                <Label htmlFor="name">Full Name</Label>
                <Input
                  id="name"
                  placeholder="Customer name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Mobile Number</Label>
                <Input
                  id="phone"
                  placeholder="Phone"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  placeholder="Email (optional)"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="address">Address</Label>
                <Textarea
                  id="address"
                  placeholder="Address (optional)"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  rows={3}
                />
              </div>
            </div>
            <DialogFooter className="px-6 pb-6 gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={closeDialog}
                disabled={createCustomer.isPending || updateCustomer.isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createCustomer.isPending || updateCustomer.isPending}
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                {(createCustomer.isPending || updateCustomer.isPending) ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {editingCustomer ? "Saving..." : "Adding..."}
                  </>
                ) : (
                  editingCustomer ? "Update Customer" : "Add Customer"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
