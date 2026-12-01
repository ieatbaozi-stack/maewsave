import { getTranslations } from "next-intl/server";
import { AnimatedGradientBackground } from "@/components/ui/animated-gradient-background";
import { FatCatLoader } from "@/components/ui/fat-cat-loader";

export default async function SignInLoading() {
  const t = await getTranslations("common");

  return (
    <main className="relative isolate flex min-h-dvh flex-col justify-center overflow-hidden bg-canvas px-4 pt-safe pb-safe">
      <AnimatedGradientBackground
        Breathing={false}
        startingGap={125}
        topOffset={0}
      />
      <div className="relative z-10">
        <FatCatLoader label={t("loading")} fullscreen />
      </div>
    </main>
  );
}
