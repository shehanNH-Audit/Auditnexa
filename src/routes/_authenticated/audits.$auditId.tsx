import { AuditProgramV51 } from "@/components/AuditProgramV51";
import { saveTaskStatus } from "@/lib/enhancements.functions";
import { AuditEnhancements } from "@/components/AuditEnhancements";
import { AuditMilestones } from "@/components/AuditMilestones";
import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import {
  DataTable,
  DueCell,
  EmptyRow,
  StageBadge,
  StageTrack,
  TaskStatusBadge,
  Td,
  Th,
} from "@/components/bits";
import { AuditForm, type AuditFormValues } from "@/components/AuditForm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  changeStage,
  createDocumentUpload,
  deleteAudit,
  deleteTask,
  getDocumentLink,
  registerDocument,
  reviewDocument,
  saveAudit,
  saveTask,
} from "@/lib/app.functions";
import {
  useAllocations,
  useAuditSupports,
  useAudit,
  useAuditDocuments,
  useAuditEvents,
  useAuditFeedback,
  useAuditTasks,
  useCompanies,
  useProfiles,
  type DocumentRow,
  type Task,
} from "@/lib/queries";
import { useSession } from "@/lib/session";
import { supabase } from "@/integrations/supabase/client";
import {
  DOC_KIND_LABELS,
  STAGES,
  TASK_STATUSES,
  nextStage,
  type DocKind,
  type Stage,
  type TaskStatus,
} from "@/lib/domain";
import { formatDate, formatDateTime } from "@/lib/tz";

export const Route = createFileRoute("/_authenticated/audits/$auditId")({
  head: () => ({
    meta: [
      { title: "Audit engagement — AuditNexa" },
      {
        name: "description",
        content:
          "Audit engagement workspace: stage history, audit program versions, assigned tasks, working papers and reports.",
      },
      { property: "og:title", content: "Audit engagement — AuditNexa" },
      {
        property: "og:description",
        content: "Stage history, program versions, tasks, working papers and reports.",
      },
    ],
  }),
  component: AuditDetail,
});

