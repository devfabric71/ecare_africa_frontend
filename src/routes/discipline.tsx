import { createFileRoute } from "@tanstack/react-router";
import { DisciplineCasesPage } from "@/components/discipline/DisciplineCasesPage";
import { schoolAdminRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/discipline")({
  beforeLoad: ({ location }) => schoolAdminRouteGuard(location),
  component: () => <DisciplineCasesPage variant="admin" />,
});
