import "server-only";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import type { ReviewTransaction } from "./reviewStore";
import { TRANSLATION_CREDIT_NAME_MAX, TRANSLATION_CREDIT_NAME_MIN } from "./translationCreditName";

export { parseTranslationCreditName } from "./translationCreditName";

export type TranslationCreditSetting = { displayName: string | null; locales: string[] };

export async function readTranslationCredit(email: string): Promise<TranslationCreditSetting> {
  const rows = await getPostgresClient().sql<{ display_name: string; locales: string[] }>(
    'SELECT "display_name", "locales" FROM "translationCreditNames" WHERE "email" = $1',
    [email],
  );
  return rows[0] ? { displayName: rows[0].display_name, locales: rows[0].locales ?? [] } : { displayName: null, locales: [] };
}

const CONTRIBUTED_LOCALES = `
  SELECT DISTINCT "locale" FROM "translationReviewHistory" WHERE "actor" = $1 AND "action" IN ('approve','page-approve')
  UNION
  SELECT DISTINCT "locale" FROM "translationSuggestions" WHERE "proposer" = $1 AND "status" IN ('accepted','edited')`;

export async function writeTranslationCredit(email: string, displayName: string | null): Promise<TranslationCreditSetting> {
  assertDataWritesNotFrozen("writeTranslationCredit");
  if (displayName !== null && (displayName.length < TRANSLATION_CREDIT_NAME_MIN || displayName.length > TRANSLATION_CREDIT_NAME_MAX)) {
    throw new Error("Invalid credit name.");
  }
  return getPostgresClient().sqlTransaction(async (tx) => {
    if (displayName === null) {
      await tx.query('DELETE FROM "translationCreditNames" WHERE "email" = $1', [email]);
      return { displayName: null, locales: [] };
    }
    const contributed = await tx.query(CONTRIBUTED_LOCALES, [email]);
    const locales = (contributed.rows as Array<{ locale: string }>).map((row) => row.locale).sort();
    await tx.query(
      `INSERT INTO "translationCreditNames" ("email","display_name","locales","updated_at") VALUES ($1,$2,$3::jsonb,$4)
       ON CONFLICT ("email") DO UPDATE SET "display_name" = EXCLUDED."display_name", "locales" = EXCLUDED."locales", "updated_at" = EXCLUDED."updated_at"`,
      [email, displayName, JSON.stringify(locales), Date.now()],
    );
    return { displayName, locales };
  });
}

export async function noteCreditLocaleInTransaction(tx: ReviewTransaction, email: string, locale: string): Promise<void> {
  await tx.query(
    `UPDATE "translationCreditNames" SET "locales" = "locales" || to_jsonb($2::text) WHERE "email" = $1 AND NOT ("locales" ? $2)`,
    [email, locale],
  );
}

export async function readCommunityTranslationCredits(locale: string): Promise<string[]> {
  const rows = await getPostgresClient().sql<{ display_name: string }>(
    'SELECT "display_name" FROM "translationCreditNames" WHERE "locales" ? $1 ORDER BY "display_name" LIMIT 200',
    [locale],
  );
  return [...new Set(rows.map((row) => row.display_name))];
}
