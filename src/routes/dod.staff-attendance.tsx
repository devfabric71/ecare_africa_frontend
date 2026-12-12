import { createFileRoute } from "@tanstack/react-router";
import { DodLayout } from "@/components/layout/DodLayout";
import { StaffAttendancePanel } from "@/components/attendance/StaffAttendancePanel";
import { directorOfDisciplineRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/dod/staff-attendance")({
  beforeLoad: ({ location }) => directorOfDisciplineRouteGuard(location),
  component: DodStaffAttendancePage,
});

function DodStaffAttendancePage() {
  return (
    <DodLayout
      title="Staff Attendance"
      subtitle="Daily staff register, device scans and attendance summary"
    >
      <StaffAttendancePanel />
    </DodLayout>
  );
}
