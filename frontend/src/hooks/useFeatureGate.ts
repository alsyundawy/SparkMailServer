import type { UserRole } from "../types";

export type FeatureKey =
  | "overview"
  | "domains"
  | "accounts"
  | "aliases"
  | "cos"
  | "delegated_admins"
  | "distribution_lists"
  | "gateway_rules"
  | "quarantine"
  | "tracking"
  | "telemetry"
  | "noc_sla"
  | "queue"
  | "mta"
  | "security_firewall"
  | "config_editor"
  | "terminal"
  | "backups"
  | "audit_logs"
  | "security_posture"
  | "dmarc_reports"
  | "archiving_ediscovery"
  | "hsm_storage"
  | "branding"
  | "sso_wizard"
  | "mobile_devices"
  | "webmail"
  | "shared_inbox"
  | "calendar"
  | "contacts"
  | "tasks"
  | "briefcase"
  | "self_service";

const ADMIN_GLOBAL_ONLY = new Set<FeatureKey>([
  "delegated_admins",
  "queue",
  "security_firewall",
  "config_editor",
  "terminal",
  "backups",
  "hsm_storage",
  "security_posture",
  "mobile_devices",
]);

const AUDITOR_ALLOWED = new Set<FeatureKey>([
  "overview",
  "tracking",
  "audit_logs",
  "security_posture",
  "noc_sla",
  "dmarc_reports",
  "archiving_ediscovery",
]);

const USER_ALLOWED = new Set<FeatureKey>([
  "webmail",
  "shared_inbox",
  "calendar",
  "contacts",
  "tasks",
  "briefcase",
  "self_service",
]);

export function canAccessFeature(role: UserRole, feature: FeatureKey): boolean {
  if (role === "global_admin") {
    return true;
  }
  if (role === "auditor") {
    return AUDITOR_ALLOWED.has(feature);
  }
  if (role === "user") {
    return USER_ALLOWED.has(feature);
  }
  if (role === "inbox_manager") {
    return USER_ALLOWED.has(feature) || feature === "quarantine";
  }
  if (role === "helpdesk") {
    return (
      feature === "overview" ||
      feature === "accounts" ||
      feature === "tracking" ||
      feature === "quarantine" ||
      USER_ALLOWED.has(feature)
    );
  }
  // domain_admin
  return !ADMIN_GLOBAL_ONLY.has(feature);
}

export function useFeatureGate(role: UserRole) {
  return {
    canAccess: (feature: FeatureKey) => canAccessFeature(role, feature),
    isGlobalAdmin: role === "global_admin",
    isDomainAdmin: role === "domain_admin",
    isAuditor: role === "auditor",
  };
}
