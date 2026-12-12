import { createFileRoute } from "@tanstack/react-router";
import { StaffAttendancePanel } from "@/components/attendance/StaffAttendancePanel";

/** School admin (and DOS / DOD via the shared Attendance workspace). */
export const Route = createFileRoute("/attendance/staff-attendance")({
  component: StaffAttendancePanel,
});
