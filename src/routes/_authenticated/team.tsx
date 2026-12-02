
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { DataTable, EmptyRow, Td, Th } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  activateRestoredMembers,
  addMember,
  deleteMember,
  resendInvite,
  setMemberAccess,
  updateMember,
} from "@/lib/app.functions";

import {
  useAllocations,
  useCompanies,
  useProfiles,
  type Profile,
} from "@/lib/queries";

import { useSession } from "@/lib/session";
import { formatDateTime } from "@/lib/tz";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/team")({
  head: () => ({
    meta: [
      { title: "Team — AuditNexa" },
      {
        name: "description",
        content: "Invite internal audit team members and manage access.",
      },
    ],
  }),
  component: TeamPage,
});

function useRoles() {
  return useQuery({
    queryKey: ["user_roles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_roles")
        .select("profile_id, role");

      if (error) throw new Error(error.message);

      return (data ?? []) as {
        profile_id: string;
        role: "admin" | "member";
      }[];
    },
  });
}

function TeamPage() {
  const { profile } = useSession();

  const companies = useCompanies();
  const profiles = useProfiles();
  const allocations = useAllocations();
  const roles = useRoles();

  const queryClient = useQueryClient();

  const add = useServerFn(addMember);
  const update = useServerFn(updateMember);
  const resend = useServerFn(resendInvite);
  const access = useServerFn(setMemberAccess);
  const remove = useServerFn(deleteMember);
  const activate = useServerFn(activateRestoredMembers);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    jobTitle: "",
    role: "member" as "admin" | "member",
    companyIds: [] as string[],
  });

  const roleOf = useMemo(() => {
    const map = new Map<string, "admin" | "member">();

    for (const r of roles.data ?? []) {
      map.set(r.profile_id, r.role);
    }

    return map;
  }, [roles.data]);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["profiles"] });
    void queryClient.invalidateQueries({ queryKey: ["allocations"] });
    void queryClient.invalidateQueries({ queryKey: ["user_roles"] });
  }

  const addMutation = useMutation({
    mutationFn: (sendInvitation: boolean) =>
      add({ data: { ...form, sendInvitation } }),

    onSuccess: (result) => {
      if (result.deferred) {
        toast.success("Member registered. Invitation can be sent later.");
      } else if (result.sent) {
        toast.success("Member added and invitation sent.");
      } else {
        toast.warning(`Member added, but invitation failed: ${result.reason}`);
      }

      setOpen(false);
      refresh();
    },

    onError: (e: Error) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: (profileId: string) =>
      update({
        data: {
          profileId,
          fullName: form.fullName,
          jobTitle: form.jobTitle,
          role: form.role,
          companyIds: form.companyIds,
        },
      }),

    onSuccess: () => {
      toast.success("Member updated.");
      setEditing(null);
      refresh();
    },

    onError: (e: Error) => toast.error(e.message),
  });

  const resendMutation = useMutation({
    mutationFn: (profileId: string) => resend({ data: { profileId } }),

    onSuccess: (result) => {
      if (result.sent) {
        toast.success("Sign-in email sent.");
      } else {
        toast.error(`Email delivery failed: ${result.reason}`);
      }

      refresh();
    },

    onError: (e: Error) => toast.error(e.message),
  });

  const accessMutation = useMutation({
    mutationFn: (values: { profileId: string; revoked: boolean }) =>
      access({ data: values }),

    onSuccess: () => {
      toast.success("Member access updated.");
      refresh();
    },

    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (member: Profile) =>
      remove({ data: { profileId: member.id } }),

    onSuccess: () => {
      toast.success("Member deleted. Historical audit records retained.");
      setDeleteTarget(null);
      refresh();
    },

    onError: (e: Error) => toast.error(e.message),
  });

  const activateMutation = useMutation({
    mutationFn: () => activate(),

    onSuccess: (result) => {
      refresh();

      if (result.failed.length > 0) {
        toast.warning(
          `Activated ${result.activated}; emails sent: ${result.invited}; failures: ${result.failed.length}.`
        );

        console.error("Team activation failures:", result.failed);
      } else {
        toast.success(
          `Completed: ${result.activated} accounts activated and ${result.invited} emails sent.`
        );
      }
    },

    onError: (e: Error) => toast.error(e.message),
  });

  if (!profile.isAdmin) {
    return (
      <AppShell title="Team">
        <div className="data-panel p-8 text-sm text-muted-foreground">
          Only administrators manage team members.
        </div>
      </AppShell>
    );
  }

  const companyList = companies.data ?? [];

  function startAdd() {
    setEditing(null);

    setForm({
      fullName: "",
      email: "",
      jobTitle: "",
      role: "member",
      companyIds: [],
    });

    setOpen(true);
  }

  function startEdit(p: Profile) {
    setForm({
      fullName: p.full_name,
      email: p.email,
      jobTitle: p.job_title ?? "",
      role: roleOf.get(p.id) ?? "member",
      companyIds: (allocations.data ?? [])
        .filter((a) => a.profile_id === p.id)
        .map((a) => a.company_id),
    });

    setEditing(p);
  }

  const dialogOpen = open || editing !== null;

  return (
    <AppShell
      title="Team"
      subtitle="Invitation-only access. Members sign in with a one-time email code."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={activateMutation.isPending}
            onClick={() => {
              if (
                window.confirm(
                  "Activate all restored team member accounts and send password setup emails?"
                )
              ) {
                activateMutation.mutate();
              }
            }}
          >
            {activateMutation.isPending
              ? "Activating…"
              : "Activate restored members"}
          </Button>

          <Button size="sm" onClick={startAdd}>
            Add team member
          </Button>
        </div>
      }
    >
      <DataTable>
        <thead className="border-b border-border bg-secondary/40">
          <tr>
            <Th>Name</Th>
            <Th>Email</Th>
            <Th>Designation</Th>
            <Th>Role</Th>
            <Th>Companies</Th>
            <Th>Invitation</Th>
            <Th>Actions</Th>
          </tr>
        </thead>

        <tbody className="divide-y divide-border">
          {profiles.isPending ? (
            <EmptyRow colSpan={7}>Loading…</EmptyRow>
          ) : (
            (profiles.data ?? []).map((p) => {
              const allocated = (allocations.data ?? [])
                .filter((a) => a.profile_id === p.id)
                .map(
                  (a) =>
                    companyList.find((c) => c.id === a.company_id)?.code
                )
                .filter(Boolean);

              const role = roleOf.get(p.id) ?? "member";

              return (
                <tr
                  key={p.id}
                  className={
                    p.revoked_at
                      ? "bg-destructive/5"
                      : "hover:bg-secondary/30"
                  }
                >
                  <Td className="font-medium">{p.full_name}</Td>
                  <Td className="text-muted-foreground">{p.email}</Td>
                  <Td>{p.job_title ?? "—"}</Td>

                  <Td>
                    <span
                      className={
                        role === "admin"
                          ? "rounded-full bg-primary/12 px-2.5 py-0.5 text-xs font-medium text-primary"
                          : "rounded-full bg-secondary px-2.5 py-0.5 text-xs"
                      }
                    >
                      {role === "admin" ? "Administrator" : "Team member"}
                    </span>
                  </Td>

                  <Td className="font-mono text-xs">
                    {allocated.join(", ") || "—"}
                  </Td>

                  <Td className="text-xs">
                    {p.revoked_at ? (
                      <span className="text-destructive">
                        Revoked {formatDateTime(p.revoked_at)}
                      </span>
                    ) : p.invite_accepted_at ? (
                      <span className="text-success">
                        Accepted {formatDateTime(p.invite_accepted_at)}
                      </span>
                    ) : p.invited_at ? (
                      <span className="text-warning">
                        Invited {formatDateTime(p.invited_at)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        Not invited
                      </span>
                    )}
                  </Td>

                  <Td>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => startEdit(p)}
                      >
                        Edit
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={
                          resendMutation.isPending || p.revoked_at !== null
                        }
                        onClick={() => resendMutation.mutate(p.id)}
                      >
                        {p.invited_at ? "Resend invite" : "Send invitation"}
                      </Button>

                      {p.id !== profile.id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className={
                            p.revoked_at
                              ? "text-success"
                              : "text-destructive"
                          }
                          disabled={accessMutation.isPending}
                          onClick={() =>
                            accessMutation.mutate({
                              profileId: p.id,
                              revoked: !p.revoked_at,
                            })
                          }
                        >
                          {p.revoked_at ? "Restore" : "Revoke"}
                        </Button>
                      )}

                      {p.id !== profile.id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          disabled={deleteMutation.isPending}
                          onClick={() => setDeleteTarget(p)}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </Td>
                </tr>
              );
            })
          )}
        </tbody>
      </DataTable>

      <Dialog
        open={dialogOpen}
        onOpenChange={(v) => {
          if (!v) {
            setOpen(false);
            setEditing(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit ${editing.full_name}` : "Add team member"}
            </DialogTitle>

            <DialogDescription>
              {editing
                ? "Email addresses cannot be changed; revoke and re-invite instead."
                : "Register a member without sending an email, or register and send an invitation now."}
            </DialogDescription>
          </DialogHeader>

          <form
            data-member-form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();

              if (addMutation.isPending || updateMutation.isPending) return;

              if (editing) {
                updateMutation.mutate(editing.id);
              } else {
                addMutation.mutate(false);
              }
            }}
          >
            <div className="space-y-1.5">
              <Label className="field-label">Full name</Label>
              <Input
                required
                value={form.fullName}
                onChange={(e) =>
                  setForm({ ...form, fullName: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label className="field-label">Email address</Label>
              <Input
                type="email"
                required
                disabled={editing !== null}
                value={form.email}
                onChange={(e) =>
                  setForm({ ...form, email: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label className="field-label">Designation</Label>
              <Input
                required
                placeholder="Assistant Manager Internal Audit"
                value={form.jobTitle}
                onChange={(e) =>
                  setForm({ ...form, jobTitle: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label className="field-label">Role</Label>
              <Select
                value={form.role}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    role: v as "admin" | "member",
                  })
                }
                disabled={editing?.id === profile.id}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>

                <SelectContent>
                  <SelectItem value="member">Team member</SelectItem>
                  <SelectItem value="admin">Administrator</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="field-label">Company allocations</Label>

              <div className="space-y-2 rounded-md border border-border p-3">
                {companyList.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Add a company first.
                  </p>
                ) : (
                  companyList.map((c) => (
                    <label
                      key={c.id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <Checkbox
                        checked={form.companyIds.includes(c.id)}
                        onCheckedChange={(checked) =>
                          setForm({
                            ...form,
                            companyIds: checked
                              ? [...form.companyIds, c.id]
                              : form.companyIds.filter(
                                  (id) => id !== c.id
                                ),
                          })
                        }
                      />

                      {c.name}
                      <span className="font-mono text-xs text-muted-foreground">
                        {c.code}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <DialogFooter>
              {!editing && (
                <Button
                  type="submit"
                  variant="outline"
                  disabled={addMutation.isPending}
                >
                  {addMutation.isPending ? "Saving…" : "Add member only"}
                </Button>
              )}

              <Button
                type={editing ? "submit" : "button"}
                disabled={
                  addMutation.isPending || updateMutation.isPending
                }
                onClick={
                  editing
                    ? undefined
                    : () => {
                        const formElement =
                          document.querySelector<HTMLFormElement>(
                            "[data-member-form]"
                          );

                        if (formElement?.reportValidity()) {
                          addMutation.mutate(true);
                        }
                      }
                }
              >
                {addMutation.isPending || updateMutation.isPending
                  ? "Saving…"
                  : editing
                    ? "Save changes"
                    : "Add & send invitation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(value) => !value && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete team member permanently?
            </AlertDialogTitle>

            <AlertDialogDescription>
              This will permanently remove{" "}
              {deleteTarget?.full_name ?? "this member"} and their sign-in
              account. Their company allocations and role will be removed.
              Existing audits, findings, documents and historical records
              will be retained. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Cancel
            </AlertDialogCancel>

            <AlertDialogAction
              disabled={deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();

                if (deleteTarget && !deleteMutation.isPending) {
                  deleteMutation.mutate(deleteTarget);
                }
              }}
            >
              {deleteMutation.isPending
                ? "Deleting…"
                : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
