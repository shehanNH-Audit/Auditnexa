import type { CSSProperties } from "react";

/** Brand component; customer organization identity remains separate. */
export function AuditNexaBrand({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  return compact ? (
    <img className={className} src="/branding/auditnexa-icon.png" alt="AuditNexa" style={{ width: 40, height: 40, objectFit: "contain" }} />
  ) : (
    <img className={className} src="/branding/auditnexa-logo.png" alt="AuditNexa — Enterprise Audit Management Platform" style={{ width: "100%", maxWidth: 380, height: "auto", objectFit: "contain" }} />
  );
}

export function AuditNexaCredit({ style }: { style?: CSSProperties }) {
  return <span style={{ fontSize: 12, color: "#64748b", ...style }}>Developed by Shehan Wijesinghe</span>;
}
