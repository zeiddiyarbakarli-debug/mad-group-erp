import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, LockKeyhole, Mail } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { homeFor } from "@/lib/navigation";
import { useLanguage } from "@/lib/i18n";
import { getBootstrapStatus } from "@/lib/users.functions";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Sign in | MAD Group ERP" },
      {
        name: "description",
        content: "Secure sign-in to MAD Group development, finishing, and client operations.",
      },
      { property: "og:title", content: "MAD Group ERP Sign in" },
      { property: "og:description", content: "Secure access to Marota City project operations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SignInPage,
});

function SignInPage() {
  const { t, language } = useLanguage();
  const { session, role, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const bootstrap = useQuery({
    queryKey: ["bootstrap-status"],
    queryFn: getBootstrapStatus,
    retry: 1,
  });

  useEffect(() => {
    if (!loading && session) void navigate({ to: homeFor(role) });
  }, [loading, session, role, navigate]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setSubmitting(false);
    if (error) {
      toast.error(
        language === "ar"
          ? "تعذّر تسجيل الدخول. تحقق من البريد وكلمة المرور."
          : "Sign in failed. Check your email and password.",
      );
      return;
    }
    toast.success(language === "ar" ? "مرحباً بك في MAD Group" : "Welcome to MAD Group");
  };

  const Arrow = language === "ar" ? ArrowLeft : ArrowRight;
  return (
    <AuthLayout eyebrow="INTERNAL OPERATIONS · 01">
      <div className="mb-8">
        <span className="mb-5 inline-block border-s-2 border-foreground ps-3 text-xs font-medium text-muted-foreground">
          {t("location")}
        </span>
        <h2 className="text-3xl font-semibold tracking-tight">{t("welcome")}</h2>
        <p className="mt-3 text-sm leading-7 text-muted-foreground">{t("loginHint")}</p>
      </div>
      <form onSubmit={submit} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">{t("email")}</Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-12 ps-10"
              placeholder="name@madgroup.sy"
              dir="ltr"
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">{t("password")}</Label>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-12 ps-10"
              placeholder="••••••••••"
              dir="ltr"
            />
          </div>
        </div>
        <Button
          type="submit"
          disabled={submitting}
          className="h-12 w-full justify-between rounded-md px-5"
        >
          <span>{submitting ? t("signingIn") : t("signIn")}</span>
          <Arrow className="size-4" />
        </Button>
      </form>
      {bootstrap.data?.available && (
        <div className="mt-8 border-t pt-6 text-center">
          <Link
            to="/setup"
            className="text-xs font-medium text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
          >
            {t("setup")}
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}
