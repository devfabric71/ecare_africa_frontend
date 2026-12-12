import { createFileRoute } from "@tanstack/react-router";
import { DosLayout } from "@/components/layout/DosLayout";
import { StaffAttendancePanel } from "@/components/attendance/StaffAttendancePanel";
import { directorOfStudiesRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/dos/staff-attendance")({
  beforeLoad: ({ location }) => directorOfStudiesRouteGuard(location),
  component: DosStaffAttendancePage,
});

function DosStaffAttendancePage() {
  return (
    <DosLayout
      title="Staff Attendance"
      subtitle="Daily staff register, device scans and attendance summary"
    >
      <StaffAttendancePanel />
    </DosLayout>
  );
}
