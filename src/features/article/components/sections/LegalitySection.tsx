import { memo, type ReactNode } from "react";
import { AppImage } from "@/components/common/AppImage";
import { msg } from "@/i18n/messages";
import { stripCitationTokens } from "@/lib/citations/citationTokens";
import type {
  CountryLegality,
  SubstanceArticle,
  USStateLegality,
} from "@/schema";
import {
  CANONICAL_STATUS_LABELS,
  type CanonicalLegalStatus,
} from "@/schema/substance/legalStatuses";
import worldMap from "@/data/geo/worldMap.generated.json";
import {
  getCountryCode,
  getNationalCountryCode,
} from "@/utils/data/countryCodes";
import usStateFlagMappings from "@data/substances/usStateFlagMappings.json";
import { buildFieldPath, EditableSlot, EditableValue } from "../../editing";
import { ArticleText, CitedText } from "../CitedText";
import { ArticleGapNotice } from "./ArticleGapNotice";
import {
  LegalityMapView,
  LegalitySectionView,
  ToneGroupHeading,
} from "./articleSectionViews.editor";
import { LegalityRowView } from "./LegalitySectionView.client";
import type { LegalityMapShape, LegalityTone } from "./LegalitySectionView";

type LegalityEntry = CountryLegality | USStateLegality;
const STATUS_COLORS: Record<CanonicalLegalStatus, LegalityTone> = {
  prohibited: "red",
  analog_covered: "red",
  precursor_controlled: "yellow",
  prescription_only: "blue",
  decriminalized: "green",
  legal_regulated: "green",
  unscheduled: "gray",
  restricted_other: "yellow",
};
const EXACT: Record<string, LegalityTone> = {
  Illegal: "red",
  Prohibited: "red",
  Banned: "red",
  Forbidden: "red",
  "Schedule I": "red",
  "Schedule I (CDSA)": "red",
  "Class A": "red",
  "Controlled (narcotic)": "red",
  "Illegal (NPSG)": "red",
  Controlled: "yellow",
  "Controlled substance": "yellow",
  "Controlled (Verzeichnis E)": "yellow",
  "Controlled (NpSG)": "yellow",
  Scheduled: "yellow",
  "Schedule II": "yellow",
  "Schedule III": "yellow",
  "Schedule III (CDSA)": "yellow",
  "Schedule IV": "yellow",
  "Schedule IV (CDSA)": "yellow",
  "Schedule V": "yellow",
  "Class B": "yellow",
  "Class C": "yellow",
  "Class D": "yellow",
  "Anlage I BtMG": "yellow",
  "Anlage II BtMG": "yellow",
  "Anlage III BtMG": "yellow",
  "Tabella I": "yellow",
  "Tabella II": "yellow",
  "Tabella III": "yellow",
  "Tabella IV": "yellow",
  "List I": "yellow",
  "List II": "yellow",
  "List III": "yellow",
  "Category 1": "yellow",
  "Category 2": "yellow",
  "Category 3": "yellow",
  "Prescription only": "blue",
  "Prescription required": "blue",
  "Medical use only": "blue",
  Regulated: "blue",
  Restricted: "blue",
  Legal: "green",
  Uncontrolled: "green",
  "Not controlled": "green",
  Decriminalized: "green",
  Unscheduled: "gray",
  "Not scheduled": "gray",
};
const PATTERNS: [RegExp, LegalityTone][] = [
  [/\billegal\b|\bprohibited\b|\bbanned\b|\bforbidden\b/i, "red"],
  [/\bclass\s*a\b/i, "red"],
  [/\bschedule\s*i\b(?!\s*i)/i, "red"],
  [/\bnarcotic\b/i, "red"],
  [/\bprescription\b|\bmedical\s*use\b/i, "blue"],
  [/\brestricted\b|\bregulated\b/i, "blue"],
  [/\bunscheduled\b|\bnot\s*scheduled\b/i, "gray"],
  [/\blegal\b|\buncontrolled\b|\bdecriminalized\b/i, "green"],
  [/\bnot\s*controlled\b/i, "green"],
  [/\bcontrolled\b|\bschedule\b|\bscheduled\b/i, "yellow"],
  [/\bclass\s*[b-z]\b/i, "yellow"],
  [/\banlage\b|\btabella\b|\blist\s*[ivx\d]/i, "yellow"],
  [/\bcategory\s*\d/i, "yellow"],
  [/\bverzeichnis\b|\bnpsg\b|\bbtmg\b/i, "yellow"],
];
const GROUPS: { tone: LegalityTone; label: string; title?: string }[] = [
  { tone: "red", label: msg("Illegal") },
  { tone: "yellow", label: msg("Controlled / restricted") },
  { tone: "blue", label: msg("Prescription") },
  { tone: "green", label: msg("Legal / decriminalized") },
  {
    tone: "gray",
    label: msg("Not scheduled"),
    title: msg("Not scheduled does not imply legal to possess or supply"),
  },
];

