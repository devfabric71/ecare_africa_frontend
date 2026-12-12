/**
 * Staff Attendance panel — shared by School Admin (/attendance/staff-attendance),
 * DOD (/dod/staff-attendance) and DOS (/dos/staff-attendance).
 *
 * Mirrors the student device attendance page: daily register built from
 * device scans + time windows, raw scan logs, a date-range summary, and
 * (school admin only) window and device-ID settings. Biometric devices are
 * connected on the server later; until then staff can be marked manually.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Download, RefreshCw, Plus, Trash2, Save, Fingerprint, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui-kit/Avatar";
import { StatCard } from "@/components/ui-kit/StatCard";
import { Skeleton } from "@/components/ui/skeleton";
import { localDateInputValue } from "@/lib/dateInput";
import { exportToExcel } from "@/lib/exportExcel";
import { isSchoolAdminRole } from "@/lib/schoolAuth";
import {
  STAFF_ROLE_OPTIONS,
  STAFF_STATUS_LABELS,
  bulkMarkStaffAttendance,
  clearStaffAttendanceMark,
  fetchDailyStaffAttendance,
  fetchStaffAttendanceSummary,
  fetchStaffDeviceIds,
  fetchStaffScanLogs,
  fetchStaffWindows,
  formatStaffRole,
  markStaffAttendance,
  recordStaffDeviceEvent,
  saveStaffDeviceId,
  saveStaffWindows,
  type DailyStaffAttendance,
  type DailyStaffRow,
  type DailyStaffStatus,
  type StaffAttendanceStatus,
  type StaffAttendanceSummary,
  type StaffIdentity,
  type StaffScanLog,
  type StaffWindow,
} from "@/lib/staffAttendanceApi";

type Tab = "register" | "logs" | "summary" | "settings";

const MARKABLE: StaffAttendanceStatus[] = ["present", "late", "absent", "excused", "on_leave"];

const inputCls = "h-9 rounded-md border border-border bg-background px-3 text-sm";
const labelCls = "text-xs font-semibold text-muted-foreground mb-1 block";
const btnCls =
  "h-9 inline-flex items-center gap-1.5 rounded-md border border-border px-3 text-sm font-semibold hover:bg-muted disabled:opacity-50";
const primaryBtnCls =
  "h-9 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50";

const errorMessage = (error: unknown, fallback: string) =>
  (error as { message?: string })?.message || fallback;

const formatTime = (value?: string | null) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
};

const formatDateTime = (value?: string | null) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : `${d.toLocaleDateString([], { day: "2-digit", month: "short" })} ${formatTime(value)}`;
};

const statusBadge = (status: DailyStaffStatus) => {
  switch (status) {
    case "present":
      return "bg-success/15 text-success";
    case "late":
      return "bg-amber-100 text-amber-700";
    case "absent":
      return "bg-destructive/15 text-destructive";
    case "excused":
      return "bg-blue-100 text-blue-700";
    case "on_leave":
      return "bg-violet-100 text-violet-700";
    default:
      return "bg-muted text-muted-foreground";
  }
};

const firstOfMonth = () => {
  const d = new Date();
  return localDateInputValue(new Date(d.getFullYear(), d.getMonth(), 1));
};

export function StaffAttendancePanel() {
  const isAdmin = isSchoolAdminRole();
  const [tab, setTab] = useState<Tab>("register");
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "register", label: "Daily Register" },
    { id: "logs", label: "Scan Logs" },
    { id: "summary", label: "Summary" },
    ...(isAdmin ? [{ id: "settings" as Tab, label: "Settings" }] : []),
  ];

  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Staff attendance views">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold ${tab === t.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "register" && <DailyRegister />}
      {tab === "logs" && <ScanLogs />}
      {tab === "summary" && <SummaryReport />}
      {tab === "settings" && isAdmin && <SettingsTab />}
    </div>
  );
}

/* ───────────────────────── Daily register ───────────────────────── */

function useDebounced(value: string, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value.trim()), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

