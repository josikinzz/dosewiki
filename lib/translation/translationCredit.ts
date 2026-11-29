import "server-only";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import { approvedGlossaryLocales, approvedProofreadLocales } from "../../src/lib/auth/roles";
import type { ReviewTransaction } from "./reviewStore";
import {
  CREDIT_NAME_CURATED_MESSAGE,
  CREDIT_NAME_TAKEN_MESSAGE,
  creditNameKey,
  parseTranslationCreditName,
} from "./translationCreditName";

export { parseTranslationCreditName } from "./translationCreditName";

export type TranslationCreditSetting = { displayName: string | null; locales: string[] };

export class TranslationCreditError extends Error {
  constructor(message: string, readonly status = 400, readonly code = "TRANSLATION_CREDIT_INVALID") { super(message); }
}

const MEMBER_ID = 'SELECT "_id" FROM "memberships" WHERE "email" = lower($1)';

export async function readTranslationCredit(email: string): Promise<TranslationCreditSetting> {
  const rows = await getPostgresClient().sql<{ display_name: string; locales: string[] }>(
    `SELECT c."display_name", c."locales" FROM "translationCreditNames" c WHERE c."membership_id" = (${MEMBER_ID})`,
    [email],
  );
  return rows[0] ? { displayName: rows[0].display_name, locales: rows[0].locales ?? [] } : { displayName: null, locales: [] };
}

const CONTRIBUTED_LOCALES = `
  SELECT DISTINCT "locale" FROM "translationReviewHistory" WHERE "actor" = $1 AND "action" IN ('approve','page-approve')
  UNION
  SELECT DISTINCT "locale" FROM "translationSuggestions" WHERE "proposer" = $1 AND "status" IN ('accepted','edited')`;

type ProfileName = { displayName: string; key: string; aliases: unknown; membershipEmail: string | null };

async function curatedNameKeys(email: string): Promise<Set<string>> {
  const rows = await getPostgresClient().sql<ProfileName>('SELECT "displayName", "key", "aliases", "membershipEmail" FROM "contributorProfiles" WHERE "mergedIntoProfileId" IS NULL');
  const keys = new Set<string>();
  for (const row of rows) {
    if (row.membershipEmail && row.membershipEmail.toLowerCase() === email.toLowerCase()) continue;
    const aliases = Array.isArray(row.aliases) ? row.aliases.filter((alias): alias is string => typeof alias === "string") : [];
    for (const name of [row.displayName, row.key, ...aliases]) {
      const key = creditNameKey(name);
      if (key.length >= 2) keys.add(key);
    }
  }
  return keys;
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "23505";
}

export async function writeTranslationCredit(email: string, rawName: string | null): Promise<TranslationCreditSetting> {
  assertDataWritesNotFrozen("writeTranslationCredit");
  const parsed = parseTranslationCreditName(rawName);
  if (!parsed.ok) throw new TranslationCreditError((parsed as { message: string }).message);
  const displayName = parsed.displayName;
  const nameKey = displayName === null ? null : creditNameKey(displayName);
  if (nameKey !== null && (await curatedNameKeys(email)).has(nameKey)) throw new TranslationCreditError(CREDIT_NAME_CURATED_MESSAGE, 409, "TRANSLATION_CREDIT_RESERVED");
  try {
    return await getPostgresClient().sqlTransaction(async (tx) => {
      const member = (await tx.query(MEMBER_ID, [email])).rows[0] as { _id: string } | undefined;
      if (!member) throw new TranslationCreditError("Your membership was not found.", 404, "TRANSLATION_CREDIT_NO_MEMBER");
      if (displayName === null || nameKey === null) {
        await tx.query('DELETE FROM "translationCreditNames" WHERE "membership_id" = $1', [member._id]);
        return { displayName: null, locales: [] };
      }
      const taken = await tx.query('SELECT 1 FROM "translationCreditNames" WHERE "name_key" = $1 AND "membership_id" <> $2', [nameKey, member._id]);
      if (taken.rows.length) throw new TranslationCreditError(CREDIT_NAME_TAKEN_MESSAGE, 409, "TRANSLATION_CREDIT_TAKEN");
      const contributed = await tx.query(CONTRIBUTED_LOCALES, [email]);
      const locales = (contributed.rows as Array<{ locale: string }>).map((row) => row.locale).sort();
      await tx.query(
        `INSERT INTO "translationCreditNames" ("membership_id","display_name","name_key","locales","updated_at") VALUES ($1,$2,$3,$4::jsonb,$5)
         ON CONFLICT ("membership_id") DO UPDATE SET "display_name" = EXCLUDED."display_name", "name_key" = EXCLUDED."name_key", "locales" = EXCLUDED."locales", "updated_at" = EXCLUDED."updated_at"`,
        [member._id, displayName, nameKey, JSON.stringify(locales), Date.now()],
      );
      return { displayName, locales };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new TranslationCreditError(CREDIT_NAME_TAKEN_MESSAGE, 409, "TRANSLATION_CREDIT_TAKEN");
    throw error;
  }
}

export async function clearTranslationCredit(email: string): Promise<boolean> {
  assertDataWritesNotFrozen("clearTranslationCredit");
  const rows = await getPostgresClient().sql<{ membership_id: string }>(
    `DELETE FROM "translationCreditNames" WHERE "membership_id" = (${MEMBER_ID}) RETURNING "membership_id"`,
    [email],
  );
  return rows.length > 0;
}

type CreditEligibility = { role: string; glossaryLocales: unknown; proofreadLocales: unknown; bannedAt: string | null };

export function keepsTranslationCredit(member: CreditEligibility | undefined): boolean {
  if (!member || member.bannedAt) return false;
  return approvedGlossaryLocales(member).length > 0 || approvedProofreadLocales(member).length > 0;
}

export async function retireIneligibleTranslationCredit(email: string): Promise<boolean> {
  const member = (await getPostgresClient().sql<CreditEligibility>(
    'SELECT "role", "glossaryLocales", "proofreadLocales", "bannedAt" FROM "memberships" WHERE "email" = lower($1)',
    [email],
  ))[0];
  return keepsTranslationCredit(member) ? false : clearTranslationCredit(email);
}

export async function noteCreditLocaleInTransaction(tx: ReviewTransaction, email: string, locale: string): Promise<void> {
  await tx.query(
    `UPDATE "translationCreditNames" SET "locales" = "locales" || to_jsonb($2::text) WHERE "membership_id" = (${MEMBER_ID}) AND NOT ("locales" ? $2)`,
    [email, locale],
  );
}

export const PROPOSER_FALLBACK = "a proofreader";

export const PROPOSER_LABEL_SQL = `coalesce((SELECT c."display_name" FROM "memberships" m JOIN "translationCreditNames" c ON c."membership_id" = m."_id" WHERE m."email" = lower(PROPOSER)), '${PROPOSER_FALLBACK}')`;

export async function proposerLabelInTransaction(tx: ReviewTransaction, email: string): Promise<string> {
  const row = (await tx.query(`SELECT ${PROPOSER_LABEL_SQL.replace("PROPOSER", "$1")} AS label`, [email])).rows[0] as { label: string } | undefined;
  return row?.label ?? PROPOSER_FALLBACK;
}
