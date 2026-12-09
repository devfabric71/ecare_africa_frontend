import { useEffect, useRef, useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  Wifi,
  WifiOff,
  MapPin,
  GraduationCap,
  ClipboardCheck,
  ClipboardX,
  Moon,
  Sun,
  DoorOpen,
  LogOut,
  CalendarOff,
} from "lucide-react";
import { toast } from "sonner";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import { AppLayout } from "@/components/layout/AppLayout";
import { StatCard } from "@/components/ui-kit/StatCard";
import { Avatar } from "@/components/ui-kit/Avatar";
import { StatusBadge } from "@/components/ui-kit/StatusBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api";
import { deviceApi } from "@/lib/deviceApi";
import { isDeviceOnline } from "@/components/ui-kit/DeviceStatusCards";
import { localDateInputValue } from "@/lib/dateInput";
import { fetchTodayAttendance } from "@/lib/device-logs-api";
import type { DeviceLog } from "@/lib/device-logs-types";
import {
  fetchAttendanceOverview,
  fetchAttendanceWeekly,
  type AttendanceOverview,
  type AttendanceTally,
  type AttendanceWeekly,
  type WeeklyBars,
} from "@/lib/dashboard-api";

export const Route = createFileRoute("/dashboard")({
  component: DashboardPage,
});

const PIE_COLORS = [
  "#3b5998","#545f72","#F59E0B","#EF4444","#0EA5E9","#A855F7",
  "#14B8A6","#F97316","#6366F1","#22C55E","#EAB308","#F43F5E",
];

type ApiRecord = {
  id: string;
  session_id: string;
  student_id: string;
  status: "present" | "absent" | "late" | "excused";
  scanned_at?: string | null;
  created_at?: string | null;
};

type ApiSession = {
  id: string;
  section_id: string;
  session_date: string;
  session_type?: "class" | "gate" | "boarding_morning" | "boarding_evening";
  teacher_id?: string | null;
};

type ApiStudent = {
  id: string;
  first_name: string;
  last_name: string;
  student_id_number?: string | null;
};

type ClassRecord = {
  id: string;
  name: string;
  level: number;
};

type SectionRecord = {
  id: string;
  name: string;
  full_name: string;
  class_id: string;
};

type RecentCheckin = {
  id: string;
  name: string;
  className: string;
  time: string;
  status: "Present" | "Absent" | "Late" | "Excused";
};

type AbsenceAlert = {
  id: string;
  name: string;
  className: string;
  daysMissed: number;
};

type DeviceRecord = {
  id: string;
  name: string;
  device_uid: string;
  location?: string | null;
  mode?: string | null;
  type?: string | null;
  is_active?: boolean;
  is_online?: boolean;
  is_connected?: boolean;
  last_seen_at?: string | null;
  last_sync_status?: string | null;
  last_sync_error?: string | null;
};

const deviceStatusLabel = (status?: string | null): RecentCheckin["status"] => {
  switch ((status ?? "").toLowerCase()) {
    case "late":
      return "Late";
    case "absent":
      return "Absent";
    case "excused":
      return "Excused";
    default:
      return "Present";
  }
};

const deviceStudentKey = (log: DeviceLog) => log.studentId || log.studentName;

const formatTime = (value?: string | null) => {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
};

const classLabelForSection = (
  sectionId: string | undefined,
  sectionMap: Map<string, SectionRecord>,
  classMap: Map<string, ClassRecord>
) => {
  if (!sectionId) return "—";
  const section = sectionMap.get(sectionId);
  if (!section) return "—";
  const cls = classMap.get(section.class_id);
  if (cls) return `${cls.name}${section.name}`;
  return section.full_name || section.name;
};

const fetchStudentsForSections = async (sectionIds: string[]) => {
  if (!sectionIds.length) return {} as Record<string, ApiStudent>;
  const batches = await Promise.all(
    sectionIds.map((sectionId) =>
      apiRequest<ApiStudent[]>(`/students?section_id=${sectionId}&limit=1000`, {
        auth: "school"
      }).catch(() => [])
    )
  );
  const all = batches.flat();
  return all.reduce<Record<string, ApiStudent>>((acc, student) => {
    acc[student.id] = student;
    return acc;
  }, {});
};