function DailyRegister() {
  const [date, setDate] = useState(localDateInputValue());
  const [role, setRole] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | DailyStaffStatus>("all");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [data, setData] = useState<DailyStaffAttendance | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<DailyStaffRow | null>(null);
  const [bulkStatus, setBulkStatus] = useState<StaffAttendanceStatus>("present");
  const [savingBulk, setSavingBulk] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fetchDailyStaffAttendance({ date, role, search: debouncedSearch }));
    } catch (error) {
      toast.error(errorMessage(error, "Could not load staff attendance"));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [date, role, debouncedSearch]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    setSelected(new Set());
  }, [date, role, debouncedSearch]);

  const rows = useMemo(
    () => (data?.rows ?? []).filter((r) => statusFilter === "all" || r.status === statusFilter),
    [data, statusFilter],
  );
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.staff_user_id));

  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.staff_user_id)));
  const toggleOne = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const applyBulk = async () => {
    if (!selected.size) return;
    setSavingBulk(true);
    try {
      await bulkMarkStaffAttendance({
        date,
        records: [...selected].map((staff_user_id) => ({ staff_user_id, status: bulkStatus })),
      });
      toast.success(
        `Marked ${selected.size} staff as ${STAFF_STATUS_LABELS[bulkStatus].toLowerCase()}`,
      );
      setSelected(new Set());
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "Could not save attendance"));
    } finally {
      setSavingBulk(false);
    }
  };

  const exportRows = () =>
    exportToExcel(
      `staff-attendance-${date}.xlsx`,
      "Staff Attendance",
      [
        { header: "Name", key: "name", width: 28 },
        { header: "Role", key: "role", width: 20 },
        { header: "Department", key: "department", width: 18 },
        { header: "Status", key: "status", width: 14 },
        { header: "Check-in", key: "check_in", width: 12 },
        { header: "Check-out", key: "check_out", width: 12 },
        { header: "Method", key: "method", width: 16 },
        { header: "Reason", key: "reason", width: 30 },
      ],
      rows.map((r) => ({
        name: r.name,
        role: formatStaffRole(r.role),
        department: r.department ?? "",
        status: STAFF_STATUS_LABELS[r.status],
        check_in: formatTime(r.check_in_at),
        check_out: formatTime(r.check_out_at),
        method: r.method ?? "",
        reason: r.reason ?? "",
      })),
      `Staff attendance — ${date}`,
    );

  const s = data?.summary;

  return (
    <>
      <div className="rounded-xl border border-border bg-card p-4 shadow-sm mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className={labelCls}>Date</label>
            <input
              type="date"
              value={date}
              max={localDateInputValue()}
              onChange={(e) => setDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Staff type</label>
            <select value={role} onChange={(e) => setRole(e.target.value)} className={inputCls}>
              {STAFF_ROLE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className={inputCls}
            >
              <option value="all">All statuses</option>
              {(Object.keys(STAFF_STATUS_LABELS) as DailyStaffStatus[]).map((k) => (
                <option key={k} value={k}>
                  {STAFF_STATUS_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="relative flex-1 min-w-52">
            <label className={labelCls}>Search</label>
            <Search className="pointer-events-none absolute left-3 bottom-2.5 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, email, phone, device ID…"
              className={`${inputCls} w-full pl-9`}
            />
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className={btnCls}
            aria-label="Reload"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => void exportRows()}
            disabled={!rows.length}
            className={btnCls}
          >
            <Download className="h-4 w-4" /> Export
          </button>
        </div>
      </div>

      {data?.holiday && (
        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          {data.date} is a school holiday ({data.holiday}). Staff without scans are shown as
          Holiday.
        </div>
      )}
      {data && !data.holiday && data.weekend && (
        <div className="mb-4 rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          Weekend: staff without scans are shown as Not scanned and are not counted as absent.
        </div>
      )}
      {data && !data.holiday && !data.weekend && data.pending && (
        <div className="mb-4 rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          Staff check-in is still open for this day. Staff without scans show as Not scanned and
          become Absent once the last staff window closes.
        </div>
      )}
      {data && !data.windows_configured && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          No staff time windows are configured yet, so any device check-in counts as Present.
          {isSchoolAdminRole()
            ? " Set on-time and late windows in the Settings tab."
            : " Ask the school admin to set them."}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
        {loading && !data ? (
          Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-24" />)
        ) : (
          <>
            <StatCard label="Total staff" value={s?.total ?? 0} tone="primary" compact />
            <StatCard label="Present" value={s?.present ?? 0} tone="success" compact />
            <StatCard label="Late" value={s?.late ?? 0} tone="warning" compact />
            <StatCard label="Absent" value={s?.absent ?? 0} tone="destructive" compact />
            <StatCard label="Excused" value={s?.excused ?? 0} tone="secondary" compact />
            <StatCard label="On leave" value={s?.on_leave ?? 0} tone="secondary" compact />
          </>
        )}
      </div>

      {selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
          <span className="font-semibold">{selected.size} selected</span>
          <span className="text-muted-foreground">Mark as</span>
          <select
            value={bulkStatus}
            onChange={(e) => setBulkStatus(e.target.value as StaffAttendanceStatus)}
            className={inputCls}
          >
            {MARKABLE.map((st) => (
              <option key={st} value={st}>
                {STAFF_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void applyBulk()}
            disabled={savingBulk}
            className={primaryBtnCls}
          >
            {savingBulk ? "Saving…" : "Apply"}
          </button>
          <button type="button" onClick={() => setSelected(new Set())} className={btnCls}>
            Clear
          </button>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-border">
          <span className="font-semibold text-sm">Staff register</span>
          {!loading && (
            <span className="ml-2 text-xs text-muted-foreground">
              {rows.length} staff · {date}
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left w-10">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label="Select all staff"
                  />
                </th>
                {["Staff", "Role", "Check-in", "Check-out", "Method", "Status", "Reason", ""].map(
                  (h, i) => (
                    <th key={`${h}-${i}`} className="px-4 py-3 text-left whitespace-nowrap">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                    <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2" />
                    Loading staff attendance…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                    No staff match these filters.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.staff_user_id} className="border-t border-border hover:bg-muted/20">
                    <td className="px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={selected.has(r.staff_user_id)}
                        onChange={() => toggleOne(r.staff_user_id)}
                        aria-label={`Select ${r.name}`}
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5 min-w-44">
                        <Avatar name={r.name} src={r.avatar_url} size="sm" />
                        <div className="min-w-0">
                          <div className="font-medium truncate">{r.name}</div>
                          <div className="text-xs text-muted-foreground truncate">
                            {r.staff_number || r.email || r.phone || "—"}
                            {r.device_user_id ? ` · Device ${r.device_user_id}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {formatStaffRole(r.role)}
                      {r.department && (
                        <div className="text-xs text-muted-foreground">{r.department}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{formatTime(r.check_in_at)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{formatTime(r.check_out_at)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs">{r.method ?? "—"}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadge(r.status)}`}
                      >
                        {STAFF_STATUS_LABELS[r.status]}
                      </span>
                      {r.source === "manual" && (
                        <span className="ml-1.5 text-[11px] text-muted-foreground">manual</span>
                      )}
                      {r.status_label && r.source !== "manual" && (
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          {r.status_label}
                        </div>
                      )}
                    </td>
                    <td
                      className="px-4 py-2.5 text-xs text-muted-foreground max-w-56 truncate"
                      title={r.reason ?? ""}
                    >
                      {r.reason ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setEditing(r)}
                        className="rounded-md border border-border px-2.5 py-1 text-xs font-semibold hover:bg-muted"
                      >
                        Mark
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <MarkDialog
          row={editing}
          date={date}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </>
  );
}

function MarkDialog({
  row,
  date,
  onClose,
  onSaved,
}: {
  row: DailyStaffRow;
  date: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const initial = MARKABLE.includes(row.status as StaffAttendanceStatus)
    ? (row.status as StaffAttendanceStatus)
    : "present";
  const [status, setStatus] = useState<StaffAttendanceStatus>(initial);
  const [reason, setReason] = useState(row.reason ?? "");
  const [saving, setSaving] = useState(false);
  const needsReason = status === "excused" || status === "on_leave";

  const save = async () => {
    if (needsReason && !reason.trim()) {
      toast.error("Add a reason for excused or on-leave staff");
      return;
    }
    setSaving(true);
    try {
      await markStaffAttendance({
        staff_user_id: row.staff_user_id,
        date,
        status,
        reason: reason.trim() || null,
      });
      toast.success(`${row.name} marked ${STAFF_STATUS_LABELS[status].toLowerCase()}`);
      onSaved();
    } catch (error) {
      toast.error(errorMessage(error, "Could not save attendance"));
    } finally {
      setSaving(false);
    }
  };

  const clear = async () => {
    setSaving(true);
    try {
      await clearStaffAttendanceMark({ staff_user_id: row.staff_user_id, date });
      toast.success("Manual mark removed");
      onSaved();
    } catch (error) {
      toast.error(errorMessage(error, "Could not remove the mark"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Mark ${row.name}`}
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display font-bold">Mark attendance</h3>
            <p className="text-sm text-muted-foreground">
              {row.name} · {date}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 hover:bg-muted"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {(row.check_in_at || row.check_out_at) && (
          <p className="mb-3 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            Device: check-in {formatTime(row.check_in_at)} · check-out{" "}
            {formatTime(row.check_out_at)}
          </p>
        )}
        <div className="mb-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
          {MARKABLE.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatus(st)}
              aria-pressed={status === st}
              className={`rounded-md border px-3 py-2 text-sm font-semibold ${status === st ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}
            >
              {STAFF_STATUS_LABELS[st]}
            </button>
          ))}
        </div>
        <label className={labelCls}>Reason {needsReason ? "(required)" : "(optional)"}</label>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder="e.g. Sick leave, official duty, workshop…"
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          {row.source === "manual" ? (
            <button type="button" onClick={() => void clear()} disabled={saving} className={btnCls}>
              Remove manual mark
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={btnCls}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className={primaryBtnCls}
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Scan logs ───────────────────────── */

const PAGE_SIZE = 50;

function ScanLogs() {
  const today = localDateInputValue();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [method, setMethod] = useState("all");
  const [direction, setDirection] = useState("all");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [page, setPage] = useState(1);
  const [logs, setLogs] = useState<StaffScanLog[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setPage(1);
  }, [startDate, endDate, method, direction, debouncedSearch]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchStaffScanLogs({
        page,
        limit: PAGE_SIZE,
        startDate,
        endDate,
        method,
        direction,
        search: debouncedSearch,
      });
      setLogs(res.data);
      setTotal(res.meta.total);
      setTotalPages(res.meta.totalPages);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load staff scans"));
    } finally {
      setLoading(false);
    }
  }, [page, startDate, endDate, method, direction, debouncedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <div className="rounded-xl border border-border bg-card p-4 shadow-sm mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className={labelCls}>From</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>To</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Method</label>
            <select value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls}>
              <option value="all">All methods</option>
              <option value="finger">Fingerprint</option>
              <option value="face">Face recognition</option>
              <option value="card">Card</option>
              <option value="manual">Manual</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Direction</label>
            <select
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
              className={inputCls}
            >
              <option value="all">In and out</option>
              <option value="in">Check-in</option>
              <option value="out">Check-out</option>
            </select>
          </div>
          <div className="relative flex-1 min-w-52">
            <label className={labelCls}>Search</label>
            <Search className="pointer-events-none absolute left-3 bottom-2.5 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Staff name, device user ID…"
              className={`${inputCls} w-full pl-9`}
            />
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className={btnCls}
            aria-label="Reload"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-border">
          <span className="font-semibold text-sm">Staff device scans</span>
          {!loading && (
            <span className="ml-2 text-xs text-muted-foreground">
              {total} scan{total === 1 ? "" : "s"}
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                {["Time", "Staff", "Role", "Direction", "Method", "Classification", "Device"].map(
                  (h) => (
                    <th key={h} className="px-4 py-3 text-left whitespace-nowrap">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2" />
                    Loading scans…
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                    <Fingerprint className="h-6 w-6 mx-auto mb-2 opacity-60" />
                    No staff scans in this period. Scans appear here once staff devices are
                    connected on the server.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="border-t border-border hover:bg-muted/20">
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium">{log.staff_name}</div>
                      <div className="text-xs text-muted-foreground">
                        {log.staff_device_id ? `Device ID ${log.staff_device_id}` : "—"}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {log.staff_role ? formatStaffRole(log.staff_role) : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${log.direction === "Out" ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}
                      >
                        {log.direction === "Out" ? "Check-out" : "Check-in"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs">{log.method}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs">
                      {log.status && log.status !== "check_out" ? (
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${statusBadge(log.status as DailyStaffStatus)}`}
                        >
                          {STAFF_STATUS_LABELS[log.status as DailyStaffStatus] ?? log.status}
                        </span>
                      ) : (
                        "—"
                      )}
                      {log.status_label && (
                        <span className="ml-1.5 text-muted-foreground">{log.status_label}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs text-muted-foreground">
                      {log.device_id}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3 text-sm">
            <span className="text-muted-foreground">
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => p - 1)}
                className={btnCls}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
                className={btnCls}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

/* ───────────────────────── Summary ───────────────────────── */

function SummaryReport() {
  const [startDate, setStartDate] = useState(firstOfMonth());
  const [endDate, setEndDate] = useState(localDateInputValue());
  const [role, setRole] = useState("all");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [data, setData] = useState<StaffAttendanceSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!startDate || !endDate || startDate > endDate) return;
    setLoading(true);
    try {
      setData(
        await fetchStaffAttendanceSummary({ startDate, endDate, role, search: debouncedSearch }),
      );
    } catch (error) {
      toast.error(errorMessage(error, "Could not load the summary"));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, role, debouncedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportRows = () =>
    data &&
    exportToExcel(
      `staff-attendance-summary-${startDate}-to-${endDate}.xlsx`,
      "Summary",
      [
        { header: "Name", key: "name", width: 28 },
        { header: "Role", key: "role", width: 20 },
        { header: "Present", key: "present", width: 10 },
        { header: "Late", key: "late", width: 10 },
        { header: "Absent", key: "absent", width: 10 },
        { header: "Excused", key: "excused", width: 10 },
        { header: "On leave", key: "on_leave", width: 10 },
        { header: "Working days", key: "working_days", width: 14 },
        { header: "Attendance %", key: "rate", width: 14 },
      ],
      data.rows.map((r) => ({
        name: r.name,
        role: formatStaffRole(r.role),
        present: r.present,
        late: r.late,
        absent: r.absent,
        excused: r.excused,
        on_leave: r.on_leave,
        working_days: r.working_days,
        rate: r.attendance_rate ?? "",
      })),
      `Staff attendance summary — ${startDate} to ${endDate}`,
    );

  const t = data?.totals;

  return (
    <>
      <div className="rounded-xl border border-border bg-card p-4 shadow-sm mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className={labelCls}>From</label>
            <input
              type="date"
              value={startDate}
              max={endDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>To</label>
            <input
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Staff type</label>
            <select value={role} onChange={(e) => setRole(e.target.value)} className={inputCls}>
              {STAFF_ROLE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="relative flex-1 min-w-52">
            <label className={labelCls}>Search</label>
            <Search className="pointer-events-none absolute left-3 bottom-2.5 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Staff name…"
              className={`${inputCls} w-full pl-9`}
            />
          </div>
          <button
            type="button"
            onClick={() => void exportRows()}
            disabled={!data?.rows.length}
            className={btnCls}
          >
            <Download className="h-4 w-4" /> Export
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
        {loading && !data ? (
          Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-24" />)
        ) : (
          <>
            <StatCard label="Working days" value={data?.working_days ?? 0} tone="primary" compact />
            <StatCard
              label="Avg attendance"
              value={t?.average_rate != null ? `${t.average_rate}%` : "—"}
              tone="success"
              compact
            />
            <StatCard label="Present days" value={t?.present ?? 0} tone="success" compact />
            <StatCard label="Late days" value={t?.late ?? 0} tone="warning" compact />
            <StatCard label="Absent days" value={t?.absent ?? 0} tone="destructive" compact />
            <StatCard
              label="Excused / leave"
              value={(t?.excused ?? 0) + (t?.on_leave ?? 0)}
              tone="secondary"
              compact
            />
          </>
        )}
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-border">
          <span className="font-semibold text-sm">Per-staff summary</span>
          {data && (
            <span className="ml-2 text-xs text-muted-foreground">
              {data.rows.length} staff · {startDate} to {endDate} · weekends and holidays excluded
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                {[
                  "Staff",
                  "Role",
                  "Present",
                  "Late",
                  "Absent",
                  "Excused",
                  "On leave",
                  "Attendance",
                ].map((h) => (
                  <th key={h} className="px-4 py-3 text-left whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                    <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2" />
                    Loading summary…
                  </td>
                </tr>
              ) : !data?.rows.length ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                    No staff match these filters.
                  </td>
                </tr>
              ) : (
                data.rows.map((r) => (
                  <tr key={r.staff_user_id} className="border-t border-border hover:bg-muted/20">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5 min-w-40">
                        <Avatar name={r.name} src={r.avatar_url} size="sm" />
                        <span className="font-medium">{r.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{formatStaffRole(r.role)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.present}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.late}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.absent}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.excused}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.on_leave}</td>
                    <td className="px-4 py-2.5">
                      {r.attendance_rate == null ? (
                        "—"
                      ) : (
                        <div className="flex items-center gap-2 min-w-32">
                          <div className="h-2 flex-1 rounded-full bg-muted overflow-hidden">
                            <div
                              className={`h-full rounded-full ${r.attendance_rate >= 90 ? "bg-success" : r.attendance_rate >= 75 ? "bg-amber-500" : "bg-destructive"}`}
                              style={{ width: `${r.attendance_rate}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold tabular-nums w-12 text-right">
                            {r.attendance_rate}%
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/* ───────────────────────── Settings (school admin) ───────────────────────── */

const DEFAULT_WINDOWS: StaffWindow[] = [
  { label: "On time", start_time: "06:30", end_time: "08:00", grace_minutes: 0, is_active: true },
  { label: "Late", start_time: "08:00", end_time: "12:00", grace_minutes: 0, is_active: true },
];

function SettingsTab() {
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <WindowsEditor />
      <DeviceIdsEditor />
    </div>
  );
}

function WindowsEditor() {
  const [windows, setWindows] = useState<StaffWindow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchStaffWindows()
      .then((rows) => setWindows(rows.length ? rows : DEFAULT_WINDOWS))
      .catch((error) => toast.error(errorMessage(error, "Could not load staff windows")))
      .finally(() => setLoading(false));
  }, []);

  const update = (index: number, patch: Partial<StaffWindow>) =>
    setWindows((cur) => cur.map((w, i) => (i === index ? { ...w, ...patch } : w)));

  const save = async () => {
    setSaving(true);
    try {
      setWindows(await saveStaffWindows(windows));
      toast.success("Staff time windows saved");
    } catch (error) {
      toast.error(errorMessage(error, "Could not save windows"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <h3 className="font-display font-bold">Staff time windows</h3>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">
        These use the same rules as student device sessions. A staff member's first check-in decides
        the day: in an "On time" window counts as present, in a window labelled "Late" (or during
        grace minutes) counts as late, and after all windows counts as late.
      </p>
      {loading ? (
        <Skeleton className="h-32" />
      ) : (
        <div className="space-y-2">
          {windows.map((w, i) => (
            <div
              key={i}
              className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-3"
            >
              <div className="flex-1 min-w-32">
                <label className={labelCls}>Label</label>
                <input
                  value={w.label}
                  onChange={(e) => update(i, { label: e.target.value })}
                  className={`${inputCls} w-full`}
                  maxLength={100}
                />
              </div>
              <div>
                <label className={labelCls}>Start</label>
                <input
                  type="time"
                  value={w.start_time}
                  onChange={(e) => update(i, { start_time: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>End</label>
                <input
                  type="time"
                  value={w.end_time}
                  onChange={(e) => update(i, { end_time: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Grace (min)</label>
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={w.grace_minutes}
                  onChange={(e) => update(i, { grace_minutes: Number(e.target.value) })}
                  className={`${inputCls} w-24`}
                />
              </div>
              <label className="flex h-9 items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={w.is_active}
                  onChange={(e) => update(i, { is_active: e.target.checked })}
                />{" "}
                Active
              </label>
              <button
                type="button"
                onClick={() => setWindows((cur) => cur.filter((_, j) => j !== i))}
                className={btnCls}
                aria-label={`Remove ${w.label || "window"}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          {!windows.length && (
            <p className="text-sm text-muted-foreground">
              No windows. Any check-in will count as present.
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() =>
                setWindows((cur) => [
                  ...cur,
                  {
                    label: "",
                    start_time: "08:00",
                    end_time: "09:00",
                    grace_minutes: 0,
                    is_active: true,
                  },
                ])
              }
              className={btnCls}
            >
              <Plus className="h-4 w-4" /> Add window
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className={primaryBtnCls}
            >
              <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save windows"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function DeviceIdsEditor() {
  const [staff, setStaff] = useState<StaffIdentity[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [testUserId, setTestUserId] = useState("");
  const [testDirection, setTestDirection] = useState<"in" | "out">("in");
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchStaffDeviceIds();
      setStaff(rows);
      setDrafts(Object.fromEntries(rows.map((r) => [r.staff_user_id, r.device_user_id ?? ""])));
    } catch (error) {
      toast.error(errorMessage(error, "Could not load staff"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term
      ? staff.filter((s) =>
          `${s.name} ${s.role} ${s.device_user_id ?? ""}`.toLowerCase().includes(term),
        )
      : staff;
  }, [staff, search]);

  const save = async (row: StaffIdentity) => {
    setSavingId(row.staff_user_id);
    try {
      const value = (drafts[row.staff_user_id] ?? "").trim();
      const saved = await saveStaffDeviceId(row.staff_user_id, value || null);
      setStaff((cur) =>
        cur.map((s) =>
          s.staff_user_id === row.staff_user_id
            ? { ...s, device_user_id: saved.device_user_id }
            : s,
        ),
      );
      toast.success(
        value ? `Device ID ${value} linked to ${row.name}` : `Device ID removed for ${row.name}`,
      );
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the device ID"));
    } finally {
      setSavingId(null);
    }
  };

  const testScan = async () => {
    if (!testUserId.trim()) return;
    setTesting(true);
    try {
      await recordStaffDeviceEvent({
        device_user_id: testUserId.trim(),
        device_id: "manual",
        method: "manual",
        direction: testDirection,
      });
      toast.success(`Test ${testDirection === "in" ? "check-in" : "check-out"} recorded`);
      setTestUserId("");
    } catch (error) {
      toast.error(errorMessage(error, "Could not record the scan"));
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <h3 className="font-display font-bold">Staff device IDs</h3>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">
        Link each staff member to the user ID enrolled on the biometric device, as with Device
        Students. Device connection itself is configured on the server.
      </p>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search staff…"
          className={`${inputCls} w-full pl-9`}
        />
      </div>
      {loading ? (
        <Skeleton className="h-48" />
      ) : (
        <div className="max-h-[28rem] overflow-y-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Staff</th>
                <th className="px-3 py-2 text-left">Device user ID</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const draft = drafts[row.staff_user_id] ?? "";
                const dirty = draft.trim() !== (row.device_user_id ?? "");
                return (
                  <tr key={row.staff_user_id} className="border-t border-border">
                    <td className="px-3 py-2">
                      <div className="font-medium">{row.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatStaffRole(row.role)}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        value={draft}
                        onChange={(e) =>
                          setDrafts((cur) => ({ ...cur, [row.staff_user_id]: e.target.value }))
                        }
                        maxLength={50}
                        placeholder="Not linked"
                        className={`${inputCls} w-32`}
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        disabled={!dirty || savingId === row.staff_user_id}
                        onClick={() => void save(row)}
                        className="rounded-md border border-border px-2.5 py-1 text-xs font-semibold hover:bg-muted disabled:opacity-40"
                      >
                        {savingId === row.staff_user_id ? "Saving…" : "Save"}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!visible.length && (
                <tr>
                  <td colSpan={3} className="px-3 py-8 text-center text-muted-foreground">
                    No staff found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-5 rounded-lg border border-dashed border-border p-3">
        <h4 className="text-sm font-semibold">Record a test scan</h4>
        <p className="mb-2 text-xs text-muted-foreground">
          Simulates a device scan for a linked device user ID at the current time, so you can check
          the register before devices are connected.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            value={testUserId}
            onChange={(e) => setTestUserId(e.target.value)}
            placeholder="Device user ID"
            className={`${inputCls} w-36`}
          />
          <select
            value={testDirection}
            onChange={(e) => setTestDirection(e.target.value as "in" | "out")}
            className={inputCls}
          >
            <option value="in">Check-in</option>
            <option value="out">Check-out</option>
          </select>
          <button
            type="button"
            onClick={() => void testScan()}
            disabled={testing || !testUserId.trim()}
            className={primaryBtnCls}
          >
            <Fingerprint className="h-4 w-4" /> {testing ? "Recording…" : "Record scan"}
          </button>
        </div>
      </div>
    </section>
  );
}
