import React from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";

interface SmimeBadgeProps {
  readonly status?: "none" | "trusted" | "untrusted" | "tampered";
}

export const SmimeBadge: React.FC<SmimeBadgeProps> = ({ status = "none" }) => {
  if (status === "none") return null;
  if (status === "trusted") {
    return (
      <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-md border border-status-success/35 bg-status-success/12 px-2 py-0.5 text-[11px] font-semibold text-status-success">
        <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
        S/MIME Verified
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-md border border-status-danger/35 bg-status-danger/12 px-2 py-0.5 text-[11px] font-semibold text-status-danger">
      <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
      S/MIME {status}
    </span>
  );
};
