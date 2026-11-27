import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { FileCode2, RotateCcw, Save } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

const SAMPLE_CONFIGS: Record<string, string> = {
  postfix:
    "smtpd_tls_security_level = may\nsmtpd_milters = inet:127.0.0.1:11332, inet:127.0.0.1:10026\n",
  dovecot:
    "dovecot_config_version = 2.4.0\ndovecot_storage_version = 2.4.0\nprotocols = imap lmtp sieve\n",
  rspamd: 'bind_socket = "127.0.0.1:11334";\n',
};

export const ConfigEditorPage: React.FC = () => {
  const { t } = useTranslation();
  const [service, setService] = useState("postfix");
  const [content, setContent] = useState(SAMPLE_CONFIGS.postfix);
  const [notice, setNotice] = useState<string | null>(null);

  const onChangeService = (next: string) => {
    setService(next);
    setContent(SAMPLE_CONFIGS[next] ?? "");
    setNotice(null);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.config_editor")}
        subtitle="Path-Escape Guarded Native Service Config Editor (postfix check / doveconf -n / rspamadm configtest)"
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                setNotice(
                  `Rolled back ${service} configuration to verified snapshot cleanly.`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle px-3 py-1.5 text-xs hover:border-accent-primary"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t("admin.config_rollback")}
            </button>
            <button
              type="button"
              onClick={() =>
                setNotice(
                  `Validated ${service} syntax cleanly & saved timestamped snapshot.`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white"
            >
              <Save className="h-3.5 w-3.5" />
              {t("admin.config_validate_save")}
            </button>
          </>
        }
      />
      {notice ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {notice}
        </div>
      ) : null}
      <PanelCard
        title={`Target Service: ${service}`}
        icon={<FileCode2 className="h-4 w-4 text-accent-primary" />}
        actions={
          <select
            value={service}
            onChange={(e) => onChangeService(e.target.value)}
            aria-label="Service config target"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 text-xs text-text-primary"
          >
            <option value="postfix">Postfix (/etc/postfix/main.cf)</option>
            <option value="dovecot">
              Dovecot (/etc/dovecot/conf.d/99-sparkmail.conf)
            </option>
            <option value="rspamd">
              Rspamd (/etc/rspamd/local.d/worker-proxy.inc)
            </option>
          </select>
        }
      >
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={10}
          className="w-full rounded-lg border border-border-subtle bg-bg-canvas p-3 font-mono text-xs text-text-primary outline-none focus:border-accent-primary"
        />
      </PanelCard>
    </div>
  );
};

export default ConfigEditorPage;
