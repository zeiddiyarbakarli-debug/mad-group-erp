import type { ReactNode } from "react";
import { Building2, Check, Languages, MapPin, ShieldCheck } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

export function AuthLayout({ children, eyebrow }: { children: ReactNode; eyebrow: string }) {
  const { t, toggleLanguage } = useLanguage();
  return (
    <main className="grid min-h-screen bg-card lg:grid-cols-[1.08fr_0.92fr]">
      <section className="blueprint-grid relative hidden overflow-hidden bg-anthracite p-12 text-anthracite-foreground lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -end-24 top-1/3 size-96 rounded-full border border-white/10" />
        <div className="absolute -end-10 top-[42%] size-64 rounded-full border border-white/10" />
        <div className="relative flex items-start justify-between">
          <div>
            <p className="text-2xl font-semibold tracking-[0.16em] text-white" dir="ltr">
              MAD Group
            </p>
            <p className="mt-2 text-xs text-slate-400">{t("brandSub")}</p>
          </div>
          <span className="border border-white/15 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-slate-300">
            EST. DAMASCUS
          </span>
        </div>
        <div className="relative max-w-xl">
          <div className="mb-8 flex size-14 items-center justify-center border border-white/20 bg-white/5">
            <Building2 className="size-6" strokeWidth={1.5} />
          </div>
          <p className="mb-4 text-xs font-medium uppercase tracking-[0.24em] text-slate-400">
            {eyebrow}
          </p>
          <h1 className="text-5xl font-semibold leading-[1.25] tracking-tight text-white">
            {t("location")}
          </h1>
          <p className="mt-6 max-w-md text-base leading-8 text-slate-300">
            {t("brandSub")}. {t("sampleData")}.
          </p>
          <div className="mt-10 grid grid-cols-3 gap-5 border-t border-white/10 pt-7">
            {["Development", "Finishing", "Client Portal"].map((item, index) => (
              <div key={item}>
                <span className="numeric text-xs text-slate-500">0{index + 1}</span>
                <p className="mt-2 text-xs text-slate-300" dir="ltr">
                  {item}
                </p>
              </div>
            ))}
          </div>
        </div>
        <div className="relative flex items-center gap-6 text-xs text-slate-400">
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-4" /> Role-based access
          </span>
          <span className="flex items-center gap-2">
            <MapPin className="size-4" /> Marota City
          </span>
        </div>
      </section>
      <section className="relative flex min-h-screen items-center justify-center bg-background px-5 py-16 sm:px-10">
        <button
          onClick={toggleLanguage}
          className="absolute end-5 top-5 flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:end-8 sm:top-8"
        >
          <Languages className="size-4" />
          {t("language")}
        </button>
        <div className="w-full max-w-md">
          <div className="mb-12 lg:hidden">
            <p className="text-xl font-semibold tracking-[0.14em]" dir="ltr">
              MAD Group
            </p>
            <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              <MapPin className="size-3.5" />
              {t("location")}
            </p>
          </div>
          {children}
          <div className="mt-10 flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
            <Check className="size-3.5" /> Secure, admin-managed access
          </div>
        </div>
      </section>
    </main>
  );
}
