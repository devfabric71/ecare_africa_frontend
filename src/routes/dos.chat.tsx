import { createFileRoute } from "@tanstack/react-router";
import { ParentChat } from "@/components/chat/ParentChat";
import { DosLayout } from "@/components/layout/DosLayout";
import { directorOfStudiesRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/dos/chat")({
  beforeLoad: ({ location }) => directorOfStudiesRouteGuard(location),
  component: () => (
    <DosLayout title="Parent Chat" subtitle="Messages with parents">
      <ParentChat role="director_of_studies" />
    </DosLayout>
  ),
});