function AuditDetail() {
  const { auditId } = Route.useParams();
  const { profile } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const audit = useAudit(auditId);
  const companies = useCompanies();
  const profiles = useProfiles();
  const allocations = useAllocations();
  const supports = useAuditSupports();
  const tasks = useAuditTasks(auditId);
  const documents = useAuditDocuments(auditId);
  const feedback = useAuditFeedback(auditId);
  const events = useAuditEvents(auditId);

  const fnChangeStage = useServerFn(changeStage);
  const fnSaveAudit = useServerFn(saveAudit);
  const fnDeleteAudit = useServerFn(deleteAudit);
  const fnSaveTask = useServerFn(saveTask);
  const fnSaveTaskStatus = useServerFn(saveTaskStatus);
  const fnDeleteTask = useServerFn(deleteTask);
  const fnUpload = useServerFn(createDocumentUpload);
  const fnRegister = useServerFn(registerDocument);
  const fnReview = useServerFn(reviewDocument);
  const fnLink = useServerFn(getDocumentLink);

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [taskDialog, setTaskDialog] = useState<{ open: boolean; task: Task | null }>({
    open: false,
    task: null,
  });
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [stageNote, setStageNote] = useState("");
  const [comment, setComment] = useState("");

  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of profiles.data ?? []) map.set(p.id, p.full_name);
    return map;
  }, [profiles.data]);

  function refreshAll() {
    void queryClient.invalidateQueries({ queryKey: ["audit", auditId] });
    void queryClient.invalidateQueries({ queryKey: ["audits"] });
    void queryClient.invalidateQueries({ queryKey: ["audit-supports"] });
    void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["tasks", auditId] });
    void queryClient.invalidateQueries({ queryKey: ["documents", auditId] });
    void queryClient.invalidateQueries({ queryKey: ["feedback", auditId] });
    void queryClient.invalidateQueries({ queryKey: ["events", auditId] });
  }

  const stageMutation = useMutation({
    mutationFn: (toStage: Stage) => fnChangeStage({ data: { auditId, toStage, note: stageNote } }),
    onSuccess: () => {
      toast.success("Stage updated.");
      setStageNote("");
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const editMutation = useMutation({
    mutationFn: (values: AuditFormValues) => fnSaveAudit({ data: values }),
    onSuccess: () => {
      toast.success("Audit saved.");
      setEditOpen(false);
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => fnDeleteAudit({ data: { id: auditId } }),
    onSuccess: () => {
      toast.success("Audit deleted.");
      navigate({ to: "/audits" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const taskMutation = useMutation({
    mutationFn: (values: {
      id: string | null;
      title: string;
      description: string;
      assigneeProfileId: string | null;
      dueDate: string | null;
      status?: TaskStatus;
    }) => fnSaveTask({ data: { auditId, ...values } }),
    onSuccess: () => {
      toast.success("Task saved.");
      setTaskDialog({ open: false, task: null });
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const taskDeleteMutation = useMutation({
    mutationFn: (id: string) => fnDeleteTask({ data: { id } }),
    onSuccess: () => {
      toast.success("Task deleted.");
      setTaskToDelete(null);
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const statusMutation = useMutation({
    mutationFn: (values: { task: Task; status: TaskStatus }) =>
      fnSaveTaskStatus({ data: { id: values.task.id, status: values.status } }),
    onSuccess: () => {
      toast.success("Task status updated.");
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const uploadMutation = useMutation({
    mutationFn: async (values: {
      kind: DocKind;
      title: string;
      file: File;
      notes: string;
      taskId: string | null;
    }) => {
      const prepared = await fnUpload({
        data: {
          auditId,
          kind: values.kind,
          title: values.title,
          fileName: values.file.name,
          taskId: values.taskId,
        },
      });
      const up = await supabase.storage
        .from("audit-files")
        .uploadToSignedUrl(prepared.path, prepared.token, values.file);
      if (up.error) throw new Error(up.error.message);
      return await fnRegister({
        data: {
          auditId,
          kind: values.kind,
          title: values.title,
          storagePath: prepared.path,
          notes: values.notes,
          taskId: values.taskId,
        },
      });
    },
    onSuccess: (result) => {
      toast.success(`Uploaded as version ${result.version}.`);
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reviewMutation = useMutation({
    mutationFn: (values: { documentId: string; status: "Approved" | "Rejected"; notes: string }) =>
      fnReview({ data: values }),
    onSuccess: () => {
      toast.success("Review recorded.");
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const commentMutation = useMutation({
    mutationFn: async (body: string) => {
      const ins = await supabase.from("feedback").insert({
        audit_id: auditId,
        author_profile_id: profile.id,
        body,
      });
      if (ins.error) throw new Error(ins.error.message);
    },
    onSuccess: () => {
      setComment("");
      toast.success("Comment added.");
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function openDocument(documentId: string) {
    try {
      const { url } = await fnLink({ data: { documentId } });
      window.open(url, "_blank", "noopener");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open the file.");
    }
  }

  if (audit.isPending) {
    return (
      <AppShell title="Audit">
        <p className="text-sm text-muted-foreground">Loading engagement…</p>
      </AppShell>
    );
  }

  const a = audit.data;
  if (!a) {
    return (
      <AppShell title="Audit not found">
        <div className="data-panel p-8 text-sm text-muted-foreground">
          This audit does not exist, or you do not have access to it.{" "}
          <Link to="/audits" className="text-primary underline">
            Back to audits
          </Link>
        </div>
      </AppShell>
    );
  }

  const company = (companies.data ?? []).find((c) => c.id === a.company_id);
  const isLead = a.lead_profile_id === profile.id;
  const canMove = profile.isAdmin || isLead;
  const taskList = tasks.data ?? [];
  const docList = documents.data ?? [];
  const programs = docList.filter((d) => d.kind === "program");
  const reports = docList.filter((d) => d.kind === "draft_report" || d.kind === "final_report");
  const papers = docList.filter((d) => d.kind === "working_paper" || d.kind === "other");
  const forward = nextStage(a.stage);

  const eligibleAssignees = (profiles.data ?? []).filter(
    (p) =>
      !p.revoked_at &&
      (allocations.data ?? []).some((x) => x.profile_id === p.id && x.company_id === a.company_id),
  );

  return (
    <AppShell
      title={`${a.code} — ${a.title}`}
      subtitle={`${company?.name ?? "Company"} · ${a.year} Q${a.quarter} · ${a.priority} priority`}
      actions={
        <>
          <Button asChild variant="outline" size="sm">
            <Link to="/audits">All audits</Link>
          </Button>
          {profile.isAdmin ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={() => setDeleteOpen(true)}
              >
                Delete
              </Button>
            </>
          ) : null}
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="data-panel p-5 lg:col-span-2">
          <p className="field-label">Lifecycle</p>
          <div className="mt-3">
            <StageTrack stage={a.stage} />
          </div>
          {canMove && a.stage !== "Closed" ? (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1">
                <Label className="field-label">Stage note (optional)</Label>
                <Input
                  className="mt-1"
                  value={stageNote}
                  onChange={(e) => setStageNote(e.target.value)}
                  placeholder="Reason or summary"
                />
              </div>
              {forward ? (
                <Button
                  size="sm"
                  disabled={stageMutation.isPending}
                  onClick={() => stageMutation.mutate(forward)}
                >
                  Advance to {forward}
                </Button>
              ) : null}
              <Select onValueChange={(v) => stageMutation.mutate(v as Stage)}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="Move to stage…" />
                </SelectTrigger>
                <SelectContent>
                  {STAGES.filter((s) => s !== a.stage).map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {!a.program_approved ? (
            <p className="mt-3 text-xs text-warning">
              Fieldwork is locked until an administrator approves the audit program.
            </p>
          ) : null}
        </div>

        <div className="data-panel space-y-3 p-5">
          <div>
            <p className="field-label">Current stage</p>
            <div className="mt-1">
              <StageBadge stage={a.stage} />
            </div>
          </div>
          <div>
            <p className="field-label">Audit lead</p>
            <p className="text-sm">
              {a.lead_profile_id ? (nameById.get(a.lead_profile_id) ?? "Assigned") : "Unassigned"}
            </p>
          </div>
          <div>
            <p className="field-label">Support auditors</p>
            <p className="text-sm">{(supports.data ?? []).filter((x) => x.audit_id === a.id)
              .map((x) => nameById.get(x.profile_id) ?? "Assigned").join(", ") || "Unassigned"}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="field-label">Planned start</p>
              <p className="text-sm">{formatDate(a.planned_start)}</p>
            </div>
            <div>
              <p className="field-label">Target date</p>
              <p className="text-sm">
                <DueCell date={a.target_date} closed={a.stage === "Closed"} />
              </p>
            </div>
          </div>
          <div>
            <p className="field-label">Area</p>
            <p className="text-sm">{a.area ?? "—"}</p>
          </div>
          <div>
            <p className="field-label">Gates</p>
            <p className="text-sm">
              Program {a.program_approved ? "approved" : "pending"} · Final report{" "}
              {a.report_approved ? "approved" : "pending"}
            </p>
          </div>
        </div>
      </div>

      {a.scope ? (
        <div className="data-panel mt-4 p-5">
          <p className="field-label">Scope</p>
          <p className="mt-2 whitespace-pre-wrap text-sm">{a.scope}</p>
        </div>
      ) : null}

      <AuditMilestones
        key={a.id}
        audit={a}
        editable={profile.isAdmin || a.lead_profile_id === profile.id}
        onSaved={refreshAll}
      />

      <AuditEnhancements audit={a} onSaved={refreshAll} />
      <AuditProgramV51 auditId={a.id} companyId={a.company_id} leadProfileId={a.lead_profile_id} />
      <Tabs defaultValue="tasks" className="mt-6">
        <TabsList>
          <TabsTrigger value="tasks">Tasks ({taskList.length})</TabsTrigger>
          <TabsTrigger value="program">Program ({programs.length})</TabsTrigger>
          <TabsTrigger value="reports">Reports ({reports.length})</TabsTrigger>
          <TabsTrigger value="papers">Working papers ({papers.length})</TabsTrigger>
          <TabsTrigger value="comments">Comments ({(feedback.data ?? []).length})</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        <TabsContent value="tasks" className="mt-4 space-y-4">
          {profile.isAdmin ? (
            <Button size="sm" onClick={() => setTaskDialog({ open: true, task: null })}>
              Assign task
            </Button>
          ) : null}
          <DataTable>
            <thead className="border-b border-border bg-secondary/40">
              <tr>
                <Th>Task</Th>
                <Th>Assignee</Th>
                <Th>Status</Th>
                <Th>Due</Th>
                <Th>Completed</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {taskList.length === 0 ? (
                <EmptyRow colSpan={6}>No tasks assigned yet.</EmptyRow>
              ) : (
                taskList.map((t) => {
                  const mine = t.assignee_profile_id === profile.id;
                  return (
                    <tr key={t.id} className="hover:bg-secondary/30">
                      <Td>
                        <p className="font-medium">{t.title}</p>
                        {t.description ? (
                          <p className="text-xs text-muted-foreground">{t.description}</p>
                        ) : null}
                      </Td>
                      <Td>
                        {t.assignee_profile_id
                          ? (nameById.get(t.assignee_profile_id) ?? "Assigned")
                          : "Unassigned"}
                      </Td>
                      <Td>
                        {mine || profile.isAdmin ? (
                          <Select
                            value={t.status}
                            onValueChange={(v) =>
                              statusMutation.mutate({ task: t, status: v as TaskStatus })
                            }
                          >
                            <SelectTrigger className="h-8 w-36">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {TASK_STATUSES.map((s) => (
                                <SelectItem key={s} value={s}>
                                  {s}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <TaskStatusBadge status={t.status} />
                        )}
                      </Td>
                      <Td>
                        <DueCell date={t.due_date} closed={t.status === "Completed"} />
                      </Td>
                      <Td className="text-xs text-muted-foreground">
                        {formatDateTime(t.completed_at)}
                      </Td>
                      <Td>
                        {profile.isAdmin ? (
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setTaskDialog({ open: true, task: t })}
                            >
                              Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-destructive"
                              onClick={() => setTaskToDelete(t)}
                            >
                              Delete
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </Td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </DataTable>
        </TabsContent>

        <TabsContent value="program" className="mt-4 space-y-4">
          <UploadPanel
            title="Upload audit program"
            description="Each upload is stored as a new version. An administrator must approve the latest version before fieldwork."
            kinds={["program"]}
            submitting={uploadMutation.isPending}
            onUpload={(values) => uploadMutation.mutate({ ...values, taskId: null })}
          />
          <DocumentTable
            rows={programs}
            nameById={nameById}
            isAdmin={profile.isAdmin}
            onOpen={openDocument}
            onReview={(documentId, status, notes) =>
              reviewMutation.mutate({ documentId, status, notes })
            }
            reviewing={reviewMutation.isPending}
          />
        </TabsContent>

        <TabsContent value="reports" className="mt-4 space-y-4">
          <UploadPanel
            title="Upload report"
            description="Draft reports can be revised repeatedly. Approving a final report unlocks the closing stages."
            kinds={["draft_report", "final_report"]}
            submitting={uploadMutation.isPending}
            onUpload={(values) => uploadMutation.mutate({ ...values, taskId: null })}
          />
          <DocumentTable
            rows={reports}
            nameById={nameById}
            isAdmin={profile.isAdmin}
            onOpen={openDocument}
            onReview={(documentId, status, notes) =>
              reviewMutation.mutate({ documentId, status, notes })
            }
            reviewing={reviewMutation.isPending}
          />
        </TabsContent>

        <TabsContent value="papers" className="mt-4 space-y-4">
          <UploadPanel
            title="Upload working paper"
            description="Evidence supporting the fieldwork. Files are private and only visible to this engagement's team and administrators."
            kinds={["working_paper", "other"]}
            submitting={uploadMutation.isPending}
            onUpload={(values) => uploadMutation.mutate({ ...values, taskId: null })}
          />
          <DocumentTable
            rows={papers}
            nameById={nameById}
            isAdmin={profile.isAdmin}
            onOpen={openDocument}
            onReview={(documentId, status, notes) =>
              reviewMutation.mutate({ documentId, status, notes })
            }
            reviewing={reviewMutation.isPending}
          />
        </TabsContent>

        <TabsContent value="comments" className="mt-4 space-y-4">
          <form
            className="data-panel space-y-3 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (commentMutation.isPending || comment.trim().length < 2) return;
              commentMutation.mutate(comment.trim());
            }}
          >
            <Label className="field-label">Review comment or feedback</Label>
            <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
            <Button type="submit" size="sm" disabled={commentMutation.isPending}>
              {commentMutation.isPending ? "Saving…" : "Add comment"}
            </Button>
          </form>
          <div className="space-y-2">
            {(feedback.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No comments yet.</p>
            ) : (
              (feedback.data ?? []).map((f) => (
                <div key={f.id} className="data-panel p-4">
                  <p className="text-sm">{f.body}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {f.author_profile_id
                      ? (nameById.get(f.author_profile_id) ?? "Team member")
                      : "Team member"}{" "}
                    · {formatDateTime(f.created_at)}
                  </p>
                </div>
              ))
            )}
          </div>
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <DataTable>
            <thead className="border-b border-border bg-secondary/40">
              <tr>
                <Th>When</Th>
                <Th>Event</Th>
                <Th>From → To</Th>
                <Th>By</Th>
                <Th>Note</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(events.data ?? []).length === 0 ? (
                <EmptyRow colSpan={5}>No history yet.</EmptyRow>
              ) : (
                (events.data ?? []).map((ev) => (
                  <tr key={ev.id}>
                    <Td className="whitespace-nowrap text-xs">{formatDateTime(ev.created_at)}</Td>
                    <Td>{ev.event_type}</Td>
                    <Td className="text-xs">
                      {ev.from_stage || ev.to_stage
                        ? `${ev.from_stage ?? "—"} → ${ev.to_stage ?? "—"}`
                        : "—"}
                    </Td>
                    <Td>
                      {ev.actor_profile_id
                        ? (nameById.get(ev.actor_profile_id) ?? "Team member")
                        : "System"}
                    </Td>
                    <Td className="text-muted-foreground">{ev.note ?? "—"}</Td>
                  </tr>
                ))
              )}
            </tbody>
          </DataTable>
        </TabsContent>
      </Tabs>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit audit</DialogTitle>
          </DialogHeader>
          <AuditForm
            companies={companies.data ?? []}
            profiles={profiles.data ?? []}
            allocations={allocations.data ?? []}
            supportProfileIds={(supports.data ?? []).filter((x) => x.audit_id === a.id).map((x) => x.profile_id)}
            initial={a}
            submitting={editMutation.isPending}
            onSubmit={(values) => editMutation.mutate(values)}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {a.code}?</DialogTitle>
            <DialogDescription>
              This permanently removes the audit, its tasks, documents, comments and history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete audit"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={taskDialog.open}
        onOpenChange={(v) => !v && setTaskDialog({ open: false, task: null })}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{taskDialog.task ? "Edit task" : "Assign task"}</DialogTitle>
            <DialogDescription>
              Only members allocated to {company?.name ?? "this company"} can be assigned.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (taskMutation.isPending) return;
              const form = new FormData(e.currentTarget);
              const assignee = String(form.get("assignee") ?? "none");
              taskMutation.mutate({
                id: taskDialog.task?.id ?? null,
                title: String(form.get("title") ?? ""),
                description: String(form.get("description") ?? ""),
                assigneeProfileId: assignee === "none" ? null : assignee,
                dueDate: String(form.get("dueDate") ?? "") || null,
              });
            }}
          >
            <div className="space-y-1.5">
              <Label className="field-label">Task title</Label>
              <Input name="title" required defaultValue={taskDialog.task?.title ?? ""} />
            </div>
            <div className="space-y-1.5">
              <Label className="field-label">Instructions</Label>
              <Textarea
                name="description"
                rows={3}
                defaultValue={taskDialog.task?.description ?? ""}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="field-label">Assignee</Label>
              <select
                name="assignee"
                defaultValue={taskDialog.task?.assignee_profile_id ?? "none"}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="none">Unassigned</option>
                {eligibleAssignees.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="field-label">Due date</Label>
              <Input type="date" name="dueDate" defaultValue={taskDialog.task?.due_date ?? ""} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={taskMutation.isPending}>
                {taskMutation.isPending ? "Saving…" : "Save task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={taskToDelete !== null} onOpenChange={(v) => !v && setTaskToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete task?</DialogTitle>
            <DialogDescription>{taskToDelete?.title}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTaskToDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={taskDeleteMutation.isPending}
              onClick={() => taskToDelete && taskDeleteMutation.mutate(taskToDelete.id)}
            >
              Delete task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function UploadPanel({
  title,
  description,
  kinds,
  submitting,
  onUpload,
}: {
  title: string;
  description: string;
  kinds: DocKind[];
  submitting: boolean;
  onUpload: (values: { kind: DocKind; title: string; file: File; notes: string }) => void;
}) {
  const [kind, setKind] = useState<DocKind>(kinds[0] ?? "other");
  const [docTitle, setDocTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);

  return (
    <form
      className="data-panel space-y-3 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (submitting || !file) return;
        onUpload({ kind, title: docTitle, file, notes });
        setDocTitle("");
        setNotes("");
        setFile(null);
        e.currentTarget.reset();
      }}
    >
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {kinds.length > 1 ? (
          <div className="space-y-1.5">
            <Label className="field-label">Document type</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as DocKind)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {kinds.map((k) => (
                  <SelectItem key={k} value={k}>
                    {DOC_KIND_LABELS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label className="field-label">Document title</Label>
          <Input required value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label className="field-label">File</Label>
          <Input type="file" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </div>
        <div className="space-y-1.5">
          <Label className="field-label">Notes</Label>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      <Button type="submit" size="sm" disabled={submitting || !file}>
        {submitting ? "Uploading…" : "Upload new version"}
      </Button>
    </form>
  );
}

function DocumentTable({
  rows,
  nameById,
  isAdmin,
  onOpen,
  onReview,
  reviewing,
}: {
  rows: DocumentRow[];
  nameById: Map<string, string>;
  isAdmin: boolean;
  onOpen: (documentId: string) => void;
  onReview: (documentId: string, status: "Approved" | "Rejected", notes: string) => void;
  reviewing: boolean;
}) {
  return (
    <DataTable>
      <thead className="border-b border-border bg-secondary/40">
        <tr>
          <Th>Type</Th>
          <Th>Version</Th>
          <Th>Title</Th>
          <Th>Uploaded</Th>
          <Th>Status</Th>
          <Th>Review notes</Th>
          <Th>Actions</Th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.length === 0 ? (
          <EmptyRow colSpan={7}>Nothing uploaded yet.</EmptyRow>
        ) : (
          rows.map((d) => (
            <tr key={d.id} className="hover:bg-secondary/30">
              <Td>{DOC_KIND_LABELS[d.kind]}</Td>
              <Td className="font-mono text-xs">v{d.version}</Td>
              <Td className="font-medium">{d.title}</Td>
              <Td className="text-xs text-muted-foreground">
                {d.uploaded_by ? (nameById.get(d.uploaded_by) ?? "Team member") : "—"}
                <br />
                {formatDateTime(d.created_at)}
              </Td>
              <Td>
                <span
                  className={
                    d.status === "Approved"
                      ? "rounded-full bg-success/12 px-2.5 py-0.5 text-xs font-medium text-success"
                      : d.status === "Rejected"
                        ? "rounded-full bg-destructive/12 px-2.5 py-0.5 text-xs font-medium text-destructive"
                        : "rounded-full bg-warning/15 px-2.5 py-0.5 text-xs font-medium text-warning"
                  }
                >
                  {d.status}
                </span>
              </Td>
              <Td className="max-w-xs text-xs text-muted-foreground">{d.notes ?? "—"}</Td>
              <Td>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => onOpen(d.id)}>
                    Open
                  </Button>
                  {isAdmin ? (
                    <>
                      <Button
                        size="sm"
                        disabled={reviewing}
                        onClick={() => onReview(d.id, "Approved", "Approved by administrator")}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive"
                        disabled={reviewing}
                        onClick={() => onReview(d.id, "Rejected", "Revision requested")}
                      >
                        Request revision
                      </Button>
                    </>
                  ) : null}
                </div>
              </Td>
            </tr>
          ))
        )}
      </tbody>
    </DataTable>
  );
}