export function orderCountryLegalityEntries(
  entries: [string, CountryLegality][],
) {
  return [...entries].sort(([left], [right]) =>
    left === "United States"
      ? -1
      : right === "United States"
        ? 1
        : left.localeCompare(right),
  );
}

type MapGeometry = { id?: string; dot?: number[] };
const COUNTRY_SHAPES: Record<string, MapGeometry> = worldMap.countries;
const US_STATE_SHAPES: Record<string, MapGeometry> = worldMap.usStates;
const US_CITY_POINTS: Record<string, number[]> = worldMap.usCities;
const WORLD_SHAPES_HREF = `/maps/world-shapes.svg?v=${worldMap.shapesVersion}`;

function slug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function point(value?: number[]): [number, number] | undefined {
  return value ? [value[0], value[1]] : undefined;
}

function countryAnchorIds(entries: [string, CountryLegality][]) {
  const ids = new Map<string, string>();
  const seen = new Set<string>();
  for (const [name] of entries) {
    const code = getNationalCountryCode(name);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    ids.set(name, `legality-${code}`);
  }
  return ids;
}

function stateAnchorId(usAnchorId: string, state: string) {
  return `${usAnchorId}-${slug(state)}`;
}

function buildMapShapes(
  entries: [string, CountryLegality][],
  anchorIds: Map<string, string>,
  usStates: [string, USStateLegality][],
) {
  const shapes: LegalityMapShape[] = [];
  let federal: { anchorId: string; status: ReturnType<typeof badge> } | undefined;
  for (const [name, info] of entries) {
    const anchorId = anchorIds.get(name);
    const code = getNationalCountryCode(name);
    if (!anchorId || !code) continue;
    const resolved = badge(info);
    if (code === "us") {
      federal = { anchorId, status: resolved };
      continue;
    }
    const geometry = COUNTRY_SHAPES[code];
    if (!geometry) continue;
    shapes.push({
      key: code,
      anchorId,
      name,
      kind: "country",
      tone: resolved.tone,
      status: resolved.label,
      shapeId: geometry.id,
      dot: point(geometry.dot),
    });
  }
  if (!federal) return shapes;
  const federalLabel = federal.status.label;
  const differsFromFederal = (label: string) =>
    label !== federalLabel ? federalLabel : undefined;
  const stateInfo = new Map(usStates);
  for (const [state, geometry] of Object.entries(US_STATE_SHAPES)) {
    const info = stateInfo.get(state);
    const resolved = info ? badge(info) : federal.status;
    shapes.push({
      key: `us/${state}`,
      anchorId: info
        ? stateAnchorId(federal.anchorId, state)
        : federal.anchorId,
      name: state,
      kind: "state",
      tone: resolved.tone,
      status: resolved.label,
      federalStatus: info ? differsFromFederal(resolved.label) : undefined,
      inherited: !info,
      shapeId: geometry.id,
      dot: point(geometry.dot),
    });
  }
  for (const [state, info] of usStates) {
    for (const [city, cityInfo] of Object.entries(info.cities ?? {})) {
      const location = point(US_CITY_POINTS[`${state}/${city}`]);
      if (!location) continue;
      const resolved = badge(cityInfo);
      shapes.push({
        key: `us/${state}/${city}`,
        anchorId: `${stateAnchorId(federal.anchorId, state)}-${slug(city)}`,
        name: city,
        kind: "city",
        tone: resolved.tone,
        status: resolved.label,
        federalStatus: differsFromFederal(resolved.label),
        dot: location,
      });
    }
  }
  return shapes;
}

