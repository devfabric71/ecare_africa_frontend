import { createFileRoute } from "@tanstack/react-router";
import { DisciplineCasesPage } from "@/components/discipline/DisciplineCasesPage";
import { patronRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/patron/discipline")({
  beforeLoad: ({ location }) => patronRouteGuard(location),
  component: () => <DisciplineCasesPage variant="patron" />,
});
