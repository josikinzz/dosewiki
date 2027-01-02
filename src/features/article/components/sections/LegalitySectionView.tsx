import type { ReactNode } from "react";
import { ArticleSection } from "@/components/common/ArticleSection";
import { SUBSTANCE_SECTION_ICONS } from "@/schema/substance/sectionManifest";
import type { Translate } from "@/i18n/messages";
import { LegalityMapPanel } from "./LegalityMapPanel.client";

export type LegalityTone = "red" | "yellow" | "blue" | "green" | "gray";
export type LegalityRowVariant = "country" | "state" | "city";

export type LegalityMapShape = {
  key: string;
  anchorId: string;
  name: string;
  kind: "country" | "state" | "city";
  tone: LegalityTone;
  status: string;
  federalStatus?: string;
  inherited?: boolean;
  shapeId?: string;
  dot?: [number, number];
};

const MAP_DOT_RADIUS = { country: 3.5, state: 2.2, city: 1.8 } as const;

function mapStatus(t: Translate, shape: LegalityMapShape) {
  if (!shape.status) return "";
  const status = t(shape.status);
  // These messages open with the region's name, which the map shows apart.
  const afterName = (text: string) => text.replace(/^[\s:\uff1a]+/, "");
  if (shape.inherited)
    return afterName(t("{{name}}: {{status}} (federal law, no state entry)", { name: "", status }));
  if (shape.federalStatus)
    return afterName(t("{{name}}: {{status}} (federal: {{federal}})", {
      name: "",
      status,
      federal: t(shape.federalStatus),
    }));
  return status;
}

export interface LegalityMapViewProps {
  width: number;
  height: number;
  shapesHref: string;
  shapes: LegalityMapShape[];
  legend: { tone: LegalityTone; label: string }[];
  /** Countries with an outline but no entry, by ISO code. */
  blankCodes?: string[];
}

export function LegalityMapViewMarkup({
  width,
  height,
  shapesHref,
  shapes,
  legend,
  blankCodes = [],
  t,
}: LegalityMapViewProps & { t: Translate }) {
  const regionProps = (shape: LegalityMapShape) => ({
    href: `#${shape.anchorId}`,
    tabIndex: -1,
    className: "theme-legality-map-country",
    "data-badge-tone": shape.tone,
    "data-map-kind": shape.kind,
    "data-map-name": t(shape.name),
    "data-map-status": mapStatus(t, shape),
    "data-map-flag": shape.kind === "country" ? `/flags/${shape.key}.svg` : undefined,
  });
  return (
    <LegalityMapPanel
      aspectRatio={width / height}
      viewBox={`0 0 ${width} ${height}`}
      shapesHref={shapesHref}
      blankCodes={blankCodes}
      legend={
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs theme-text-muted">
          {legend.map((item) => (
            <span key={item.tone} className="inline-flex items-center gap-2">
              <span
                aria-hidden
                className="theme-legality-map-swatch"
                data-badge-tone={item.tone}
              />
              {t(item.label)}
            </span>
          ))}
          <span className="inline-flex items-center gap-2">
            <span aria-hidden className="theme-legality-map-swatch" />
            {t("Nothing on file")}
          </span>
        </div>
      }
    >
      <div
        className="relative w-full"
        style={{ aspectRatio: `${width} / ${height}` }}
      >
        <div
          aria-hidden
          className="theme-legality-map-borders absolute inset-0"
        />
        <svg
          aria-hidden
          viewBox={`0 0 ${width} ${height}`}
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          {shapes.map((shape) =>
            shape.shapeId ? (
              <a
                key={shape.key}
                {...regionProps(shape)}
              >
                <use href={`${shapesHref}#${shape.shapeId}`} />
              </a>
            ) : null,
          )}
          {shapes.map((shape) =>
            shape.dot ? (
              <a
                key={`${shape.key}:dot`}
                {...regionProps(shape)}
              >
                <circle
                  cx={shape.dot[0]}
                  cy={shape.dot[1]}
                  r={MAP_DOT_RADIUS[shape.kind]}
                />
              </a>
            ) : null,
          )}
        </svg>
      </div>
    </LegalityMapPanel>
  );
}

export interface LegalitySectionViewProps {
  map?: ReactNode;
  internationalContent?: ReactNode;
  countryGroups?: ReactNode;
}

export function LegalitySectionViewMarkup({
  map,
  internationalContent,
  countryGroups,
  t,
}: LegalitySectionViewProps & { t: Translate }) {
  return (
    <ArticleSection
      id="legality"
      icon={SUBSTANCE_SECTION_ICONS.legality}
      heading={t("Legality")}
    >
      {map}
      {internationalContent ? (
        <ArticleSection.Group
          icon="lucide:globe"
          heading={t("International")}
          className="mb-4"
          headingClassName="font-semibold normal-case tracking-normal"
        >
          {internationalContent}
        </ArticleSection.Group>
      ) : null}
      {countryGroups ? (
        <ArticleSection.Group
          icon="lucide:map-pin"
          heading={t("By Country")}
          className="mt-4"
          headingClassName="font-semibold normal-case tracking-normal"
        >
          {countryGroups}
        </ArticleSection.Group>
      ) : null}
    </ArticleSection>
  );
}

export interface ToneGroupHeadingProps {
  label: string;
  count: number;
  title?: string;
}

export function ToneGroupHeadingMarkup({
  label,
  count,
  title,
  t,
}: ToneGroupHeadingProps & { t: Translate }) {
  return (
    <div
      className="mb-1 flex items-center gap-2"
      title={title ? t(title) : undefined}
    >
      <span className="type-chip-label theme-text-muted">
        {t(label)}
      </span>
      <span className="text-xs tabular-nums theme-text-secondary">
        {count}
      </span>
      <div aria-hidden className="theme-horizontal-divider flex-1" />
    </div>
  );
}
