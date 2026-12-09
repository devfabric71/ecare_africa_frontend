import { apiRequest } from "@/lib/api";

export type AttendanceTally = {
  expected: number;
  present: number;
  onTime: number;
  late: number;
  absent: number;
};

/** Same figures as the /attendance/device-attendance page for the day. */
export type ScanCounts = { scans: number; uniqueStudents: number; present: number; late: number; absent: number };
export type ScanSummary = ScanCounts & { bySession: Array<ScanCounts & { session: string }> };

export type StudyDayInfo = {
  date: string;
  isStudyDay: boolean;
  reason: "weekend" | "holiday" | null;
  holidayName: string | null;
};

export type AttendanceOverview = StudyDayInfo & {
  timezone: string;
  students: { total: number; day: number; boarding: number; boardingGirls: number; boardingBoys: number };
  class: {
    totalStudents: number;
    present: number;
    late: number;
    excused: number;
    absent: number;
    notMarked: number;
    teachersTakingAttendance: number;
    totalTeachers: number;
  };
  device: {
    scans?: ScanSummary;
    total: AttendanceTally;
    dayScholar: { schoolEntry: AttendanceTally; evening: AttendanceTally };
    boarding: {
      morning: AttendanceTally;
      evening: AttendanceTally;
      girls: { morning: AttendanceTally; evening: AttendanceTally };
      boys: { morning: AttendanceTally; evening: AttendanceTally };
    };
  };
};

export type WeeklyBars = { present: number; late: number; absent: number };

export type WeeklyAttendanceDay = StudyDayInfo & {
  label: string;
  isFuture: boolean;
  class: WeeklyBars | null;
  boarding: WeeklyBars | null;
  gate: WeeklyBars | null;
};

export type AttendanceWeekly = {
  weekStart: string;
  weekEnd: string;
  timezone: string;
  days: WeeklyAttendanceDay[];
};

const dateQuery = (date?: string) => (date ? `?date=${encodeURIComponent(date)}` : "");

export const fetchAttendanceOverview = (date?: string) =>
  apiRequest<AttendanceOverview>(`/dashboard/attendance-overview${dateQuery(date)}`, { auth: "school" });

export const fetchAttendanceWeekly = (date?: string) =>
  apiRequest<AttendanceWeekly>(`/dashboard/attendance-weekly${dateQuery(date)}`, { auth: "school" });
