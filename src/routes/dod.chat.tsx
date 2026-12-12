import { createFileRoute } from "@tanstack/react-router";
import { ParentChat } from "@/components/chat/ParentChat";
import { DodLayout } from "@/components/layout/DodLayout";
import { dodRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/dod/chat")({
  beforeLoad: ({ location }) => dodRouteGuard(location),
  component: () => (
    <DodLayout title="Parent Chat Room" subtitle="Messages with parents">
      <ParentChat role="director_of_discipline" />
    </DodLayout>
  ),
});
