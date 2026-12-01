import { getTranslations } from "next-intl/server";
import { FatCatLoader } from "@/components/ui/fat-cat-loader";

export default async function ProtectedLoading() {
  const t = await getTranslations("common");

  return <FatCatLoader label={t("loading")} className="min-h-[55dvh]" />;
}
