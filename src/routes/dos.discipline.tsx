import { createFileRoute } from "@tanstack/react-router";
import { DisciplineCasesPage } from "@/components/discipline/DisciplineCasesPage";
import { directorOfStudiesRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/dos/discipline")({
  beforeLoad: ({ location }) => directorOfStudiesRouteGuard(location),
  component: () => <DisciplineCasesPage variant="dos" />,
});
