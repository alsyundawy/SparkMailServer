import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import type { QuarantineRecord } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Modal } from "../../components/ui/Modal";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const INITIAL_Q: QuarantineRecord[] = [
  {
    qid: "Q-98412A",
    domain_name: "sparkmail.example.com",
    sender: "promo@bulk-sender.example",
    recipient: "alice@sparkmail.example.com",
    subject: "Urgent Account Verification",
    score: 11.4,
    symbols: ["SPF_FAIL", "BAYES_SPAM", "URI_PHISH"],
    status: "quarantined",
    timestamp_unix: 1732700000,
  },
];

interface QuarantineAdminPageProps {
  readonly apiEnabled?: boolean;
}

export const QuarantineAdminPage: React.FC<QuarantineAdminPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [items, setItems] = useState(INITIAL_Q);
  const [confirmQID, setConfirmQID] = useState<string | null>(null);
  const [digestMsg, setDigestMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{ items?: QuarantineRecord[] }>("/api/v1/admin/quarantine")
      .then((res) => {
        if (active && Array.isArray(res.items)) {
          setItems(res.items);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError
              ? err.message
              : "Failed to load quarantine queue",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const releaseConfirmed = async () => {
    if (!confirmQID) return;
    const targetQID = confirmQID;
    setErrorMsg(null);
    if (apiEnabled) {
      try {
        await apiFetch("/api/v1/admin/quarantine", {
          method: "POST",
          body: JSON.stringify({ action: "release", qid: targetQID }),
        });
      } catch (err) {
        setErrorMsg(
          err instanceof APIError
            ? err.message
            : "Failed to release quarantine message",
        );
        setConfirmQID(null);
        return;
      }
    }
    setItems((prev) =>
      prev.map((it) =>
        it.qid === targetQID ? { ...it, status: "released" } : it,
      ),
    );
    setConfirmQID(null);
  };

  const cols: ReadonlyArray<DataColumn<QuarantineRecord>> = [
    {
      key: "qid",
      header: "QID",
      render: (r) => <span className="font-mono text-xs">{r.qid}</span>,
    },
    {
      key: "sender",
      header: "Sender",
      render: (r) => <span className="text-xs">{r.sender}</span>,
    },
    {
      key: "subject",
      header: "Subject",
      render: (r) => <span>{r.subject}</span>,
    },
    {
      key: "score",
      header: "Score",
      render: (r) => <StatusBadge label={String(r.score)} tone="error" />,
    },
    {
      key: "status",
      header: t("common.status"),
      render: (r) => (
        <StatusBadge
          label={r.status}
          tone={r.status === "released" ? "ok" : "warn"}
        />
      ),
    },
    {
      key: "action",
      header: t("common.actions"),
      render: (r) => (
        <button
          type="button"
          onClick={() => setConfirmQID(r.qid)}
          className="rounded-md border border-border-subtle px-2 py-1 text-xs hover:border-accent-primary"
        >
          {t("admin.release_action")}
        </button>
      ),
    },
  ];

  const sendDigestNow = async () => {
    setErrorMsg(null);
    setDigestMsg(null);
    if (!apiEnabled) {
      setDigestMsg(
        "Generated signed 48h quarantine release digest for held messages (preview mode).",
      );
      return;
    }
    try {
      const res = await apiFetch<{ generated?: number }>(
        "/api/v1/admin/quarantine/digest",
        { method: "POST", body: JSON.stringify({}) },
      );
      setDigestMsg(
        `Generated signed 48h quarantine digest across ${res.generated ?? 0} held message(s).`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError
          ? err.message
          : "Failed to generate quarantine digest",
      );
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.quarantine")}
        subtitle="Rspamd 4.3 Quarantine Inspector with Loop-Free 127.0.0.1:10025 Release"
        actions={
          <button
            type="button"
            onClick={() => void sendDigestNow()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent-primary"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-accent-primary" />
            {t("admin.quarantine_digest")}
          </button>
        }
      />
      {digestMsg ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {digestMsg}
        </div>
      ) : null}
      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {errorMsg}
        </div>
      ) : null}
      <PanelCard
        title="Held Quarantine Queue"
        icon={<ShieldCheck className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={items} columns={cols} getRowId={(r) => r.qid} />
      </PanelCard>
      <Modal
        open={confirmQID !== null}
        title={t("admin.release_confirm_title")}
        onClose={() => setConfirmQID(null)}
      >
        <p className="text-xs text-text-secondary">
          {t("admin.release_confirm_desc", { qid: confirmQID ?? "" })}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmQID(null)}
            className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={() => void releaseConfirmed()}
            className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
          >
            {t("admin.release_action")}
          </button>
        </div>
      </Modal>
    </div>
  );
};

export default QuarantineAdminPage;
