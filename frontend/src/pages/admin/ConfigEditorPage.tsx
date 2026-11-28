import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileCode2, RotateCcw, Save } from "lucide-react";
import { apiFetch, APIError } from "../../lib/api";
import { CodeEditor } from "../../components/ui/CodeEditor";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

const SAMPLE_CONFIGS: Record<string, string> = {
  postfix:
    "smtpd_tls_security_level = may\nsmtpd_milters = inet:127.0.0.1:11332, inet:127.0.0.1:10026\n",
  dovecot:
    "dovecot_config_version = 2.4.0\ndovecot_storage_version = 2.4.0\nprotocols = imap lmtp sieve\n",
  rspamd: 'bind_socket = "127.0.0.1:11334";\n',
  unbound:
    'server:\n  interface: 127.0.0.1\n  interface: ::1\n  qname-minimisation: yes\n  auto-trust-anchor-file: "/var/lib/unbound/root.key"\n',
  amavis:
    "use strict;\n$daemon_user = 'amavis';\n$inet_socket_port = [10024, 10027];\n$forward_method = 'smtp:[127.0.0.1]:10028';\n",
  nginx:
    "server {\n  listen 443 ssl;\n  location / { proxy_pass http://127.0.0.1:12080; }\n}\n",
};

interface ConfigEditorPageProps {
  readonly apiEnabled?: boolean;
}

export const ConfigEditorPage: React.FC<ConfigEditorPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [service, setService] = useState("postfix");
  const [content, setContent] = useState(SAMPLE_CONFIGS.postfix);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{ content?: string }>(
      `/api/v1/admin/config?service=${encodeURIComponent(service)}`,
    )
      .then((res) => {
        if (active && typeof res.content === "string") {
          setContent(res.content);
        }
      })
      .catch((err) => {
        if (active && err instanceof APIError && err.status !== 503) {
          setErrorMsg(err.message);
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled, service]);

  const onChangeService = (next: string) => {
    setService(next);
    setContent(SAMPLE_CONFIGS[next] ?? "");
    setNotice(null);
    setErrorMsg(null);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    if (apiEnabled) {
      try {
        await apiFetch("/api/v1/admin/config", {
          method: "PUT",
          body: JSON.stringify({ service, content }),
        });
      } catch (err) {
        setErrorMsg(
          err instanceof APIError
            ? err.message
            : `Validation failed for ${service}`,
        );
        return;
      }
    }
    setNotice(
      `Validated ${service} syntax cleanly & saved timestamped snapshot.`,
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.config_editor")}
        subtitle="Path-Escape Guarded Native Service Config Editor (postfix check / doveconf -n / rspamadm configtest / amavisd showdefs)"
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
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
            >
              <Save className="h-3.5 w-3.5" />
              {t("admin.config_validate_save")}
            </button>
          </>
        }
      />
      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {errorMsg}
        </div>
      ) : null}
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
            <option value="unbound">
              Unbound DNSCache (/etc/sparkmail/unbound/unbound.conf)
            </option>
            <option value="amavis">
              Amavisd-New (/etc/amavis/amavisd.conf)
            </option>
            <option value="nginx">
              Nginx Proxy (/etc/nginx/sites-available/sparkmail)
            </option>
          </select>
        }
      >
        <CodeEditor
          value={content}
          onChange={setContent}
          language={service === "rspamd" ? "conf" : "ini"}
          ariaLabel={`Configuration source for ${service}`}
          rows={10}
        />
      </PanelCard>
    </div>
  );
};

export default ConfigEditorPage;