function DashboardPage() {
  const [loading, setLoading] = useState(true);
  // Background refresh — does NOT show skeleton, no page jump
  const refreshingRef = useRef(false);
  const mountedRef = useRef(true);
  // Class (teacher) and device attendance are aggregated server-side; weekends
  // and holidays are not study days, so nobody is reported absent on them.
  const [overview, setOverview] = useState<AttendanceOverview | null>(null);
  const [weekly, setWeekly] = useState<AttendanceWeekly | null>(null);
  // Shown instead of silent zeros when the attendance endpoints fail (e.g. the
  // backend has not been redeployed with /dashboard/attendance-overview).
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [classPie, setClassPie] = useState<Array<{ name: string; value: number }>>([]);
  const [recentCheckins, setRecentCheckins] = useState<RecentCheckin[]>([]);
  const [absenceAlerts, setAbsenceAlerts] = useState<AbsenceAlert[]>([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);

  const activeDevices = devices.filter(isDeviceOnline);
  const offlineDevices = devices.filter((device) => !isDeviceOnline(device));

  const deviceLocationRows = Array.from(
    devices.reduce((acc, device) => {
      const key = (device.location?.trim() || device.mode?.trim() || "Unknown location").toLowerCase();
      const current = acc.get(key) ?? { label: device.location?.trim() || device.mode?.trim() || "Unknown location", active: 0, offline: 0 };
      const online = activeDevices.includes(device);
      if (online) current.active += 1; else current.offline += 1;
      acc.set(key, current);
      return acc;
    }, new Map<string, { label: string; active: number; offline: number }>()
  ).values()).sort((a, b) => a.label.localeCompare(b.label));

  useEffect(() => {
    if (!loading) return;  // only run when loading=true (initial mount or auto-refresh trigger)
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const today = localDateInputValue();
        const [overviewData, weeklyData, todayDeviceLogs, classes, sections, sessions, records, deviceListRaw, liveStatuses] = await Promise.all([
          fetchAttendanceOverview().catch((error: any) => {
            setAttendanceError(error?.message ?? "Could not load attendance figures");
            return null;
          }),
          fetchAttendanceWeekly().catch(() => null),
          fetchTodayAttendance().catch(() => ({ data: [] as DeviceLog[] })),
          apiRequest<ClassRecord[]>("/classes?limit=200", { auth: "school" }).catch(() => []),
          apiRequest<SectionRecord[]>("/sections?limit=200", { auth: "school" }).catch(() => []),
          apiRequest<ApiSession[]>(`/attendance/sessions?date=${today}&limit=500`, {
            auth: "school"
          }).catch(() => []),
          apiRequest<ApiRecord[]>(`/attendance/records?date=${today}&limit=5000`, {
            auth: "school"
          }).catch(() => []),
          apiRequest<DeviceRecord[]>("/devices?limit=500&sort=created_at&order=desc", {
            auth: "school"
          }).catch(() => []),
          deviceApi.getLiveStatuses().catch(() => null),
        ]);

        // Merge live status into device records — live always wins over DB cache
        const liveStatusMap = new Map<string, any>(
          Array.isArray(liveStatuses) ? liveStatuses.map((s: any) => [s.id, s]) : []
        );
        const deviceList = (Array.isArray(deviceListRaw) ? deviceListRaw : []).map((d: any) => {
          const live = liveStatusMap.get(d.id);
          if (!live) return d;
          return {
            ...d,
            is_online: live.is_online,
            is_connected: live.is_connected,
            status: live.is_online ? "online" : "offline",
            last_status_message: live.last_status_message,
          };
        });

        if (!active) return;

        setDevices(Array.isArray(deviceList) ? deviceList : []);
        setOverview(overviewData);
        if (overviewData) setAttendanceError(null);
        setWeekly(weeklyData);

        // Fall back to Mon–Fri when the overview request failed.
        const weekday = new Date(`${today}T12:00:00`).getDay();
        const isSchoolDay = overviewData ? overviewData.isStudyDay : weekday >= 1 && weekday <= 5;
        const todayDeviceLogData = isSchoolDay ? todayDeviceLogs.data : [];

        const classMap = new Map(classes.map((item) => [item.id, item]));
        const sectionMap = new Map(sections.map((item) => [item.id, item]));
        // Class attendance is separate from gate/boarding sessions. Keep these
        // cards based only on sessions teachers use to mark class attendance.
        const classSessions = sessions.filter((session) => !session.session_type || session.session_type === "class");
        const classSessionIds = new Set(classSessions.map((session) => session.id));
        const classRecords = isSchoolDay
          ? records.filter((record) => classSessionIds.has(record.session_id))
          : [];
        const schoolDaySessions = isSchoolDay ? classSessions : [];
        const sessionMap = new Map(classSessions.map((item) => [item.id, item.section_id]));

        // Device logs include the class/section captured at scan time. Count each
        // student once so repeated scans do not inflate the class breakdown.
        const studentsByClass = new Map<string, Set<string>>();
        todayDeviceLogData.forEach((log) => {
          if ((log.status ?? "").toLowerCase() === "absent") return;
          const className = log.className || log.section || "Unknown class";
          const students = studentsByClass.get(className) ?? new Set<string>();
          students.add(deviceStudentKey(log));
          studentsByClass.set(className, students);
        });

        setClassPie(
          Array.from(studentsByClass.entries()).map(([name, students]) => ({ name, value: students.size }))
        );

        setRecentCheckins(
          todayDeviceLogData.slice(0, 6).map((log) => {
            return {
              id: log.id,
              name: log.studentName || "Unknown student",
              className: log.className || log.section || "Unknown class",
              time: formatTime(log.timestamp),
              status: deviceStatusLabel(log.status)
            };
          })
        );

        const deviceAbsenceAlerts = Array.from(
          todayDeviceLogData
            .filter((log) => (log.status ?? "").toLowerCase() === "absent")
            .reduce((alerts, log) => {
              alerts.set(deviceStudentKey(log), {
                id: deviceStudentKey(log),
                name: log.studentName || "Unknown student",
                className: log.className || log.section || "Unknown class",
                daysMissed: 1
              });
              return alerts;
            }, new Map<string, AbsenceAlert>())
            .values()
        );

        if (deviceAbsenceAlerts.length) {
          setAbsenceAlerts(deviceAbsenceAlerts.slice(0, 5));
        } else {
          const sectionIds = Array.from(new Set(schoolDaySessions.map((item) => item.section_id)));
          const studentsById = await fetchStudentsForSections(sectionIds);
          setAbsenceAlerts(
              classRecords
              .filter((record) => record.status === "absent")
              .slice(0, 5)
              .map((record) => {
                const student = studentsById[record.student_id];
                const sectionId = sessionMap.get(record.session_id);
                return {
                  id: record.student_id,
                  name: student ? `${student.first_name} ${student.last_name}`.trim() : "Unknown student",
                  className: classLabelForSection(sectionId, sectionMap, classMap),
                  daysMissed: 1
                };
              })
          );
        }
      } catch (error: any) {
        if (active) {
          toast.error(error?.message ?? "Failed to load dashboard data");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [loading]);  // re-run whenever loading is set to true

  // Keep device connectivity current independently from the heavier dashboard data refresh.
  useEffect(() => {
    let active = true;
    let busy = false;
    const refreshDeviceStatuses = async () => {
      if (!active || busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const statuses = await deviceApi.getLiveStatuses();
        if (!active || !Array.isArray(statuses)) return;
        const liveMap = new Map<string, any>(statuses.map((status: any) => [status.id, status]));
        setDevices(previous => previous.map(device => {
          const live = liveMap.get(device.id);
          if (!live) return device;
          return { ...device, is_online: live.is_online, is_connected: live.is_connected, status: live.is_online ? "online" : "offline", last_status_message: live.last_status_message };
        }));
      } catch { /* preserve the last known display during a transient request failure */ }
      finally { busy = false; }
    };
    void refreshDeviceStatuses();
    const timer = window.setInterval(() => void refreshDeviceStatuses(), 2_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  // ── Background refresh: updates data silently every 30s — NO page jump ────
  // Device status from backend heartbeat is now fresh every 30s.
  // We fetch only devices + attendance stats in background (fast calls).
  // Heavy data (week chart, absence alerts) only refreshes on initial load
  // to avoid rebuilding the whole page.
  useEffect(() => {
    mountedRef.current = true;

    const silentRefresh = async () => {
      if (refreshingRef.current || !mountedRef.current) return;
      refreshingRef.current = true;
      try {
        const [liveStatuses, overviewData, weeklyData, todayDeviceLogs] = await Promise.all([
          deviceApi.getLiveStatuses().catch(() => null),
          fetchAttendanceOverview().catch((error: any) => {
            setAttendanceError(error?.message ?? "Could not load attendance figures");
            return null;
          }),
          fetchAttendanceWeekly().catch(() => null),
          fetchTodayAttendance().catch(() => null),
        ]);
        if (!mountedRef.current) return;

        // Update device status silently — no skeleton, no jump
        // Merge live status with existing device list
        if (Array.isArray(liveStatuses)) {
          const liveMap = new Map<string, any>(liveStatuses.map((s: any) => [s.id, s]));
          setDevices(prev => prev.map(d => {
            const live = liveMap.get(d.id);
            if (!live) return d;
            // Only update if status actually changed — prevents unnecessary re-renders
            if (d.is_online === live.is_online && d.is_connected === live.is_connected) return d;
            return {
              ...d,
              is_online: live.is_online,
              is_connected: live.is_connected,
              status: live.is_online ? "online" : "offline",
              last_status_message: live.last_status_message,
            };
          }));
        }
        // Update attendance figures silently
        if (overviewData) {
          setOverview(overviewData);
          setAttendanceError(null);
        }
        if (weeklyData) setWeekly(weeklyData);
        // Update recent check-ins silently
        if (todayDeviceLogs?.data) {
          const todayData = overviewData && !overviewData.isStudyDay ? [] : todayDeviceLogs.data;
          setRecentCheckins(
            todayData.slice(0, 6).map((log) => ({
              id: log.id,
              name: log.studentName || "Unknown student",
              className: log.className || log.section || "Unknown class",
              time: formatTime(log.timestamp),
              status: deviceStatusLabel(log.status)
            }))
          );
        }
      } catch { /* silent — never show error for background refresh */ }
      finally { refreshingRef.current = false; }
    };

    // Refresh device status every 30s — matches backend heartbeat interval
    const interval = setInterval(silentRefresh, 30_000);

    // On tab visibility change — refresh silently, no skeleton
    const onVisible = () => {
      if (document.visibilityState === "visible") void silentRefresh();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      mountedRef.current = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return (
    <AppLayout
      title="Dashboard Overview"
      subtitle="Real-time attendance insights for your school"
    >
      {loading ? (
        <DashboardSkeleton />
      ) : (
        <>
          {attendanceError && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                <span className="font-semibold">Attendance figures could not be loaded.</span>{" "}
                The numbers below are not real. {attendanceError}
              </span>
            </div>
          )}
          {overview && !overview.isStudyDay && <NonStudyDayBanner overview={overview} />}

          <ClassAttendanceSection overview={overview} />

          <DeviceAttendanceSection overview={overview} />

          <div className="mt-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-lg">This Week's Attendance</h3>
                <p className="text-xs text-muted-foreground mt-1">Study days only – weekends and holidays are not counted</p>
              </div>
              <span className="text-xs text-muted-foreground">Mon – Fri</span>
            </div>
            <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
              <WeeklyAttendanceChart title="Class Attendance (Teachers)" weekly={weekly} pick={(day) => day.class} />
              <WeeklyAttendanceChart title="Boarding Attendance" subtitle="Morning dormitory roll call" weekly={weekly} pick={(day) => day.boarding} />
              <WeeklyAttendanceChart title="Day Scholar / Gate Attendance" subtitle="School entry" weekly={weekly} pick={(day) => day.gate} />
            </div>
          </div>

          <div className="grid gap-4 grid-cols-1 mt-6">
            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <h3 className="font-display font-bold text-lg mb-4">Attendance by Class Today</h3>
              <div className="h-72">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={classPie} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
                      {classPie.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="mt-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-lg">Device Status</h3>
                <p className="text-xs text-muted-foreground mt-1">Active and offline devices by location</p>
              </div>
              <span className="text-xs text-muted-foreground">{devices.length} devices</span>
            </div>
            <div className="grid gap-4 grid-cols-1 md:grid-cols-3">
              <StatCard
                label="Active Devices"
                value={activeDevices.length}
                icon={<Wifi className="h-5 w-5" />}
                trend="Online and reachable"
                tone="success"
              />
              <StatCard
                label="Offline Devices"
                value={offlineDevices.length}
                icon={<WifiOff className="h-5 w-5" />}
                trend="Not currently connected"
                tone="destructive"
              />
              <div className="rounded-xl border border-border bg-card p-5 shadow-sm min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-muted-foreground truncate text-xs uppercase tracking-wider">Device Locations</p>
                    <p className="font-display font-bold truncate text-3xl mt-2">{deviceLocationRows.length}</p>
                    <p className="text-xs text-muted-foreground mt-1.5 truncate">Gate, dormitory, classroom and more</p>
                  </div>
                  <div className="grid shrink-0 place-items-center rounded-lg h-11 w-11 bg-primary/10 text-primary">
                    <MapPin className="h-5 w-5" />
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  {deviceLocationRows.slice(0, 4).map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-xs">
                      <span className="font-semibold truncate">{row.label}</span>
                      <span className="text-muted-foreground shrink-0">A {row.active} / O {row.offline}</span>
                    </div>
                  ))}
                  {deviceLocationRows.length === 0 && (
                    <div className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                      No devices registered yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-4 grid-cols-1 lg:grid-cols-2 mt-6">
            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <h3 className="font-display font-bold text-lg mb-4">Recent Check-ins</h3>
              <div className="space-y-2">
                {recentCheckins.map((c, i) => (
                  <div key={i} className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/60 transition-colors">
                    <Avatar name={c.name} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{c.name}</p>
                      <p className="text-xs text-muted-foreground">{c.className} • {c.time}</p>
                    </div>
                    <StatusBadge status={c.status} />
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display font-bold text-lg">Absence Alerts</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-destructive/15 text-destructive font-semibold">
                  {absenceAlerts.length} students
                </span>
              </div>
              <div className="space-y-2">
                  {absenceAlerts.map((a) => (
                  <div key={a.id} className="flex items-center gap-3 p-3 rounded-lg border border-border">
                    <Avatar name={a.name} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{a.name}</p>
                      <p className="text-xs text-muted-foreground">{a.className} • {a.daysMissed} {a.daysMissed === 1 ? "day" : "days"} missed</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </AppLayout>
  );
}

// ─── Attendance sections ──────────────────────────────────────────────────────

const percentOf = (value: number, total: number) => (total > 0 ? `${Math.round((value / total) * 100)}%` : "0%");

function SectionHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-4">
      <h3 className="font-display font-bold text-lg">{title}</h3>
      <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
    </div>
  );
}

function NonStudyDayBanner({ overview }: { overview: AttendanceOverview }) {
  const reason = overview.reason === "holiday" ? `Holiday${overview.holidayName ? `: ${overview.holidayName}` : ""}` : "Weekend";
  return (
    <div className="mb-6 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      <CalendarOff className="h-5 w-5 shrink-0" />
      <span>
        <span className="font-semibold">{reason}</span> – not a study day, so no absences are counted.
      </span>
    </div>
  );
}

function ClassAttendanceSection({ overview }: { overview: AttendanceOverview | null }) {
  const c = overview?.class;
  const total = c?.totalStudents ?? 0;
  return (
    <section>
      <SectionHeader title="Class Attendance" subtitle="Attendance taken by teachers during class today" />
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Students" value={total} icon={<Users className="h-5 w-5" />} trend="Active school roster" tone="primary" />
        <StatCard
          label="Present in Class"
          value={c?.present ?? 0}
          icon={<ClipboardCheck className="h-5 w-5" />}
          trend={`${percentOf(c?.present ?? 0, total)} of students${c?.late ? ` • ${c.late} late` : ""}`}
          tone="success"
        />
        <StatCard
          label="Absent in Class"
          value={c?.absent ?? 0}
          icon={<ClipboardX className="h-5 w-5" />}
          trend={`${c?.notMarked ?? 0} not yet marked`}
          tone="destructive"
        />
        <StatCard
          label="Teachers Taking Attendance"
          value={c ? `${c.teachersTakingAttendance} / ${c.totalTeachers}` : 0}
          icon={<GraduationCap className="h-5 w-5" />}
          trend="Teachers who marked a class today"
          tone="primary"
        />
      </div>
    </section>
  );
}

function TallyCard({
  title,
  icon,
  tally,
  presentLabel = "On time",
  absentLabel = "Absent",
  hideLate,
}: {
  title: string;
  icon: ReactNode;
  tally: AttendanceTally | undefined;
  presentLabel?: string;
  absentLabel?: string;
  hideLate?: boolean;
}) {
  const t = tally ?? { expected: 0, present: 0, onTime: 0, late: 0, absent: 0 };
  const rows = [
    { label: presentLabel, value: hideLate ? t.present : t.onTime, className: "bg-success/15 text-success" },
    ...(hideLate ? [] : [{ label: "Late", value: t.late, className: "bg-amber-100 text-amber-700" }]),
    { label: absentLabel, value: t.absent, className: "bg-destructive/15 text-destructive" },
  ];
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm min-w-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground truncate">{title}</p>
          <p className="font-display font-bold text-2xl mt-1">
            {t.present}
            <span className="text-sm font-medium text-muted-foreground"> / {t.expected}</span>
          </p>
        </div>
        <div className="grid shrink-0 place-items-center rounded-lg h-10 w-10 bg-primary/10 text-primary">{icon}</div>
      </div>
      <div className={`mt-3 grid gap-2 ${rows.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {rows.map((row) => (
          <div key={row.label} className={`rounded-lg px-2 py-1.5 text-center ${row.className}`}>
            <p className="text-[10px] font-semibold uppercase tracking-wide">{row.label}</p>
            <p className="text-base font-bold">{row.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function DeviceAttendanceSection({ overview }: { overview: AttendanceOverview | null }) {
  const d = overview?.device;
  const scans = d?.scans;
  return (
    <section className="mt-8">
      <SectionHeader
        title="Device Attendance"
        subtitle="Biometric / card taps – day scholars at the school gates, boarders at their dormitories"
      />
      {/* Same figures as Attendance → Device Attendance for today (all sessions). */}
      <div className="grid gap-4 grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Total Scans" value={scans?.scans ?? 0} icon={<Users className="h-5 w-5" />} trend="Device scans today" tone="primary" />
        <StatCard label="Unique Students" value={scans?.uniqueStudents ?? 0} icon={<Users className="h-5 w-5" />} trend="Students who scanned" tone="primary" />
        <StatCard label="Present" value={scans?.present ?? 0} icon={<CheckCircle2 className="h-5 w-5" />} trend="Scans on time" tone="success" />
        <StatCard label="Late" value={scans?.late ?? 0} icon={<Clock className="h-5 w-5" />} trend="Late arrival scans" tone="warning" />
        <StatCard label="Absent" value={scans?.absent ?? 0} icon={<XCircle className="h-5 w-5" />} trend="Scans marked absent" tone="destructive" />
      </div>
      {scans && scans.bySession.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          {scans.bySession.map((session) => (
            <span key={session.session} className="rounded-full border border-border bg-card px-3 py-1">
              <b>{session.session}</b>: {session.scans} scans · {session.uniqueStudents} students ·{" "}
              <span className="text-success">{session.present} present</span> ·{" "}
              <span className="text-amber-700">{session.late} late</span>
              {session.absent > 0 && <> · <span className="text-destructive">{session.absent} absent</span></>}
            </span>
          ))}
        </div>
      )}

      <div className="grid gap-4 grid-cols-1 xl:grid-cols-2 mt-4">
        <div className="rounded-xl border border-border bg-muted/30 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="font-display font-semibold">Day Scholars</h4>
            <span className="text-xs text-muted-foreground">All school gates combined</span>
          </div>
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
            <TallyCard title="School Entry (Morning)" icon={<DoorOpen className="h-5 w-5" />} tally={d?.dayScholar.schoolEntry} />
            <TallyCard
              title="Evening (Going Home)"
              icon={<LogOut className="h-5 w-5" />}
              tally={d?.dayScholar.evening}
              presentLabel="Tapped out"
              absentLabel="Not tapped"
              hideLate
            />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-muted/30 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="font-display font-semibold">Boarding</h4>
            <span className="text-xs text-muted-foreground">Girls' and boys' dormitory devices</span>
          </div>
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
            <TallyCard title="Girls – Morning" icon={<Sun className="h-5 w-5" />} tally={d?.boarding.girls.morning} />
            <TallyCard title="Boys – Morning" icon={<Sun className="h-5 w-5" />} tally={d?.boarding.boys.morning} />
            <TallyCard title="Girls – Evening" icon={<Moon className="h-5 w-5" />} tally={d?.boarding.girls.evening} />
            <TallyCard title="Boys – Evening" icon={<Moon className="h-5 w-5" />} tally={d?.boarding.boys.evening} />
          </div>
        </div>
      </div>
    </section>
  );
}

function WeeklyAttendanceChart({
  title,
  subtitle,
  weekly,
  pick,
}: {
  title: string;
  subtitle?: string;
  weekly: AttendanceWeekly | null;
  pick: (day: AttendanceWeekly["days"][number]) => WeeklyBars | null;
}) {
  const data = (weekly?.days ?? []).map((day) => {
    const bars = pick(day);
    const note = !day.isStudyDay ? (day.reason === "holiday" ? "Holiday" : "No school") : null;
    return {
      day: note ? `${day.label} (${note})` : day.label,
      Present: bars?.present,
      Late: bars?.late,
      Absent: bars?.absent,
    };
  });

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm min-w-0">
      <div className="mb-3">
        <h4 className="font-display font-bold">{title}</h4>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="h-64">
        <ResponsiveContainer>
          <BarChart data={data} barCategoryGap="25%">
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(0 0% 90%)" vertical={false} />
            <XAxis dataKey="day" tick={{ fontSize: 11 }} interval={0} />
            <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Present" stackId="attendance" fill="#545f72" />
            <Bar dataKey="Late" stackId="attendance" fill="#F59E0B" />
            <Bar dataKey="Absent" stackId="attendance" fill="#EF4444" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <>
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 9 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-8 w-16" />
            <Skeleton className="mt-3 h-5 w-28 rounded-full" />
          </div>
        ))}
      </div>

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-2 mt-6">
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3 w-16" />
          </div>
          <Skeleton className="h-72 w-full" />
        </div>

        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <Skeleton className="h-5 w-48 mb-4" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-2 mt-6">
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <Skeleton className="h-5 w-40 mb-4" />
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 p-2 rounded-lg">
                <Skeleton className="h-8 w-8 rounded-full" />
                <div className="flex-1 min-w-0">
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="mt-2 h-3 w-20" />
                </div>
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-lg border border-border">
                <Skeleton className="h-8 w-8 rounded-full" />
                <div className="flex-1 min-w-0">
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="mt-2 h-3 w-28" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
