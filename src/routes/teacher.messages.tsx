import { createFileRoute } from "@tanstack/react-router";
import { ParentChat } from "@/components/chat/ParentChat";
import { TeacherLayout } from "@/components/layout/TeacherLayout";
import { teacherRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/teacher/messages")({
  beforeLoad: ({ location }) => teacherRouteGuard(location),
  component: () => (
    <TeacherLayout title="Parent Messages" subtitle="Messages with parents">
      <ParentChat role="teacher" />
    </TeacherLayout>
  ),
});
