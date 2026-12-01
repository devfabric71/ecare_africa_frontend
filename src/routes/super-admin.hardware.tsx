import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Cpu, Fingerprint, KeyRound, RefreshCw, Save, Search, School, Users, Wifi, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { SuperAdminLayout } from "@/components/layout/SuperAdminLayout";
import { SuperAdminBreadcrumbs } from "@/components/layout/SuperAdminBreadcrumbs";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/super-admin/hardware")({ component: DirectWanDevicesPage });

type SchoolOption = { id: string; name: string };
type DirectDevice = {
  device_uid: string;
  device_name: string;
  assigned_name: string;
  school_id: string | null;
  school: { id: string; name: string } | null;
  remote_address: string | null;
  firmware_version: string | null;
  last_seen_at: string | null;
  is_online: boolean;
  device_users_count: number;
  biometric_templates_count: number;
  device_capacity: number | null;
  capacity_source: string;
  last_logs_pull_at: string | null;
  last_users_pull_at: string | null;
  last_biometric_backup_at: string | null;
};
type Draft = { schoolId: string; assignedName: string };
type CredentialStatus = { configured: boolean; source: "superadmin" | "environment" | "none" };
type DeviceFilter = "waiting" | "all" | "assigned";
type DeviceHistory = {
  operations: Array<{ id: string; operation: string; from_school_id: string | null; to_school_id: string | null; platform_user_id: string | null; details: any; created_at: string }>;
  backups: Array<{ backup_id: string; device_uid: string; school_id: string; school_name: string; saved_at: string; biometric_template_count: number; users: Array<{ user_id: string; name: string; biometric_methods: string[]; biometric_templates_backed_up: boolean }> }>;
  attendance: Array<Record<string, any>>;
};

