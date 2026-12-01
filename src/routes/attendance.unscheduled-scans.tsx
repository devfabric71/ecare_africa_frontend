import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { fetchDeviceLogs } from "@/lib/device-logs-api";
import type { DeviceLog } from "@/lib/device-logs-types";
import { apiRequest } from "@/lib/api";
import { exportToExcel } from "@/lib/exportExcel";
import { localDateInputValue } from "@/lib/dateInput";

export const Route = createFileRoute("/attendance/unscheduled-scans")({ component: UnscheduledScansPage });

type Device = { id: string; name: string };

function UnscheduledScansPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [startDate, setStartDate] = useState(localDateInputValue());
  const [endDate, setEndDate] = useState(localDateInputValue());
  const [search, setSearch] = useState("");
  const [logs, setLogs] = useState<DeviceLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void apiRequest<any>("/devices?limit=500", { auth: "school" })
      .then(result => setDevices((Array.isArray(result) ? result : result?.data ?? []).map((device: any) => ({ id: String(device.id), name: device.name }))))
      .catch(error => toast.error(error?.message ?? "Could not load devices"));
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const collected: DeviceLog[] = [];
      let page = 1;
      let pages = 1;
      do {
        const response = await fetchDeviceLogs({ page, limit: 200, startDate, endDate, deviceId: deviceId || undefined, status: "not_scheduled" });
        collected.push(...response.data);
        pages = response.meta.totalPages;
        page += 1;
      } while (page <= pages && page <= 51);
      setLogs(collected.filter(log => ["not scheduled", "not_scheduled"].includes(log.status.toLowerCase())));
    } catch (error: any) {
      if (!quiet) toast.error(error?.message ?? "Could not load out-of-session scans");
    } finally { if (!quiet) setLoading(false); }
  }, [startDate, endDate, deviceId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let busy = false;
    const timer = window.setInterval(() => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      void load(true).finally(() => { busy = false; });
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return logs.filter(log => !needle || [log.studentName, log.studentId, log.className, log.deviceId, log.statusLabel]
      .some(value => String(value ?? "").toLowerCase().includes(needle)));
  }, [logs, search]);

  const exportRows = async () => {
    try {
      await exportToExcel(`unscheduled-device-scans-${startDate}-to-${endDate}.xlsx`, "Unscheduled Scans", [
        { header: "Student", key: "name", width: 26 }, { header: "Student ID", key: "student", width: 16 },
        { header: "Class", key: "class", width: 18 }, { header: "Device", key: "device", width: 20 },
        { header: "Scan time", key: "time", width: 22 }, { header: "Reason", key: "reason", width: 38 },
      ], filtered.map(log => ({ name: log.studentName, student: log.studentId, class: log.className, device: log.deviceId, time: log.timestamp, reason: log.statusLabel || "Outside configured attendance windows" })), `Unscheduled scans ${startDate} to ${endDate}`);
      toast.success("Unscheduled scans exported");
    } catch (error: any) { toast.error(error?.message ?? "Export failed"); }
  };

  return <div className="space-y-4">
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-bold">Scans outside configured sessions</h2>
      <p className="mt-1 text-sm text-muted-foreground">These raw device scans are retained for audit but are excluded from configured-session attendance. A scan appears here when no unique configured session window matches, including overlapping windows.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-muted-foreground">Device<select value={deviceId} onChange={event => setDeviceId(event.target.value)} className="mt-1 block h-9 min-w-48 rounded-md border border-border bg-background px-3 text-sm"><option value="">All devices</option>{devices.map(device => <option key={device.id} value={device.id}>{device.name}</option>)}</select></label>
        <label className="text-xs font-semibold text-muted-foreground">From<input type="date" value={startDate} onChange={event => setStartDate(event.target.value)} className="mt-1 block h-9 rounded-md border border-border bg-background px-3 text-sm" /></label>
        <label className="text-xs font-semibold text-muted-foreground">To<input type="date" min={startDate} value={endDate} onChange={event => setEndDate(event.target.value)} className="mt-1 block h-9 rounded-md border border-border bg-background px-3 text-sm" /></label>
        <label className="relative min-w-52 flex-1 text-xs font-semibold text-muted-foreground">Search<Search className="pointer-events-none absolute bottom-2 left-3 h-4 w-4" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Student, ID, class…" className="mt-1 block h-9 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm" /></label>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-semibold disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Refresh</button>
        <button type="button" onClick={() => void exportRows()} disabled={!filtered.length} className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Download className="h-4 w-4" />Export range</button>
      </div>
    </section>
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="border-b border-border px-5 py-3 text-sm font-semibold">{loading ? "Loading scans…" : `${filtered.length} out-of-session scans`}</div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground"><tr>{["Student", "Class", "Device", "Time scanned", "Reason"].map(item => <th key={item} className="px-4 py-3">{item}</th>)}</tr></thead><tbody>
        {filtered.map(log => <tr key={log.id} className="border-t border-border"><td className="px-4 py-2.5"><div className="font-medium">{log.studentName || "Unknown student"}</div><div className="text-xs text-muted-foreground">{log.studentId}</div></td><td className="px-4 py-2.5">{log.className || log.section || "—"}</td><td className="px-4 py-2.5">{devices.find(device => device.id === log.deviceId)?.name || log.deviceId || "—"}</td><td className="px-4 py-2.5">{log.timestamp ? new Date(log.timestamp).toLocaleString() : "—"}</td><td className="px-4 py-2.5">{log.statusLabel || "Outside configured attendance windows"}</td></tr>)}
        {!loading && filtered.length === 0 && <tr><td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">No out-of-session scans in this date range.</td></tr>}
      </tbody></table></div>
    </section>
  </div>;
}
