import type { ReactNode } from "react";
import { Languages } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { BrandLogo } from "@/components/brand-logo";

/** Sign-in / setup shell: one centered card on the paper background, nothing else competing with it. */
export function AuthLayout({ children }: { children: ReactNode; eyebrow?: string }) {
  const { t, toggleLanguage } = useLanguage();
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-background px-4 py-16 sm:px-6">
      <button
        onClick={toggleLanguage}
        className="absolute end-4 top-4 flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:end-8 sm:top-8"
      >
        <Languages className="size-4" />
        {t("language")}
      </button>
      <div className="w-full max-w-[26rem]">
        <div className="mb-8 flex flex-col items-center text-center">
          <BrandLogo tone="color" className="w-52 sm:w-60" />
          <p className="mt-3 text-xs text-muted-foreground">{t("location")}</p>
        </div>
        <div className="card-surface p-6 sm:p-8">{children}</div>
        <p className="mt-6 text-center text-[11px] text-muted-foreground">{t("brandSub")}</p>
      </div>
    </main>
  );
}