function badge(info: LegalityEntry) {
  const canonical = info.canonicalStatus;
  const raw = info.status ? stripCitationTokens(info.status) : "";
  let tone = canonical ? STATUS_COLORS[canonical] : EXACT[raw];
  if (!tone)
    tone = PATTERNS.find(([pattern]) => pattern.test(raw))?.[1] ?? "gray";
  return {
    tone,
    label: canonical ? CANONICAL_STATUS_LABELS[canonical] : raw,
    canonical,
    law: info.instrument?.trim() || info.designation?.trim(),
  };
}

function Row({
  article,
  name,
  info,
  variant,
  pathParts,
  flag,
  footer,
  anchorId,
}: {
  article: SubstanceArticle;
  name: string;
  info: LegalityEntry;
  variant: "country" | "state" | "city";
  pathParts?: readonly string[];
  flag?: ReactNode;
  footer?: ReactNode;
  anchorId?: string;
}) {
  const resolved = badge(info);
  const note = info.notes || "";
  const renderText =
    info.citationNeeded && note ? `${note} [citation-needed]` : note;
  const notesPath = pathParts
    ? buildFieldPath(...pathParts, "notes")
    : undefined;
  const cityBase = pathParts && variant === "state" ? pathParts : undefined;
  const cities =
    "cities" in info && info.cities ? Object.entries(info.cities) : [];
  const details = (
    <>
      {resolved.canonical && resolved.law ? (
        <div
          className="min-w-0 break-words border-s border-dose-border ps-2.5 text-xs leading-relaxed theme-text-secondary"
          data-testid="legality-instrument-citation"
        >
          <CitedText text={resolved.law} article={article} />
        </div>
      ) : null}
      {note ? (
        notesPath ? (
          <EditableValue
            as="div"
            label="{{name}} legality notes"
            labelValues={{ name }}
            path={notesPath}
            value={note}
          >
            <ArticleText
              as="div"
              text={renderText}
              article={article}
              tone="muted"
              className="mt-1 min-w-0 whitespace-pre-line wrap-anywhere"
            />
          </EditableValue>
        ) : (
          <ArticleText
            as="div"
            text={renderText}
            article={article}
            tone="muted"
            className="mt-1 min-w-0 whitespace-pre-line wrap-anywhere"
          />
        )
      ) : notesPath ? (
        <EditableSlot
          className="mt-1"
          emptyLabel="Add {{name}} legality notes"
          label="{{name}} legality notes"
          labelValues={{ name }}
          path={notesPath}
          value=""
        />
      ) : null}
      {cities.length ? (
        <div
          className="mt-3 space-y-1 border-l border-dose-border pl-2"
          data-testid="legality-city-list"
        >
          {cities.map(([city, cityInfo]) => (
            <Row
              key={city}
              anchorId={
                anchorId && variant === "state"
                  ? `${anchorId}-${slug(city)}`
                  : undefined
              }
              article={article}
              name={city}
              info={cityInfo}
              variant="city"
              pathParts={cityBase ? [...cityBase, "cities", city] : undefined}
            />
          ))}
        </div>
      ) : null}
      {footer}
    </>
  );
  return (
    <LegalityRowView
      anchorId={anchorId}
      name={name}
      variant={variant}
      flag={flag}
      statusTone={resolved.tone}
      statusTitle={resolved.label}
      statusLabel={
        resolved.canonical ? (
          resolved.label
        ) : info.status ? (
          <CitedText text={info.status} article={article} />
        ) : undefined
      }
      hasDetails={Boolean(
        note.trim() ||
        cities.length ||
        footer ||
        (resolved.canonical && resolved.law),
      )}
      details={details}
    />
  );
}

