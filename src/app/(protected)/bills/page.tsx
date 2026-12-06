import { getLocale } from "next-intl/server";
import { BillsView } from "@/components/bills/bills-view";
import { getDb } from "@/db";
import { requireAuthorizedSessionOrRedirect } from "@/lib/auth-guard";
import { getBillsOverview } from "@/services/recurring";

export default async function BillsPage() {
  const session = await requireAuthorizedSessionOrRedirect();
  const [rawLocale, overview] = await Promise.all([
    getLocale(),
    getBillsOverview(getDb(), session.userId),
  ]);

  const locale: "th" | "en" = rawLocale === "en" ? "en" : "th";

  return <BillsView initialOverview={overview} locale={locale} />;
}
