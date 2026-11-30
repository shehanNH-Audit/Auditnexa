import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { DataTable, EmptyRow, Td, Th } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteCompany, saveCompany } from "@/lib/app.functions";
import { useAllocations, useAudits, useCompanies, type Company } from "@/lib/queries";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/_authenticated/companies")({
  head: () => ({
    meta: [
      { title: "Companies — AuditNexa" },
      {
        name: "description",
        content: "Manage the group companies covered by internal audit and their audit coverage.",
      },
      { property: "og:title", content: "Companies — AuditNexa" },
      {
        property: "og:description",
        content: "Manage the group companies covered by internal audit.",
      },
    ],
  }),
  component: CompaniesPage,
});

function CompaniesPage() {
  const { profile } = useSession();
  const navigate = useNavigate();
  const companies = useCompanies();
  const audits = useAudits();
  const allocations = useAllocations();
  const queryClient = useQueryClient();

  const save = useServerFn(saveCompany);
  const remove = useServerFn(deleteCompany);

  const [editing, setEditing] = useState<Company | null>(null);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<Company | null>(null);

  const saveMutation = useMutation({
    mutationFn: (values: { id?: string; name: string; code: string; description: string }) =>
      save({ data: { id: values.id ?? null, ...values } }),
    onSuccess: () => {
      toast.success("Company saved.");
      setOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ["companies"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Company deleted.");
      setConfirming(null);
      void queryClient.invalidateQueries({ queryKey: ["companies"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!profile.isAdmin) {
    return (
      <AppShell title="Companies">
        <div className="data-panel p-8 text-sm text-muted-foreground">
          Only administrators manage companies.{" "}
          <button className="text-primary underline" onClick={() => navigate({ to: "/dashboard" })}>
            Back to portfolio
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Companies"
      subtitle="Group entities covered by internal audit."
      actions={
        <Button
          size="sm"
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          Add company
        </Button>
      }
    >
      <DataTable>
        <thead className="border-b border-border bg-secondary/40">
          <tr>
            <Th>Code</Th>
            <Th>Name</Th>
            <Th>Description</Th>
            <Th>Audits</Th>
            <Th>Members</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {companies.isPending ? (
            <EmptyRow colSpan={6}>Loading…</EmptyRow>
          ) : (companies.data ?? []).length === 0 ? (
            <EmptyRow colSpan={6}>No companies yet.</EmptyRow>
          ) : (
            (companies.data ?? []).map((c) => {
              const auditCount = (audits.data ?? []).filter((a) => a.company_id === c.id).length;
              const memberCount = (allocations.data ?? []).filter((a) => a.company_id === c.id).length;
              return (
                <tr key={c.id} className="hover:bg-secondary/30">
                  <Td className="font-mono text-xs text-primary">{c.code}</Td>
                  <Td className="font-medium">{c.name}</Td>
                  <Td className="max-w-xs text-muted-foreground">{c.description ?? "—"}</Td>
                  <Td>{auditCount}</Td>
                  <Td>{memberCount}</Td>
                  <Td>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditing(c);
                          setOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive"
                        onClick={() => setConfirming(c)}
                      >
                        Delete
                      </Button>
                    </div>
                  </Td>
                </tr>
              );
            })
          )}
        </tbody>
      </DataTable>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit company" : "Add company"}</DialogTitle>
            <DialogDescription>
              The code is used as the prefix for audit references.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (saveMutation.isPending) return;
              const form = new FormData(e.currentTarget);
              saveMutation.mutate({
                ...(editing ? { id: editing.id } : {}),
                name: String(form.get("name") ?? ""),
                code: String(form.get("code") ?? ""),
                description: String(form.get("description") ?? ""),
              });
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label className="field-label" htmlFor="name">
                Company name
              </Label>
              <Input id="name" name="name" required defaultValue={editing?.name ?? ""} />
            </div>
            <div className="space-y-1.5">
              <Label className="field-label" htmlFor="code">
                Short code
              </Label>
              <Input
                id="code"
                name="code"
                required
                maxLength={12}
                defaultValue={editing?.code ?? ""}
                className="uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="field-label" htmlFor="description">
                Description
              </Label>
              <Textarea id="description" name="description" defaultValue={editing?.description ?? ""} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Saving…" : "Save company"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={confirming !== null} onOpenChange={(v) => !v && setConfirming(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {confirming?.name}?</DialogTitle>
            <DialogDescription>
              This cannot be undone. Companies with audits or allocated members cannot be deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => confirming && deleteMutation.mutate(confirming.id)}
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete company"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

