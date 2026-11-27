import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Smartphone } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

interface DeviceRow {
  readonly id: string;
  readonly account: string;
  readonly device: string;
  readonly sync_key: string;
  readonly wipe_pending: boolean;
}

const INITIAL_DEVICES: DeviceRow[] = [
  {
    id: "dev-1",
    account: "alice@sparkmail.example.com",
    device: "iPhone 16 Pro (EAS 16.1)",
    sync_key: "412",
    wipe_pending: false,
  },
];

export const MobileDevicesPage: React.FC = () => {
  const { t } = useTranslation();
  const [devices, setDevices] = useState(INITIAL_DEVICES);

  const wipeDevice = (id: string) => {
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, wipe_pending: true } : d)),
    );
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
        <button
          type="button"
          onClick={() => wipeDevice(r.id)}
          className="rounded-md border border-status-danger/40 px-2 py-1 text-xs font-medium text-status-danger hover:bg-status-danger/10"
        >
          {t("admin.wipe_device")}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.mobile_devices")}
        subtitle="Exchange ActiveSync 16.1 SyncKey Audit & Remote Wipe Governance"
      />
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
