/** API helpers for staff attendance (school admin, DOD and DOS). */
import { apiRequest } from "./api";

export type StaffAttendanceStatus = "present" | "late" | "absent" | "excused" | "on_leave";
export type DailyStaffStatus = StaffAttendanceStatus | "holiday" | "not_scanned";

export type StaffIdentity = {
  staff_user_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  avatar_url: string | null;
  device_user_id: string | null;
  staff_number: string | null;
  department: string | null;
};

export type DailyStaffRow = StaffIdentity & {
  status: DailyStaffStatus;
  status_label: string | null;
  check_in_at: string | null;
  check_out_at: string | null;
  method: string | null;
  source: "manual" | "device" | null;
  reason: string | null;
  scan_count: number;
};

export type DailyStaffAttendance = {
  date: string;
  holiday: string | null;
  weekend: boolean;
  /** Future day, or today before the last staff window closes. */
  pending: boolean;
  windows_configured: boolean;
  summary: Record<
    "total" | "present" | "late" | "absent" | "excused" | "on_leave" | "not_scanned" | "holiday",
    number
  >;
  rows: DailyStaffRow[];
};

export type StaffSummaryRow = StaffIdentity & {
  present: number;
  late: number;
  absent: number;
  excused: number;
  on_leave: number;
  working_days: number;
  attendance_rate: number | null;
};

export type StaffAttendanceSummary = {
  start_date: string;
  end_date: string;
  working_days: number;
  totals: {
    staff: number;
    present: number;
    late: number;
    absent: number;
    excused: number;
    on_leave: number;
    average_rate: number | null;
  };
  rows: StaffSummaryRow[];
};

export type StaffScanLog = {
  id: string;
  staff_user_id: string | null;
  staff_name: string;
  staff_role: string | null;
  staff_device_id: string | null;
  device_id: string;
  timestamp: string;
  method: string;
  direction: "In" | "Out" | "Unknown";
  status: string | null;
  status_label: string | null;
  matched: boolean;
};

export type StaffWindow = {
  id?: string;
  label: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
  is_active: boolean;
};

type Meta = { total: number; page: number; limit: number; totalPages: number };

const qs = (params: Record<string, string | number | undefined | null>) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "" && value !== "all")
      query.append(key, String(value));
  }
  const s = query.toString();
  return s ? `?${s}` : "";
};

const BASE = "/attendance/staff";

export const fetchDailyStaffAttendance = (params: {
  date: string;
  role?: string;
  search?: string;
}) => apiRequest<DailyStaffAttendance>(`${BASE}/daily${qs(params)}`, { auth: "school" });

export const fetchStaffAttendanceSummary = (params: {
  startDate: string;
  endDate: string;
  role?: string;
  search?: string;
}) => apiRequest<StaffAttendanceSummary>(`${BASE}/summary${qs(params)}`, { auth: "school" });

export async function fetchStaffScanLogs(params: {
  page?: number;
  limit?: number;
  startDate?: string;
  endDate?: string;
  method?: string;
  direction?: string;
  search?: string;
}): Promise<{ data: StaffScanLog[]; meta: Meta }> {
  const res = await apiRequest<{ data: StaffScanLog[]; meta: Meta }>(`${BASE}/logs${qs(params)}`, {
    auth: "school",
    returnMeta: true,
  });
  return {
    data: res.data ?? [],
    meta: res.meta ?? { total: 0, page: 1, limit: 50, totalPages: 1 },
  };
}

export const markStaffAttendance = (body: {
  staff_user_id: string;
  date: string;
  status: StaffAttendanceStatus;
  reason?: string | null;
}) => apiRequest(`${BASE}/mark`, { method: "POST", auth: "school", body: JSON.stringify(body) });

export const bulkMarkStaffAttendance = (body: {
  date: string;
  records: Array<{ staff_user_id: string; status: StaffAttendanceStatus; reason?: string | null }>;
}) =>
  apiRequest(`${BASE}/mark/bulk`, { method: "POST", auth: "school", body: JSON.stringify(body) });

export const clearStaffAttendanceMark = (body: { staff_user_id: string; date: string }) =>
  apiRequest(`${BASE}/mark/clear`, { method: "POST", auth: "school", body: JSON.stringify(body) });

export const fetchStaffWindows = () =>
  apiRequest<StaffWindow[]>(`${BASE}/windows`, { auth: "school" });

export const saveStaffWindows = (windows: StaffWindow[]) =>
  apiRequest<StaffWindow[]>(`${BASE}/windows`, {
    method: "PUT",
    auth: "school",
    body: JSON.stringify({
      windows: windows.map(({ label, start_time, end_time, grace_minutes, is_active }) => ({
        label,
        start_time,
        end_time,
        grace_minutes: Number(grace_minutes) || 0,
        is_active,
      })),
    }),
  });

export const fetchStaffDeviceIds = () =>
  apiRequest<StaffIdentity[]>(`${BASE}/device-ids`, { auth: "school" });

export const saveStaffDeviceId = (staffUserId: string, deviceUserId: string | null) =>
  apiRequest<{ staff_user_id: string; device_user_id: string | null }>(
    `${BASE}/staff/${staffUserId}/device-id`,
    {
      method: "PATCH",
      auth: "school",
      body: JSON.stringify({ device_user_id: deviceUserId }),
    },
  );

export const recordStaffDeviceEvent = (body: {
  device_user_id: string;
  device_id?: string;
  scanned_at?: string;
  method?: string;
  direction?: "in" | "out";
}) =>
  apiRequest(`${BASE}/device-event`, {
    method: "POST",
    auth: "school",
    body: JSON.stringify(body),
  });

export const STAFF_STATUS_LABELS: Record<DailyStaffStatus, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  excused: "Excused",
  on_leave: "On leave",
  holiday: "Holiday",
  not_scanned: "Not scanned",
};

export const STAFF_ROLE_OPTIONS = [
  { value: "all", label: "All staff" },
  { value: "teacher", label: "Teachers" },
  { value: "staff", label: "Support staff" },
  { value: "school_admin", label: "School admin" },
  { value: "director_of_studies", label: "Director of Studies" },
  { value: "director_of_discipline", label: "Director of Discipline" },
  { value: "gate_keeper", label: "Gate keepers" },
  { value: "boarding_officer", label: "Boarding officers" },
  { value: "patron", label: "Patrons" },
  { value: "matron", label: "Matrons" },
  { value: "finance_officer", label: "Finance officers" },
];

const ROLE_LABELS: Record<string, string> = {
  teacher: "Teacher",
  staff: "Support staff",
  school_admin: "School admin",
  director_of_studies: "Director of Studies",
  director_of_discipline: "Director of Discipline",
  gate_keeper: "Gate keeper",
  boarding_officer: "Boarding officer",
  patron: "Patron",
  matron: "Matron",
  finance_officer: "Finance officer",
};

export const formatStaffRole = (role: string) =>
  ROLE_LABELS[role] ?? role.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
