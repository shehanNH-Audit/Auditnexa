import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BACKUP_TABLES, csvText, downloadBlob } from "@/lib/enhancements";
import { ZipArchive, encodeText } from "@/lib/archive";
import { backupPage, backupDocumentLink, recordBackup } from "@/lib/enhancements.functions";
export function BackupButton() {
  const [progress, setProgress] = useState("");
  const page = useServerFn(backupPage);
  const link = useServerFn(backupDocumentLink);
  const log = useServerFn(recordBackup);
  async function backup() {
    if (progress) return;
    setProgress("Preparing backup…");
    let archive: ZipArchive | undefined;
    let files = 0;
    const started = new Date().toISOString();
    try {
      const picker = (
        window as unknown as {
          showSaveFilePicker?: (options: unknown) => Promise<FileSystemFileHandle>;
        }
      ).showSaveFilePicker;
      const name = "audit-command-backup-" + started.slice(0, 10) + ".zip";
      const handle = picker
        ? await picker.call(window, {
            suggestedName: name,
            types: [{ description: "Audit backup ZIP", accept: { "application/zip": [".zip"] } }],
          })
        : null;
      const writable = handle ? await handle.createWritable() : null;
      archive = new ZipArchive(
        writable
          ? {
              write: (bytes) => writable.write(bytes as Uint8Array<ArrayBuffer>),
              close: () => writable.close(),
              abort: () => writable.abort(),
            }
          : undefined,
      );
      await log({ data: { status: "Started", files: 0, details: started } });
      const data: Record<string, Record<string, unknown>[]> = Object.create(null);
      for (const table of BACKUP_TABLES) {
        setProgress("Backing up " + table + "…");
        const rows: Record<string, unknown>[] = [];
        let after: string | null = null;
        for (;;) {
          const result = await page({ data: { table, after } });
          after = result.after;
          rows.push(...JSON.parse(result.rowsJson));
          if (result.done) break;
        }
        data[table] = rows;
        await archive.add("records/" + table + ".json", encodeText(JSON.stringify(rows, null, 2)));
        await archive.add("reports/" + table + ".csv", encodeText(csvText(rows)));
      }
      const manifest: Record<string, unknown>[] = [];
      const docs = data["documents"] ?? [];
      for (const doc of docs) {
        setProgress(`Downloading documents ${files + 1}/${docs.length}…`);
        let bytes: Uint8Array | undefined;
        let lastError: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const signed = await link({ data: { id: String(doc["id"]) } });
            const response = await fetch(signed.url, { signal: AbortSignal.timeout(120000) });
            if (!response.ok) throw new Error("Document download failed: " + response.status);
            bytes = new Uint8Array(await response.arrayBuffer());
            break;
          } catch (e) {
            lastError = e;
          }
        }
        if (!bytes)
          throw new Error(
            `Cannot back up document ${doc["title"] ?? doc["id"]}: ${lastError instanceof Error ? lastError.message : "download failed"}`,
          );
        const filename = String(doc["storage_path"] ?? doc["id"])
          .split("/")
          .pop()!
          .replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `documents/${doc["audit_id"]}/${doc["kind"]}/${doc["id"]}_${filename}`;
        const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
        const sha256 = Array.from(new Uint8Array(digest), (b) =>
          b.toString(16).padStart(2, "0"),
        ).join("");
        await archive.add(path, bytes);
        manifest.push({
          document_id: doc["id"],
          path,
          bytes: bytes.length,
          sha256,
          original_storage_path: doc["storage_path"],
        });
        files++;
      }
      await archive.add(
        "manifest.json",
        encodeText(
          JSON.stringify(
            {
              format: "Audit Command backup v1",
              started_at: started,
              finished_at: new Date().toISOString(),
              tables: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])),
              files: manifest,
            },
            null,
            2,
          ),
        ),
      );
      await archive.add(
        "README.txt",
        encodeText(
          "Audit Command backup: JSON records, CSV reports, every registered document version, and SHA-256 file inventory. Programs, working papers, draft and final reports are included. This export contains confidential audit information; store it in company-controlled storage. Authentication passwords, sessions, SMTP secrets and hosting configuration are deliberately excluded. It is a sequential export, not a transaction-consistent database snapshot. Avoid edits during export. Restore requires an administrator to import records in dependency order and restore document objects to the original paths in the private audit-files bucket. Verify file checksums against manifest.json before restoring. No automatic overwrite/restore action is provided.",
        ),
      );
      const blob = await archive.finish();
      if (blob) downloadBlob(blob, name);
      await log({
        data: { status: "Completed", files, details: "Archive saved; " + started },
      }).catch(() => toast.warning("Backup saved, but its history entry could not be recorded."));
      toast.success(`Backup saved: ${files} documents plus records and history.`);
    } catch (e) {
      if (archive) await archive.abort().catch(() => {});
      const message = e instanceof Error ? e.message : "Backup failed.";
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        toast.error(message);
        await log({ data: { status: "Failed", files, details: message.slice(0, 1000) } }).catch(
          () => {},
        );
      }
    } finally {
      setProgress("");
    }
  }
  return (
    <div>
      <Button onClick={() => void backup()} disabled={!!progress}>
        {progress ? "Backing up…" : "Back up all audits"}
      </Button>
      {progress && (
        <p className="mt-2 text-xs" role="status">
          {progress}
        </p>
      )}
    </div>
  );
}
