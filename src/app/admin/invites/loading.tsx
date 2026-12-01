import { getTranslations } from "next-intl/server";
import { FatCatLoader } from "@/components/ui/fat-cat-loader";

export default async function AdminInvitesLoading() {
  const t = await getTranslations("common");

  return <FatCatLoader label={t("loading")} className="min-h-[55dvh]" />;
}
