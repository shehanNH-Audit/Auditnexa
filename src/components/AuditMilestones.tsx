import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { MILESTONES } from "@/lib/milestones";
import { saveAuditMilestones } from "@/lib/app.functions";
import type { Audit } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export function AuditMilestones({
  audit,
  editable,
  onSaved,
}: {
  audit: Audit;
  editable: boolean;
  onSaved: () => void;
}) {
  const [dates, setDates] = useState(() =>
    Object.fromEntries(MILESTONES.map(([key]) => [key, audit[key] ?? ""])),
  );
  const save = useServerFn(saveAuditMilestones);
  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          auditId: audit.id,
          dates: Object.fromEntries(MILESTONES.map(([key]) => [key, dates[key] || null])) as Record<
            (typeof MILESTONES)[number][0],
            string | null
          >,
        },
      }),
    onSuccess: () => {
      toast.success("Milestone dates saved.");
      onSaved();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <section className="data-panel mt-4 p-5">
      <h2 className="mb-4 font-semibold">Audit milestone dates</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MILESTONES.map(([key, label]) => (
            <label key={key} className="text-sm">
              {label}
              <Input
                className="mt-1"
                type="date"
                value={dates[key]}
                disabled={!editable || mutation.isPending}
                onChange={(e) => setDates({ ...dates, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        {editable && (
          <Button className="mt-4" disabled={mutation.isPending} type="submit">
            {mutation.isPending ? "Saving…" : "Save milestone dates"}
          </Button>
        )}
      </form>
    </section>
  );
}
