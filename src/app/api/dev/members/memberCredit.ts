import { publishPublicCache } from "@server/next/publishPublicCache";
import { clearTranslationCredit, retireIneligibleTranslationCredit } from "@server/translation/translationCredit";
import { TRANSLATION_CREDIT_TARGETS } from "../translation-credit/creditRoutes";

async function republishWhen(cleared: boolean) {
  return cleared ? publishPublicCache({ targets: TRANSLATION_CREDIT_TARGETS, source: "manual" }) : [];
}

export async function retireCreditAfterAccessChange(email: string) {
  return republishWhen(await retireIneligibleTranslationCredit(email));
}

export async function clearMemberCredit(email: string) {
  const cleared = await clearTranslationCredit(email);
  return { cleared, publication: await republishWhen(cleared) };
}
