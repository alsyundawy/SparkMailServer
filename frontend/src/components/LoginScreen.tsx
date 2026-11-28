import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Eye, EyeOff, KeyRound, Mail } from "lucide-react";
import type {
  BrandingSettings,
  EffectiveMailboxPolicy,
  MailboxAccount,
} from "../types";
import { apiFetch, APIError, setAuthSession } from "../lib/api";

interface LoginResponse {
  token: string;
  csrf_token?: string;
  user: {
    id: string;
    org_id?: string;
    domain_id?: string;
    cos_id?: string;
    cos_name?: string;
    email: string;
    display_name?: string;
    role: MailboxAccount["role"];
    locale?: MailboxAccount["locale"];
    theme?: MailboxAccount["theme"];
    quota_mb?: number;
    used_mb?: number;
    totp_enabled?: boolean;
    effective_policy?: EffectiveMailboxPolicy;
    must_change_password?: boolean;
  };
}

interface LoginScreenProps {
  readonly onAuthenticated: (account: MailboxAccount) => void;
  readonly workspacePlane?: "admin" | "webmail" | null;
  readonly branding?: BrandingSettings | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onAuthenticated,
  workspacePlane = null,
  branding = null,
}) => {
  const { t, i18n } = useTranslation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<LoginResponse>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          totp_code: totpCode.trim(),
        }),
      });
      setAuthSession(res.token, res.csrf_token ?? "");
      if (res.user.locale === "en" || res.user.locale === "id") {
        void i18n.changeLanguage(res.user.locale);
      }
      onAuthenticated({
        id: res.user.id,
        org_id: res.user.org_id || "org-default",
        domain_id: res.user.domain_id || "dom-default",
        cos_id: res.user.cos_id,
        cos_name: res.user.cos_name,
        email: res.user.email,
        local_part: res.user.email.split("@")[0] ?? "user",
        display_name: res.user.display_name || res.user.email,
        role: res.user.role,
        locale: res.user.locale === "id" ? "id" : "en",
        theme:
          res.user.theme === "light" || res.user.theme === "system"
            ? res.user.theme
            : "dark",
        status: "active",
        quota_mb: res.user.quota_mb ?? 5120,
        used_mb: res.user.used_mb ?? 0,
        outbound_limit_hour: res.user.effective_policy?.max_send_hour ?? 500,
        must_change_password: Boolean(res.user.must_change_password),
        totp_enabled: res.user.totp_enabled ?? Boolean(totpCode.trim()),
        effective_policy: res.user.effective_policy,
        litigation_hold: false,
        created_at: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof APIError) {
        setErrorMsg(err.message || t("auth.invalid_credentials"));
      } else {
        setErrorMsg(t("auth.invalid_credentials"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const subtitleKeyMap = {
    webmail: "app.mode_webmail",
    admin: "app.mode_admin",
  } as const;
  const brandTitle = branding?.brand_name?.trim() || t("auth.sign_in_title");
  const subtitleText =
    branding?.login_subtitle?.trim() ||
    (workspacePlane
      ? t(subtitleKeyMap[workspacePlane])
      : t("auth.sign_in_subtitle"));

  return (
    <main className="min-h-dvh app-shell-height flex items-center justify-center bg-bg-canvas px-4 py-8 text-text-primary">
      <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-card p-6 sm:p-8 shadow-xl space-y-5">
        <div className="flex items-center gap-3">
          {branding?.logo_data_url ? (
            <img
              src={branding.logo_data_url}
              alt={brandTitle}
              className="h-10 w-10 rounded-xl object-cover border border-border-subtle bg-bg-elevated"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-primary text-white">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <div>
            <h1 className="text-lg font-bold text-text-primary">
              {brandTitle}
            </h1>
            <p className="text-xs text-text-secondary">{subtitleText}</p>
          </div>
        </div>

        {errorMsg ? (
          <div
            role="alert"
            className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs font-medium text-status-danger"
          >
            {errorMsg}
          </div>
        ) : null}

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-3.5"
        >
          <div>
            <label
              htmlFor="sms-login-email"
              className="block text-xs font-semibold text-text-secondary mb-1"
            >
              {t("auth.email")}
            </label>
            <input
              id="sms-login-email"
              type="text"
              inputMode="email"
              required
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mailadmin@domain.tld"
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2.5 text-xs text-text-primary outline-none focus:border-accent-primary"
            />
          </div>

          <div>
            <label
              htmlFor="sms-login-password"
              className="block text-xs font-semibold text-text-secondary mb-1"
            >
              {t("auth.password")}
            </label>
            <div className="relative flex items-center">
              <input
                id="sms-login-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2.5 pr-11 text-xs text-text-primary outline-none focus:border-accent-primary"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword
                    ? t("auth.hide_password")
                    : t("auth.show_password")
                }
                aria-pressed={showPassword}
                className="absolute right-1 inline-flex h-9 w-9 items-center justify-center rounded-md text-text-muted hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="sms-login-totp"
              className="block text-xs font-semibold text-text-secondary mb-1"
            >
              {t("auth.totp_code")}
            </label>
            <div className="relative">
              <input
                id="sms-login-totp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2.5 pr-9 font-mono text-xs text-text-primary outline-none focus:border-accent-primary"
              />
              <KeyRound
                className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-text-muted"
                aria-hidden="true"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-accent-primary hover:bg-accent-hover disabled:opacity-60 px-4 py-2.5 text-xs font-semibold text-white transition-colors"
          >
            {submitting ? t("auth.signing_in") : t("auth.sign_in")}
          </button>
        </form>
      </div>
    </main>
  );
};