function DirectWanDevicesPage() {
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [devices, setDevices] = useState<DirectDevice[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [capacityDrafts, setCapacityDrafts] = useState<Record<string, string>>({});
  const [savingCapacity, setSavingCapacity] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [deviceFilter, setDeviceFilter] = useState<DeviceFilter>("waiting");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [savingName, setSavingName] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");
  const [credentialStatus, setCredentialStatus] = useState<CredentialStatus>({ configured: false, source: "none" });
  const [credentialInput, setCredentialInput] = useState("");
  const [savingCredential, setSavingCredential] = useState(false);
  const [historyDeviceUid, setHistoryDeviceUid] = useState<string | null>(null);
  const [deviceHistory, setDeviceHistory] = useState<DeviceHistory | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [restoringUser, setRestoringUser] = useState<string | null>(null);
  const [restoreTargets, setRestoreTargets] = useState<Record<string, string>>({});

  const load = useCallback(async (quiet = false) => {
    quiet ? setRefreshing(true) : setLoading(true);
    setLoadError("");
    const [schoolResult, deviceResult, credentialResult] = await Promise.allSettled([
        apiRequest<{ data: SchoolOption[] }>("/platform/schools?limit=500", { auth: "platform", returnMeta: true }),
        apiRequest<DirectDevice[]>("/platform/hardware/direct-devices", { auth: "platform" }),
        apiRequest<CredentialStatus>("/platform/hardware/direct-server-credentials", { auth: "platform" }),
    ]);

    if (schoolResult.status === "fulfilled") setSchools(schoolResult.value.data ?? []);
    else if (!quiet) setLoadError((schoolResult.reason as any)?.message || "Could not load schools");

    if (credentialResult.status === "fulfilled") setCredentialStatus(credentialResult.value);
    else if (!quiet) setLoadError(current => current || (credentialResult.reason as any)?.message || "Could not load credential settings");

    if (deviceResult.status === "fulfilled") {
      const discovered = deviceResult.value ?? [];
      setDevices(discovered);
      setCapacityDrafts(previous => {
        const next = { ...previous };
        for (const device of discovered) if (next[device.device_uid] === undefined) next[device.device_uid] = device.device_capacity?.toString() ?? "";
        return next;
      });
      setDrafts(previous => {
        const next = { ...previous };
        for (const device of discovered) {
          if (!next[device.device_uid]) {
            next[device.device_uid] = {
              schoolId: device.school_id ?? "",
              assignedName: device.assigned_name || device.device_name || "FK device",
            };
          }
        }
        return next;
      });
    } else {
      const message = (deviceResult.reason as any)?.message || "Could not reach the FK Device-Server";
      setLoadError(current => current || message);
      if (quiet) toast.error(message);
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  const saveCredential = async (token: string) => {
    setSavingCredential(true);
    try {
      const result = await apiRequest<CredentialStatus>("/platform/hardware/direct-server-credentials", {
        method: "PATCH", auth: "platform", body: JSON.stringify({ token }),
      });
      setCredentialStatus(result);
      setCredentialInput("");
      toast.success(token ? "FK Device-Server credential saved securely" : "Super Admin credential removed");
    } catch (error: any) {
      toast.error(error?.message || "Could not update FK Device-Server credential");
    } finally {
      setSavingCredential(false);
    }
  };

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let active = true;
    let busy = false;
    const refreshStatuses = async () => {
      if (!active || busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const live = await apiRequest<DirectDevice[]>("/platform/hardware/direct-devices/status", { auth: "platform" });
        if (!active || !Array.isArray(live)) return;
        const byUid = new Map(live.map(device => [device.device_uid, device]));
        setDevices(current => current.map(device => {
          const status = byUid.get(device.device_uid);
          return status ? { ...device, is_online: status.is_online, last_seen_at: status.last_seen_at, remote_address: status.remote_address } : device;
        }));
      } catch { /* keep last displayed status if the brief poll fails */ }
      finally { busy = false; }
    };
    void refreshStatuses();
    const timer = window.setInterval(() => void refreshStatuses(), 2_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  // Continue discovering newly connected terminals while the fast status poll only updates known devices.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [load]);
  const visibleDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices
      .filter(device => deviceFilter === "all"
        || (deviceFilter === "waiting" ? !device.school_id : Boolean(device.school_id)))
      .filter(device => !q || [device.device_uid, device.device_name, device.assigned_name, device.school?.name]
        .some(value => String(value || "").toLowerCase().includes(q)))
      .sort((a, b) => Number(!b.school_id) - Number(!a.school_id)
        || Number(b.is_online) - Number(a.is_online)
        || (b.last_seen_at || "").localeCompare(a.last_seen_at || ""));
  }, [devices, search, deviceFilter]);

  const saveAssignment = async (device: DirectDevice) => {
    const draft = drafts[device.device_uid];
    if (!draft?.schoolId) { toast.error("Select a school first"); return; }
    if (!draft.assignedName.trim()) { toast.error("Enter a display name for this device"); return; }
    setSaving(device.device_uid);
    try {
      await apiRequest(`/platform/hardware/direct-devices/${encodeURIComponent(device.device_uid)}/assignment`, {
        method: "PATCH",
        auth: "platform",
        body: JSON.stringify({ school_id: draft.schoolId, assigned_name: draft.assignedName.trim() }),
      });
      toast.success("Device assigned to the school");
      await load(true);
    } catch (error: any) {
      toast.error(error?.message || "Could not assign device");
    } finally {
      setSaving(null);
    }
  };

  const saveDeviceName = async (device: DirectDevice) => {
    const assignedName = drafts[device.device_uid]?.assignedName.trim();
    if (!assignedName) { toast.error("Enter a display name for this device"); return; }
    if (assignedName === device.assigned_name) return;
    setSavingName(device.device_uid);
    try {
      await apiRequest(`/platform/hardware/direct-devices/${encodeURIComponent(device.device_uid)}/name`, {
        method: "PATCH",
        auth: "platform",
        body: JSON.stringify({ assigned_name: assignedName }),
      });
      toast.success("Device name saved");
      await load(true);
    } catch (error: any) {
      toast.error(error?.message || "Could not save device name");
    } finally {
      setSavingName(null);
    }
  };

  const saveDeviceCapacity = async (device: DirectDevice) => {
    const raw = capacityDrafts[device.device_uid]?.trim() ?? "";
    const capacity = raw ? Number(raw) : null;
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 1_000_000)) {
      toast.error("Capacity must be a positive whole number");
      return;
    }
    setSavingCapacity(device.device_uid);
    try {
      await apiRequest(`/platform/hardware/direct-devices/${encodeURIComponent(device.device_uid)}/capacity`, {
        method: "PATCH", auth: "platform", body: JSON.stringify({ device_capacity: capacity }),
      });
      toast.success(capacity === null ? "Automatic device capacity applied when reported" : "Device capacity saved");
      await load(true);
      setCapacityDrafts(current => ({ ...current, [device.device_uid]: capacity?.toString() ?? "" }));
    } catch (error: any) {
      toast.error(error?.message || "Could not save device capacity");
    } finally {
      setSavingCapacity(null);
    }
  };

  const toggleDeviceHistory = async (deviceUid: string) => {
    if (historyDeviceUid === deviceUid) { setHistoryDeviceUid(null); setDeviceHistory(null); return; }
    setHistoryDeviceUid(deviceUid);
    setLoadingHistory(true);
    try {
      setDeviceHistory(await apiRequest<DeviceHistory>(`/platform/hardware/direct-devices/${encodeURIComponent(deviceUid)}/history`, { auth: "platform" }));
    } catch (error: any) {
      toast.error(error?.message || "Could not load device history");
      setDeviceHistory(null);
    } finally { setLoadingHistory(false); }
  };

  const exportAttendanceHistory = () => {
    if (!deviceHistory?.attendance.length) { toast.error("No historical attendance records to export"); return; }
    const columns = ["school_id", "student_name", "student_id", "device_user_id", "device_id", "timestamp", "session", "status"];
    const quote = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const lines = [columns.map(quote).join(","), ...deviceHistory.attendance.map(row => [row.school_id, row.student_name, row.student_id, row.student_device_id, row.device_id, row.timestamp, row.attendance_period, row.status].map(quote).join(","))];
    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = `device-attendance-history-${historyDeviceUid}.csv`; link.click(); URL.revokeObjectURL(url);
  };

  const restoreUser = async (sourceDeviceUid: string, backup: DeviceHistory["backups"][number], user: DeviceHistory["backups"][number]["users"][number]) => {
    const key = `${backup.backup_id}:${user.user_id}`;
    const target = devices.find(device => device.device_uid === restoreTargets[key] && device.school_id === backup.school_id && device.is_online);
    if (!target) { toast.error("Choose an online target device assigned to the backup’s school"); return; }
    setRestoringUser(key);
    try {
      await apiRequest(`/platform/hardware/direct-devices/${encodeURIComponent(sourceDeviceUid)}/restore-user`, {
        method: "POST", auth: "platform", body: JSON.stringify({ target_device_uid: target.device_uid, backup_id: backup.backup_id, user_id: user.user_id }),
      });
      toast.success(`Restored device user ${user.user_id} and verified available biometric methods`);
      setLoadingHistory(true);
      try { setDeviceHistory(await apiRequest<DeviceHistory>(`/platform/hardware/direct-devices/${encodeURIComponent(sourceDeviceUid)}/history`, { auth: "platform" })); }
      finally { setLoadingHistory(false); }
    } catch (error: any) { toast.error(error?.message || "Restore could not be verified"); }
    finally { setRestoringUser(null); }
  };

  const onlineCount = devices.filter(device => device.is_online).length;
  const offlineCount = devices.length - onlineCount;
  const assignedCount = devices.filter(device => Boolean(device.school_id)).length;
  const unassignedCount = devices.length - assignedCount;

  return <SuperAdminLayout
    title="Direct WAN Devices"
    subtitle="Discover FK terminals, set clear names, and assign them to schools"
    breadcrumbs={<SuperAdminBreadcrumbs items={[{ label: "Super Admin", to: "/super-admin" }, { label: "Direct WAN Devices" }]} />}
  >
    <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <Metric label="Registered devices" value={devices.length} icon={<Cpu className="h-4 w-4" />} />
      <Metric label="Online devices" value={onlineCount} icon={<Wifi className="h-4 w-4" />} tone="green" />
      <Metric label="Offline devices" value={offlineCount} icon={<WifiOff className="h-4 w-4" />} tone="amber" />
      <Metric label="Assigned devices" value={assignedCount} icon={<School className="h-4 w-4" />} tone="green" />
      <Metric label="Unassigned devices" value={unassignedCount} icon={<School className="h-4 w-4" />} tone="amber" />
    </div>

    <section className="mb-6 rounded-xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><KeyRound className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold">FK Device-Server authorization</h2>
          <p className="mt-1 text-sm text-muted-foreground">Set the bearer token used by this backend to call the direct device server. The secret is encrypted in the database and never sent back to the browser.</p>
          <p className="mt-2 text-xs font-medium text-muted-foreground">
            {credentialStatus.configured
              ? credentialStatus.source === "superadmin" ? "A Super Admin managed token is active." : "A server environment token is active." 
              : "No token is configured; this works only if the device server allows trusted localhost access without authentication."}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input type="password" autoComplete="new-password" value={credentialInput} onChange={event => setCredentialInput(event.target.value)}
              aria-label="FK Device-Server bearer token" placeholder="Enter a new bearer token" className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30" />
            <button type="button" onClick={() => void saveCredential(credentialInput)} disabled={savingCredential || !credentialInput.trim()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              <Save className="h-4 w-4" />{savingCredential ? "Saving…" : "Save token"}
            </button>
            {credentialStatus.source === "superadmin" && <button type="button" onClick={() => void saveCredential("")} disabled={savingCredential}
              className="h-10 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50">Remove</button>}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">JWT signing secrets remain server-managed in `.env`; they are not exposed or editable here.</p>
        </div>
      </div>
    </section>

    <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
      <label className="relative block w-full sm:max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search ID, device name, or school"
          className="h-10 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/30" />
      </label>
      <button onClick={() => void load(true)} disabled={refreshing || loading}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50">
        <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} /> Refresh
      </button>
    </div>

    <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filter direct devices">
      {([
        ["waiting", `Waiting for assignment (${unassignedCount})`],
        ["all", `All devices (${devices.length})`],
        ["assigned", `Assigned (${assignedCount})`],
      ] as const).map(([filter, label]) => (
        <button key={filter} type="button" onClick={() => setDeviceFilter(filter)}
          aria-pressed={deviceFilter === filter}
          className={cn("rounded-lg border px-3 py-2 text-sm font-semibold transition-colors",
            deviceFilter === filter ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")}>
          {label}
        </button>
      ))}
      <span className="ml-auto text-xs text-muted-foreground">New WAN devices appear automatically; this list refreshes every 15 seconds.</span>
    </div>

    {loadError && <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{loadError}</div>}
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="border-b border-border px-5 py-4">
        <h2 className="font-display text-lg font-bold">FK terminals</h2>
        <p className="mt-1 text-sm text-muted-foreground">The device ID is learned automatically from its WAN connection. Unassigned terminals stay in the waiting list until Super Admin gives each one a distinct name and school.</p>
      </div>
      {loading ? <div className="px-5 py-14 text-center text-sm text-muted-foreground">Loading devices…</div>
        : visibleDevices.length === 0 ? <div className="px-5 py-14 text-center">
          <Cpu className="mx-auto mb-3 h-8 w-8 text-muted-foreground/50" />
          <p className="font-semibold">{search ? "No matching devices" : devices.length === 0 ? "Waiting for a device to come online" : deviceFilter === "waiting" ? "No devices are waiting for assignment" : deviceFilter === "assigned" ? "No devices have been assigned yet" : "No FK terminals discovered yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">This page checks automatically every 15 seconds. A terminal appears after it contacts the direct Device-Server in WAN mode. Confirm the terminal has internet access and is configured with the server public address and port.</p>
        </div> : <div className="divide-y divide-border">
          {visibleDevices.map(device => {
            const draft = drafts[device.device_uid] ?? { schoolId: device.school_id ?? "", assignedName: device.assigned_name || device.device_name };
            const unchanged = draft.schoolId === (device.school_id ?? "") && draft.assignedName.trim() === device.assigned_name;
            return <div key={device.device_uid} className="grid gap-4 px-5 py-5 xl:grid-cols-[minmax(220px,1.1fr)_minmax(210px,1fr)_minmax(220px,1fr)_minmax(220px,1fr)] xl:items-center">
              <div className="min-w-0">
                <div className="flex items-center gap-2"><span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", device.is_online ? "bg-emerald-500" : "bg-slate-300")} /><p className="truncate font-semibold">{device.assigned_name || device.device_name}</p></div>
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{device.device_uid}</p>
                <p className="mt-1 text-xs text-muted-foreground">Terminal name: {device.device_name || "Unknown"}</p>
              </div>
              <div className="text-sm">
                <p className={cn("inline-flex items-center gap-1.5 font-semibold", device.is_online ? "text-emerald-700" : "text-muted-foreground")}>{device.is_online ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}{device.is_online ? "Online" : "Offline"}</p>
                <p className="mt-1 text-xs text-muted-foreground">Last contact: {device.last_seen_at ? new Date(device.last_seen_at).toLocaleString() : "Never seen"}</p>
                <p className="mt-1 break-all text-xs text-muted-foreground">{device.firmware_version || "Firmware not reported"}{device.remote_address ? ` · ${device.remote_address}` : ""}</p>
                <p className="mt-1 text-xs text-muted-foreground">School: {device.school?.name || "Unassigned"}</p>
                <p className="mt-1 text-xs text-muted-foreground">Full log pull: {device.last_logs_pull_at ? new Date(device.last_logs_pull_at).toLocaleString() : "pending first pull"}</p>
                <p className="mt-1 text-xs text-muted-foreground">Users/templates pull: {device.last_users_pull_at ? new Date(device.last_users_pull_at).toLocaleString() : "pending first pull"}</p>
                <p className="mt-1 text-xs text-muted-foreground">Encrypted template backup: {device.last_biometric_backup_at ? new Date(device.last_biometric_backup_at).toLocaleString() : "waiting for first weekly sync"}</p>
              </div>
              <div className="space-y-2 rounded-lg bg-muted/40 p-3 text-sm">
                <p className="flex items-center gap-2"><Users className="h-4 w-4 text-muted-foreground" /><span>{device.device_users_count} stored users</span></p>
                <p className="flex items-center gap-2"><Fingerprint className="h-4 w-4 text-muted-foreground" /><span>{device.biometric_templates_count} biometric templates</span></p>
                {device.device_capacity ? <p className="text-xs text-muted-foreground">{Math.min(100, Math.round(device.device_users_count / device.device_capacity * 100))}% of {device.device_capacity} slots · {device.capacity_source === "device" ? "reported by device" : "set by Super Admin"}</p> : <p className="text-xs text-muted-foreground">Capacity not reported; set it below.</p>}
                <div className="flex gap-2">
                  <input type="number" min={1} max={1000000} value={capacityDrafts[device.device_uid] ?? ""} onChange={event => setCapacityDrafts(current => ({ ...current, [device.device_uid]: event.target.value }))} aria-label={`User capacity for ${device.device_uid}`} placeholder="Set capacity" className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm" />
                  <button onClick={() => void saveDeviceCapacity(device)} disabled={savingCapacity === device.device_uid} className="h-9 rounded-lg border border-border px-3 text-xs font-semibold disabled:opacity-50">{savingCapacity === device.device_uid ? "Saving…" : "Save"}</button>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                <input value={draft.assignedName} maxLength={100} onChange={event => setDrafts(current => ({ ...current, [device.device_uid]: { ...draft, assignedName: event.target.value } }))}
                  aria-label={`Ecareafrica name for ${device.device_uid}`} placeholder="Distinct device name" className="h-9 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30" />
                <button onClick={() => void saveDeviceName(device)} disabled={savingName === device.device_uid || draft.assignedName.trim() === device.assigned_name || !draft.assignedName.trim()}
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45">
                  {savingName === device.device_uid ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save name
                </button>
                <select value={draft.schoolId} onChange={event => setDrafts(current => ({ ...current, [device.device_uid]: { ...draft, schoolId: event.target.value } }))}
                  aria-label={`School for ${device.device_uid}`} className="h-9 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30">
                  <option value="">Choose a school</option>{schools.map(school => <option key={school.id} value={school.id}>{school.name}</option>)}
                </select>
              </div>
              <button onClick={() => void saveAssignment(device)} disabled={saving === device.device_uid || unchanged || !draft.schoolId}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45">
                {saving === device.device_uid ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{device.school ? "Save assignment" : "Assign to school"}
              </button>
              <button type="button" onClick={() => void toggleDeviceHistory(device.device_uid)} className="h-9 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted">{historyDeviceUid === device.device_uid ? "Close history" : "Backups & history"}</button>
              {historyDeviceUid === device.device_uid && <div className="col-span-full rounded-xl border border-border bg-background p-4">
                {loadingHistory ? <p className="text-sm text-muted-foreground">Loading encrypted backups and device history…</p> : deviceHistory ? <div className="space-y-5">
                  <section><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Historical attendance ({deviceHistory.attendance.length})</h3><button onClick={exportAttendanceHistory} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold">Export CSV</button></div><p className="mt-1 text-xs text-muted-foreground">Rows stay associated with the school that originally received them; exports include that school ID.</p><div className="mt-2 max-h-52 overflow-auto text-xs">{deviceHistory.attendance.slice(0, 100).map((row, index) => <div key={row.id ?? index} className="border-t border-border py-1.5">{row.timestamp} · {row.student_name || row.student_id || "Unknown user"} · {row.attendance_period || "Unscheduled"} · {row.status || "—"} · school {row.school_id}</div>)}</div></section>
                  <section><h3 className="font-semibold">Device assignment and restore history</h3>{deviceHistory.operations.length ? <div className="mt-2 space-y-1 text-xs">{deviceHistory.operations.map(operation => <p key={operation.id} className="border-t border-border py-1.5">{new Date(operation.created_at).toLocaleString()} · {operation.operation} · school {operation.from_school_id ?? "—"} → {operation.to_school_id ?? "—"} · admin {operation.platform_user_id ?? "—"}</p>)}</div> : <p className="mt-1 text-xs text-muted-foreground">No assignment or restore operations have been recorded yet.</p>}</section>
                  <section><h3 className="font-semibold">Encrypted user and biometric snapshots ({deviceHistory.backups.length})</h3>{deviceHistory.backups.length ? <div className="mt-2 space-y-3">{deviceHistory.backups.map(backup => <div key={`${backup.backup_id}:${backup.school_id}`} className="rounded-lg border border-border p-3"><p className="text-xs font-semibold">{new Date(backup.saved_at).toLocaleString()} · {backup.school_name} · {backup.biometric_template_count} templates</p><div className="mt-2 space-y-2">{backup.users.map(user => { const userKey = `${backup.backup_id}:${user.user_id}`; const targets = devices.filter(candidate => candidate.school_id === backup.school_id && candidate.is_online); return <div key={user.user_id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs"><span><strong>{user.user_id}</strong> · {user.name || "Unnamed"} · methods: {user.biometric_methods.join(", ") || "none"} · templates: {user.biometric_templates_backed_up ? "backed up" : "not available"}</span><div className="flex gap-2"><select value={restoreTargets[userKey] ?? ""} onChange={event => setRestoreTargets(current => ({ ...current, [userKey]: event.target.value }))} aria-label={`Restore target for user ${user.user_id}`} className="h-8 rounded border border-border bg-background px-2"><option value="">Choose online school device</option>{targets.map(target => <option key={target.device_uid} value={target.device_uid}>{target.assigned_name} · {target.device_uid}</option>)}</select><button disabled={(!user.biometric_templates_backed_up && user.biometric_methods.length > 0) || restoringUser === userKey} onClick={() => void restoreUser(device.device_uid, backup, user)} className="rounded-lg border border-border px-2 py-1 font-semibold disabled:opacity-45">{restoringUser === userKey ? "Restoring…" : "Restore user"}</button></div></div>; })}</div></div>)}</div> : <p className="mt-1 text-xs text-muted-foreground">No retained snapshots found for this device.</p>}</section>
                </div> : <p className="text-sm text-muted-foreground">No history is available.</p>}
              </div>}
            </div>;
          })}
        </div>}
    </div>
  </SuperAdminLayout>;
}

function Metric({ label, value, icon, tone = "blue" }: { label: string; value: number; icon: ReactNode; tone?: "blue" | "green" | "amber" }) {
  const styles = tone === "green" ? "bg-emerald-50 text-emerald-700" : tone === "amber" ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700";
  return <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-4"><div className={cn("grid h-10 w-10 place-items-center rounded-lg", styles)}>{icon}</div><div><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-bold">{value}</p></div></div>;
}
