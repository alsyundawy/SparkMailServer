import React from "react";
import { useTranslation } from "react-i18next";
import { Lock, MailOpen, ShieldCheck, UserCheck } from "lucide-react";
import type { MailboxAccount } from "../types";
import { Modal } from "./ui/Modal";
import { FolderPrunerAndLimitsPanel } from "./admin/AccountsOpsPanels";

interface AccountXRayDrawerProps {
  readonly account: MailboxAccount | null;
  readonly apiEnabled?: boolean;
  readonly onClose: () => void;
  readonly onImpersonate?: (account: MailboxAccount) => void;
  readonly onViewMail?: (account: MailboxAccount) => void;
}

export const AccountXRayDrawer: React.FC<AccountXRayDrawerProps> = ({
  account,
  apiEnabled = false,
  onClose,
  onImpersonate,
  onViewMail,
}) => {
  const { t } = useTranslation();
  if (!account) {
    return null;
  }

  return (
    <Modal
      open={Boolean(account)}
      onClose={onClose}
      position="right"
      title={t("admin.xray_title")}
      subtitle={account.email}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-border-subtle bg-bg-elevated p-3">
          <div>
            <div className="text-text-muted uppercase text-[10px]">Role</div>
            <div className="font-mono font-semibold text-text-primary mt-0.5">
              {account.role}
            </div>
          </div>
          <div>
            <div className="text-text-muted uppercase text-[10px]">
              {t("common.status")}
            </div>
            <div className="font-mono font-semibold text-text-primary mt-0.5">
              {account.status}
            </div>
          </div>
          <div>
            <div className="text-text-muted uppercase text-[10px]">Quota</div>
            <div className="font-mono tabular-nums font-semibold text-text-primary mt-0.5">
              {account.used_mb} / {account.quota_mb} MB
            </div>
          </div>
          <div>
            <div className="text-text-muted uppercase text-[10px]">2FA</div>
            <div className="flex items-center gap-1 font-semibold mt-0.5">
              <ShieldCheck className="h-3.5 w-3.5 text-status-success" />
              <span>{account.totp_enabled ? "TOTP Active" : "Disabled"}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border-subtle bg-bg-elevated p-3 flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-text-primary">
            <Lock className="h-3.5 w-3.5 text-accent-text" />
            {t("admin.litigation_hold")}
          </span>
          <span className="font-mono text-[11px]">
            {account.litigation_hold ? "ENFORCED" : "OFF"}
          </span>
        </div>

        {onViewMail && (
          <button
            type="button"
            onClick={() => onViewMail(account)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated hover:border-accent-primary px-4 py-2.5 text-xs font-semibold text-text-primary transition-colors"
          >
            <MailOpen className="h-4 w-4 text-accent-text" aria-hidden="true" />
            {t("admin.view_mail_action", "View Mail (Zimbra Read-Only)")}
          </button>
        )}

        {onImpersonate && account.role !== "global_admin" && (
          <button
            type="button"
            onClick={() => onImpersonate(account)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-accent-primary hover:bg-accent-hover px-4 py-2.5 text-xs font-semibold text-white transition-colors"
          >
            <UserCheck className="h-4 w-4" aria-hidden="true" />
            {t("auth.login_as_user")}
          </button>
        )}

        <FolderPrunerAndLimitsPanel
          key={account.id}
          account={account}
          apiEnabled={apiEnabled}
        />
      </div>
    </Modal>
  );
};
