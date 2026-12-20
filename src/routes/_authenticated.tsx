import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { LoadingState } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated")({ component: AuthenticatedLayout });

function AuthenticatedLayout() {
  const { session, role, profile, loading, signOut } = useAuth();
  const { t } = useLanguage();
  if (loading)
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingState />
      </div>
    );
  if (!session) return <Navigate to="/" replace />;
  if (profile && (!profile.active || profile.deleted_at))
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="card-surface max-w-md p-8 text-center" role="alert">
          <p className="text-sm">{t("accountDisabled")}</p>
          <Button variant="outline" className="mt-5" onClick={() => void signOut()}>
            {t("logout")}
          </Button>
        </div>
      </div>
    );
  if (!role)
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="card-surface max-w-md p-8 text-center">
          <p className="text-sm">{t("noRole")}</p>
          <Button variant="outline" className="mt-5" onClick={() => void signOut()}>
            {t("logout")}
          </Button>
        </div>
      </div>
    );
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
