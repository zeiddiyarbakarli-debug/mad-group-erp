import { createFileRoute, redirect } from "@tanstack/react-router";

// User management moved into Content Management; the old address keeps working.
export const Route = createFileRoute("/_authenticated/users")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/users" });
  },
});