function States({
  article,
  note,
  states,
  usAnchorId,
}: {
  article: SubstanceArticle;
  note?: string;
  states: [string, USStateLegality][];
  usAnchorId?: string;
}) {
  return (
    <div className="mt-4 pt-4">
      <div className="theme-horizontal-divider mb-3" />
      <div className="mb-3 type-chip-label font-mono theme-text-muted">
        {msg("By state")}
      </div>
      {note ? (
        <div
          className="mb-4 min-w-0 break-words text-sm leading-relaxed theme-text-muted"
          data-testid="us-states-summary"
        >
          <EditableValue
            as="div"
            label="US states legality summary"
            path="legality.usStatesNote"
            value={note}
          >
            <CitedText text={note} article={article} />
          </EditableValue>
        </div>
      ) : (
        <EditableSlot
          className="mb-4"
          emptyLabel="Add a US states legality summary"
          label="US states legality summary"
          path="legality.usStatesNote"
          value=""
        />
      )}
      <div className="space-y-1">
        {states.map(([name, info]) => {
          const file =
            usStateFlagMappings[name as keyof typeof usStateFlagMappings];
          return (
            <Row
              key={name}
              article={article}
              name={name}
              info={info}
              variant="state"
              anchorId={
                usAnchorId ? stateAnchorId(usAnchorId, name) : undefined
              }
              flag={
                file ? (
                  <AppImage
                    src={`/flags/us/${file}`}
                    alt=""
                    width={24}
                    height={16}
                    loading="lazy"
                    unoptimized
                    className="h-4 w-6 shrink-0 overflow-hidden rounded-sm object-cover object-center"
                  />
                ) : undefined
              }
              pathParts={["legality", "usStates", name]}
            />
          );
        })}
      </div>
    </div>
  );
}

export const LegalitySection = memo(function LegalitySection({
  article,
}: {
  article: SubstanceArticle;
}) {
  const legality = article.legality;
  const countries = orderCountryLegalityEntries(
    Object.entries(legality.countries),
  );
  const states = Object.entries(legality.usStates ?? {});
  if (!legality.international.length && !countries.length && !states.length)
    return <ArticleGapNotice article={article} section="legality" />;
  const international = legality.international.length ? (
    <div className="space-y-2 max-w-[var(--article-prose-measure,62ch)] text-sm">
      {legality.international.map((item, index) => (
        <EditableValue
          key={index}
          as="div"
          label="International legality entry {{n}}"
          labelValues={{ n: index + 1 }}
          path={buildFieldPath("legality", "international", index)}
          value={item}
        >
          <ArticleText text={item} article={article} />
        </EditableValue>
      ))}
    </div>
  ) : undefined;
  const anchorIds = countryAnchorIds(countries);
  const mapShapes = buildMapShapes(countries, anchorIds, states);
  const groups = GROUPS.map((group) => ({
    ...group,
    entries: countries.filter(([, info]) => badge(info).tone === group.tone),
  })).filter((group) => group.entries.length);
  const countryGroups =
    countries.length || states.length ? (
      <div className="space-y-6">
        {groups.map((group) => (
          <section key={group.tone} className="min-w-0">
            <ToneGroupHeading
              label={group.label}
              count={group.entries.length}
              title={group.title}
            />
            <div className="min-w-0 sm:flex sm:gap-10">
              {[
                group.entries.slice(0, Math.ceil(group.entries.length / 2)),
                group.entries.slice(Math.ceil(group.entries.length / 2)),
              ].map((column, index) => (
                <div key={index} className="min-w-0 sm:w-0 sm:flex-1">
                  {column.map(([name, info]) => {
                    const code = getCountryCode(name);
                    return (
                      <div key={name} className="min-w-0">
                        <Row
                          article={article}
                          name={name}
                          info={info}
                          variant="country"
                          anchorId={anchorIds.get(name)}
                          pathParts={["legality", "countries", name]}
                          flag={
                            code ? (
                              <AppImage
                                src={`/flags/${code}.svg`}
                                alt=""
                                width={24}
                                height={24}
                                className="theme-country-flag h-5 w-5 shrink-0"
                              />
                            ) : undefined
                          }
                          footer={
                            name === "United States" && states.length ? (
                              <States
                                usAnchorId={anchorIds.get(name)}
                                article={article}
                                note={legality.usStatesNote}
                                states={states}
                              />
                            ) : undefined
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    ) : undefined;
  const map = mapShapes.length ? (
    <LegalityMapView
      width={worldMap.width}
      height={worldMap.height}
      shapesHref={WORLD_SHAPES_HREF}
      shapes={mapShapes}
      legend={GROUPS.filter((group) =>
        mapShapes.some((shape) => shape.tone === group.tone),
      )}
    />
  ) : undefined;
  return (
    <LegalitySectionView
      map={map}
      internationalContent={international}
      countryGroups={countryGroups}
    />
  );
});
