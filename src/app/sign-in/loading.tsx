import { getTranslations } from "next-intl/server";
import { AnimatedGradientBackground } from "@/components/ui/animated-gradient-background";
import { FatCatLoader } from "@/components/ui/fat-cat-loader";

export default async function SignInLoading() {
  const t = await getTranslations("common");

  return (
    <main className="relative isolate overflow-hidden bg-canvas">
      <AnimatedGradientBackground
        Breathing={false}
        startingGap={125}
        topOffset={0}
      />
      <FatCatLoader
        label={t("loading")}
        fullscreen
        className="relative z-10"
      />
    </main>
  );
}
