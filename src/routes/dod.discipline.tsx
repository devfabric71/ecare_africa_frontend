import { createFileRoute } from "@tanstack/react-router";
import { DisciplineCasesPage } from "@/components/discipline/DisciplineCasesPage";
import { dodRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/dod/discipline")({
  beforeLoad: ({ location }) => dodRouteGuard(location),
  component: () => <DisciplineCasesPage variant="dod" />,
});
