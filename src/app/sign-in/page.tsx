import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { SignInAmbientShell } from "@/components/auth/sign-in-ambient-shell";
import { SignInCardActions } from "@/components/auth/sign-in-card-actions";
import { MaewsaveMark } from "@/components/brand/maewsave-mark";
import { PreferencesControls } from "@/components/settings/preferences-controls";
import { getAuthorizedSession } from "@/lib/auth-guard";

export const dynamic = "force-dynamic";

const signInSearchParamsSchema = z.object({
  error: z.union([z.string(), z.array(z.string())]).optional(),
});

interface SignInPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  let existingSession = null;
  try {
    existingSession = await getAuthorizedSession();
  } catch {
    existingSession = null;
  }

  if (existingSession) {
    redirect("/");
  }

  const parsedSearchParams = signInSearchParamsSchema.safeParse(await searchParams);
  const rawError = parsedSearchParams.success ? parsedSearchParams.data.error : undefined;
  const initialErrorCode = Array.isArray(rawError) ? rawError[0] : rawError;

  const tAuth = await getTranslations("auth");
  const tBrand = await getTranslations("brand");

  return (
    <SignInAmbientShell
      brandMark={<MaewsaveMark size={36} decorative />}
      brandName={tBrand("name")}
      signInTitle={tAuth("signInTitle")}
      signInDescription={tAuth("signInDescription")}
      actions={<SignInCardActions initialErrorCode={initialErrorCode} />}
      preferences={<PreferencesControls />}
    />
  );
}
