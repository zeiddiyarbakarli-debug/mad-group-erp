import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/lib/i18n";
import { bootstrapSuperAdmin, getBootstrapStatus } from "@/lib/users.functions";

export const Route = createFileRoute("/setup")({
  head: () => ({
    meta: [
      { title: "Initial Setup | MAD Group ERP" },
      { name: "description", content: "Create the first MAD Group Super Admin account." },
      { property: "og:title", content: "MAD Group Initial Setup" },
      { property: "og:description", content: "One-time Super Admin setup." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SetupPage,
});

function SetupPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const setup = useServerFn(bootstrapSuperAdmin);
  const status = useQuery({ queryKey: ["bootstrap-status"], queryFn: getBootstrapStatus });
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      await setup({ data: { fullName, email, password, setupToken } });
      toast.success(t("setupComplete"));
      await navigate({ to: "/" });
    } catch {
      toast.error(t("error"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout eyebrow="ONE-TIME SETUP · 00">
      <div className="mb-6">
        <div className="mb-6 flex size-12 items-center justify-center rounded-md bg-anthracite text-anthracite-foreground">
          <ShieldCheck className="size-5" />
        </div>
        <h2 className="text-3xl font-semibold tracking-tight">{t("setupTitle")}</h2>
        <p className="mt-3 text-sm leading-7 text-muted-foreground">{t("setupDescription")}</p>
      </div>
      {status.isLoading ? (
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : status.data?.available ? (
        <form onSubmit={submit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="fullName">{t("fullName")}</Label>
            <Input
              id="fullName"
              required
              minLength={2}
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="setupEmail">{t("email")}</Label>
            <Input
              id="setupEmail"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11"
              dir="ltr"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="setupPassword">{t("password")}</Label>
            <Input
              id="setupPassword"
              type="password"
              required
              minLength={10}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11"
              dir="ltr"
            />
            <p className="text-[11px] text-muted-foreground">10+ characters · 10 أحرف على الأقل</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="setupToken">Setup key · مفتاح الإعداد</Label>
            <Input
              id="setupToken"
              type="password"
              required
              maxLength={256}
              value={setupToken}
              onChange={(e) => setSetupToken(e.target.value)}
              className="h-11"
              dir="ltr"
              autoComplete="off"
            />
          </div>
          <Button type="submit" disabled={submitting} className="h-11 w-full">
            {submitting ? t("saving") : t("createAdmin")}
          </Button>
        </form>
      ) : (
        <div className="rounded-md border bg-card p-5">
          <p className="text-sm">{t("setupComplete")}</p>
          <Link
            to="/"
            className="mt-4 inline-flex text-sm font-medium underline underline-offset-4"
          >
            {t("backToLogin")}
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}
