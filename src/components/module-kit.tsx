import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useAuth, type AppRole } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import type { CurrencyFlow } from "@/lib/ledger";
import { useOverrides, type Resource } from "@/lib/modules";
import type { Currency } from "@/lib/payments";
import { PageHeader } from "@/components/erp";

export const pageHead = (title: string) => () => ({
  meta: [
    { title: `${title} | MAD Group` },
    { name: "description", content: `${title} — MAD Group internal ERP.` },
    { property: "og:title", content: `${title} | MAD Group` },
    { property: "og:description", content: `${title} — MAD Group internal ERP.` },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ],
});

/** Page frame for a module: checks the role and any override before showing anything. */
export function ModulePage({
  roles,
  resource,
  title,
  description,
  actions,
  children,
}: {
  roles: AppRole[];
  resource: Resource;
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const { role } = useAuth();
  const { hidden } = useOverrides();
  if (!role || !roles.includes(role) || hidden(resource))
    return (
      <div className="card-surface p-10 text-center" role="alert">
        <ShieldAlert className="mx-auto size-7 text-muted-foreground" />
        <p className="mt-4 text-sm text-muted-foreground">{t("accessDenied")}</p>
      </div>
    );
  return (
    <>
      <div className="no-print">
        <PageHeader title={title} {...(description ? { description } : {})} actions={actions} />
      </div>
      {children}
    </>
  );
}

/** In, out and balance, one card per currency. The two currencies are never combined. */
export function FlowCards({ totals }: { totals: Record<Currency, CurrencyFlow> }) {
  const { t, language } = useLanguage();
  return (
    <div className="mb-5 grid gap-4 sm:grid-cols-2">
      {(["USD", "SYP"] as const).map((currency) => (
        <article key={currency} className="card-surface p-5">
          <p className="text-xs font-semibold text-muted-foreground">{currency}</p>
          <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-[11px] text-muted-foreground">{t("cashIn")}</dt>
              <dd className="numeric font-semibold">
                {formatMoney(totals[currency].in, currency, language)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">{t("cashOut")}</dt>
              <dd className="numeric font-semibold">
                {formatMoney(totals[currency].out, currency, language)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">{t("balance")}</dt>
              <dd className="numeric font-semibold text-foreground">
                {formatMoney(totals[currency].balance, currency, language)}
              </dd>
            </div>
          </dl>
        </article>
      ))}
    </div>
  );
}

export const currencyOptions = [
  { value: "USD", label: "USD" },
  { value: "SYP", label: "SYP" },
];
