import { getLocale } from "next-intl/server";
import { ReconcileView } from "@/components/reconcile/reconcile-view";
import { getDb } from "@/db";
import { requireAuthorizedSessionOrRedirect } from "@/lib/auth-guard";
import { getSettingsOverview } from "@/services/settings";

export default async function ReconcilePage() {
  const session = await requireAuthorizedSessionOrRedirect();
  const [rawLocale, overview] = await Promise.all([
    getLocale(),
    getSettingsOverview(getDb(), session.userId),
  ]);

  const locale: "th" | "en" = rawLocale === "en" ? "en" : "th";

  return (
    <ReconcileView
      initialWallets={overview.wallets}
      initialCategories={overview.categories}
      locale={locale}
    />
  );
}
