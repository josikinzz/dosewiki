import type { ReactNode } from "react";
import { isRtlLocale } from "@/i18n/localeDirection";

const JOINT = "'′,.°:/_+\\\\\\-‐‑–";
const WORD = `(?=[0-9${JOINT}]*[A-Za-z])[A-Za-z0-9](?:[A-Za-z0-9${JOINT}]*[A-Za-z0-9])?`;

/** A Latin name and the words that run on from it, such as "5-HT2A" or "4-AcO-MET fumarate". */
const LATIN_NAME = new RegExp(`(?<![A-Za-z0-9])${WORD}(?: ${WORD})*`, "g");

/**
 * Keeps names such as 4-AcO-MET in order, with Latin digits, on right-to-left
 * pages. `lang="en"` matters: the Persian font draws every ASCII digit as a
 * Persian one. Names without digits already read correctly. Left-to-right
 * pages get the same string back.
 */
export function isolateLatinNames(locale: string | null | undefined, text: string): ReactNode {
  if (!/\d/.test(text) || !isRtlLocale(locale)) return text;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(LATIN_NAME)) {
    if (!/\d/.test(match[0])) continue;
    nodes.push(text.slice(cursor, match.index));
    nodes.push(<bdi key={match.index} lang="en" dir="ltr">{match[0]}</bdi>);
    cursor = match.index + match[0].length;
  }
  return nodes.length ? [...nodes, text.slice(cursor)] : text;
}

/** Keeps one dose, date or author in a line of facts from mixing with its neighbours. */
export function isolateFact(locale: string | null | undefined, fact: ReactNode): ReactNode {
  return isRtlLocale(locale) ? <bdi>{fact}</bdi> : fact;
}
