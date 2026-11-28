/*
 * MobileDevicesPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, RotateCcw, Smartphone, Trash2 } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

interface DeviceRow {
  readonly id: string;
  readonly account: string;
  readonly device: string;
  readonly device_id?: string;
  readonly sync_key: string;
  readonly wipe_pending: boolean;
  readonly last_sync_at?: string;
}

const MOBILE_DEVICES_ENDPOINT = "/api/v1/admin/mobile-devices";

const INITIAL_DEVICES: DeviceRow[] = [
  {
    id: "dev-1",
    account: "alice@sparkmail.example.com",
    device: "iPhone 16 Pro (EAS 16.1)",
    sync_key: "412",
    wipe_pending: false,
  },
];

export const MobileDevicesPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [devices, setDevices] = useState<DeviceRow[]>(INITIAL_DEVICES);
  const [deviceType, setDeviceType] = useState("iPhone (EAS 16.1)");
  const [userAgent, setUserAgent] = useState("Apple-iPhone16/2204");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchDevicesList = useCallback(async () => {
    const res = await apiFetch<{ devices?: DeviceRow[] }>(
      MOBILE_DEVICES_ENDPOINT,
    );
    return Array.isArray(res.devices) ? res.devices : [];
  }, []);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void fetchDevicesList()
      .then((list) => {
        if (active) setDevices(list);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError
              ? err.message
              : "Failed to load ActiveSync devices",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled, fetchDevicesList]);

  const mutateWipe = async (id: string, action: "wipe" | "cancel_wipe") => {
    setErrorMsg(null);
    setNotice(null);
    const pending = action === "wipe";
    if (!apiEnabled) {
      setDevices((prev) =>
        prev.map((d) => (d.id === id ? { ...d, wipe_pending: pending } : d)),
      );
      setNotice(
        pending
          ? "Device marked for EAS remote wipe."
          : "Remote wipe canceled.",
      );
      return;
    }
    try {
      await apiFetch(MOBILE_DEVICES_ENDPOINT, {
        method: "POST",
        body: JSON.stringify({ action, id }),
      });
      setDevices(await fetchDevicesList());
      setNotice(
        pending
          ? "EAS remote wipe flag armed & audited."
          : "EAS remote wipe flag cleared cleanly.",
      );
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "EAS action failed");
    }
  };

  const deleteDevice = async (id: string) => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setDevices((prev) => prev.filter((d) => d.id !== id));
      return;
    }
    try {
      await apiFetch(`${MOBILE_DEVICES_ENDPOINT}/${id}`, {
        method: "DELETE",
      });
      setDevices(await fetchDevicesList());
      setNotice("Removed EAS device partnership.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to remove device",
      );
    }
  };

  const enrollDevice = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setDevices((prev) => [
        {
          id: `dev-${Date.now()}`,
          account: "postmaster@sparkmail.local",
          device: `${deviceType} (${userAgent})`,
          sync_key: "1",
          wipe_pending: false,
        },
        ...prev,
      ]);
      return;
    }
    try {
      await apiFetch(MOBILE_DEVICES_ENDPOINT, {
        method: "POST",
        body: JSON.stringify({
          action: "register",
          device_type: deviceType.trim(),
          user_agent: userAgent.trim(),
        }),
      });
      setDevices(await fetchDevicesList());
      setNotice("Enrolled EAS 16.1 endpoint cleanly.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to register endpoint",
      );
    }
  };

  const cols: ReadonlyArray<DataColumn<DeviceRow>> = [
    {
      key: "account",
      header: "Mailbox",
      render: (r) => <span className="font-mono text-xs">{r.account}</span>,
    },
    {
      key: "device",
      header: "Client",
      render: (r) => <span className="text-xs">{r.device}</span>,
    },
    {
      key: "sync_key",
      header: "SyncKey",
      render: (r) => <span className="font-mono text-xs">{r.sync_key}</span>,
    },
    {
      key: "wipe_pending",
      header: "Policy",
      render: (r) => (
        <StatusBadge
          label={r.wipe_pending ? "WIPE PENDING" : "Synced"}
          tone={r.wipe_pending ? "error" : "ok"}
        />
      ),
    },
    {
      key: "act",
      header: t("common.actions"),
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {r.wipe_pending ? (
            <button
              type="button"
              onClick={() => void mutateWipe(r.id, "cancel_wipe")}
              className="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2 py-1 text-xs font-medium text-text-secondary hover:text-text-primary"
            >
              <RotateCcw className="h-3 w-3" />
              Cancel Wipe
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void mutateWipe(r.id, "wipe")}
              className="rounded-md border border-status-danger/40 px-2 py-1 text-xs font-medium text-status-danger hover:bg-status-danger/10"
            >
              {t("admin.wipe_device")}
            </button>
          )}
          <button
            type="button"
            onClick={() => void deleteDevice(r.id)}
            aria-label={`Remove ${r.device}`}
            className="inline-flex items-center rounded-md border border-border-subtle p-1 text-text-muted hover:text-status-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.mobile_devices")}
        subtitle="Exchange ActiveSync 16.1 SyncKey Audit & Remote Wipe Governance"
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
      <PanelCard title="Enroll / Register Test EAS Endpoint">
        <form
          onSubmit={(e) => void enrollDevice(e)}
          className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs"
        >
          <input
            type="text"
            value={deviceType}
            onChange={(e) => setDeviceType(e.target.value)}
            aria-label="EAS Device Type"
            placeholder="iPhone / Android / Outlook"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 text-text-primary"
          />
          <input
            type="text"
            value={userAgent}
            onChange={(e) => setUserAgent(e.target.value)}
            aria-label="User-Agent String"
            placeholder="Apple-iPhone16/2204"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 font-mono text-text-primary"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent-primary px-3 py-2 font-semibold text-white hover:bg-accent-hover"
          >
            <Plus className="h-3.5 w-3.5" />
            Enroll Device
          </button>
        </form>
      </PanelCard>
      <PanelCard
        title="Enrolled EAS Mobile Endpoints"
        icon={<Smartphone className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={devices} columns={cols} getRowId={(r) => r.id} />
      </PanelCard>
    </div>
  );
};

export default MobileDevicesPage;
