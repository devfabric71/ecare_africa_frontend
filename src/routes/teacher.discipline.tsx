import { createFileRoute } from "@tanstack/react-router";
import { DisciplineCasesPage } from "@/components/discipline/DisciplineCasesPage";
import { teacherRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/teacher/discipline")({
  beforeLoad: ({ location }) => teacherRouteGuard(location),
  component: () => <DisciplineCasesPage variant="teacher" />,
});
