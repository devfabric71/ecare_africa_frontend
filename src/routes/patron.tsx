import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getActiveRole, getSchoolAuth, isPatronRole } from "@/lib/schoolAuth";

export const Route = createFileRoute("/patron")({
  beforeLoad: ({ location }) => {
    const auth = getSchoolAuth();
    if (auth?.accessToken && isPatronRole(getActiveRole())) return;
    throw redirect({ to: "/login", search: { redirect: location.pathname } });
  },
  component: () => <Outlet />,
});
