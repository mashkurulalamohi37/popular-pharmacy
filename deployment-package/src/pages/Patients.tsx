import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Search,
  Plus,
  User,
  Phone,
  Mail,
  AlertTriangle,
  Loader2,
  Pencil,
  Trash2,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";

interface PatientRow {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  gender?: string | null;
  allergies?: string[] | null;
  loyalty_points?: number | null;
  created_at?: string;
}

function emptyForm() {
  return { name: "", phone: "", email: "" };
}

export default function Patients() {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editPatient, setEditPatient] = useState<PatientRow | null>(null);
  const [deletePatient, setDeletePatient] = useState<PatientRow | null>(null);
  const [form, setForm] = useState(emptyForm());

  const { data: patients = [], isLoading, isError } = useQuery({
    queryKey: ["patients", searchQuery],
    queryFn: () =>
      apiClient.getPatients(
        searchQuery.trim() ? { search: searchQuery.trim() } : undefined
      ) as Promise<PatientRow[]>,
  });

  const resetForm = () => setForm(emptyForm());

  const openCreate = () => {
    setEditPatient(null);
    resetForm();
    setDialogOpen(true);
  };

  const openEdit = (p: PatientRow) => {
    setEditPatient(p);
    setForm({
      name: p.name,
      phone: p.phone || "",
      email: p.email || "",
    });
    setDialogOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Name is required");
      const body = {
        name: form.name.trim(),
        phone: form.phone.trim() || undefined,
        email: form.email.trim() || undefined,
      };
      if (editPatient) {
        return apiClient.updatePatient(editPatient.id, body);
      }
      return apiClient.createPatient(body);
    },
    onSuccess: () => {
      toast.success(editPatient ? "Patient updated" : "Patient created");
      setDialogOpen(false);
      setEditPatient(null);
      resetForm();
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.deletePatient(id),
    onSuccess: () => {
      toast.success("Patient deleted");
      setDeletePatient(null);
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <MainLayout title="Patient Management" subtitle="Manage patient profiles and medical history">
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name, phone, or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 input-search"
          />
        </div>
        <Button className="btn-gradient-primary gap-2" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Add Patient
        </Button>
      </div>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            setEditPatient(null);
            resetForm();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editPatient ? "Edit patient" : "New patient"}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="patientName">Name</Label>
              <Input
                id="patientName"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="patientPhone">Phone</Label>
              <Input
                id="patientPhone"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="patientEmail">Email</Label>
              <Input
                id="patientEmail"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <Button type="submit" disabled={saveMutation.isPending} className="w-full">
              {saveMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              {editPatient ? "Update patient" : "Save patient"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deletePatient} onOpenChange={() => setDeletePatient(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete patient?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes {deletePatient?.name} from your organization. Linked prescriptions
              will keep history but lose the patient link.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deletePatient && deleteMutation.mutate(deletePatient.id)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {isLoading ? (
        <div className="flex justify-center py-16 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      ) : isError ? (
        <div className="text-center py-12 text-destructive">
          Could not load patients. Check your login and permissions.
        </div>
      ) : patients.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">No patients found</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {patients.map((patient) => {
            const allergies = patient.allergies ?? [];
            return (
              <div key={patient.id} className="card-elevated p-5 hover:shadow-elevated transition-shadow">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold text-lg">
                      {patient.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")
                        .slice(0, 2)}
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground">{patient.name}</h3>
                      <p className="text-xs text-muted-foreground font-mono">
                        {patient.id.slice(0, 8)}…
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground"
                      onClick={() => openEdit(patient)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive"
                      onClick={() => setDeletePatient(patient)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-2 text-sm mb-4">
                  {patient.phone ? (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Phone className="h-4 w-4" />
                      <span>{patient.phone}</span>
                    </div>
                  ) : null}
                  {patient.email ? (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Mail className="h-4 w-4" />
                      <span className="truncate">{patient.email}</span>
                    </div>
                  ) : null}
                  {patient.gender ? (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <User className="h-4 w-4" />
                      <span>{patient.gender}</span>
                    </div>
                  ) : null}
                </div>

                {allergies.length > 0 && (
                  <div className="flex items-center gap-2 mb-4 p-2 rounded-lg bg-destructive/10 border border-destructive/20">
                    <AlertTriangle className="h-4 w-4 text-destructive flex-shrink-0" />
                    <p className="text-xs text-destructive font-medium">
                      Allergies: {allergies.join(", ")}
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-between pt-4 border-t border-border text-xs text-muted-foreground">
                  <span>
                    {patient.loyalty_points != null ? `${patient.loyalty_points} loyalty pts` : "—"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </MainLayout>
  );
}
