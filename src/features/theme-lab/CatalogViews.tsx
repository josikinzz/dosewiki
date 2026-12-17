"use client";

import type { ReactNode } from "react";
import type { ColorScheme } from "@/context/ThemeContext";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";
import { PanelBadge, PanelRow } from "./panelKit";
import {
  ESSENTIALS,
  PALETTE_GROUPS,
  getToken,
  isInertInTheme,
  tokenThemeScope,
  type PaletteToken,
} from "./paletteTokens";
import { getLengthSpec } from "./paletteTokensRadius";
import { fontChoiceForValue } from "./paletteTokensFonts";
import { angleValue, formatAngle, hueSwatchColor } from "./paletteTokensHues";
import { describeColor, parseChannelsToRgba, parseColorToRgba } from "./colorUtils";
import styles from "./ThemeLab.module.css";

export interface ColorGroup {
  key: string;
  value: string;
  ids: string[];
  firstIndex: number;
}

function ChangedMark() {
  return (
    <span className={styles.tokenDot} role="img" aria-label="changed">
      <Icon icon="lucide:pencil" size={10} />
    </span>
  );
}

export function TokenSwatch({ background }: { background: string }) {
  return (
    <span className={styles.tokenSwatch} aria-hidden="true">
      <span className={styles.tokenSwatchFill} style={{ background }} />
    </span>
  );
}

function RadiusSwatch({ value }: { value: string }) {
  return <span className={styles.radiusSwatch} style={{ borderRadius: value }} aria-hidden="true" />;
}

export function FontSwatch({ value }: { value: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-[1.125rem] w-[1.375rem] shrink-0 items-center justify-center rounded-[0.3125rem] border border-dose-border-strong text-[0.625rem] font-semibold leading-none"
      style={{ fontFamily: value || "inherit" }}
    >
      Aa
    </span>
  );
}

function HueSwatch({ value }: { value: string }) {
  return (
    <span
      aria-hidden="true"
      className="h-[1.125rem] w-[1.125rem] shrink-0 rounded-full border border-dose-border-strong"
      style={{ background: hueSwatchColor(Number(value)) }}
    />
  );
}

function ScopeBadge({ id }: { id: string }) {
  const scope = tokenThemeScope(id);
  return (
    <PanelBadge variant="outline" title={`Only affects the ${scope} theme`}>
      {scope} only
    </PanelBadge>
  );
}

interface RowProps {
  editor: ReactNode;
  id: string;
  label: string;
  display: string;
  swatch: string;
  kind?: PaletteToken["kind"];
  active: boolean;
  changed: boolean;
  inert: boolean;
  shared?: number;
  raw?: boolean;
  sharedTitle?: string;
  onSelect: () => void;
}

function TokenRow({
  editor,
  id,
  label,
  display,
  swatch,
  kind,
  active,
  changed,
  inert,
  shared = 1,
  raw = false,
  sharedTitle,
  onSelect,
}: RowProps) {
  return (
    <li>
      <PanelRow active={active} inert={inert} onClick={onSelect}>
        {kind === "length" ? (
          <RadiusSwatch value={swatch} />
        ) : kind === "font" ? (
          <FontSwatch value={swatch} />
        ) : kind === "angle" ? (
          <HueSwatch value={swatch} />
        ) : (
          <TokenSwatch background={swatch} />
        )}
        <span className={styles.tokenLabel}>
          {label}
          {raw && <PanelBadge variant="outline">raw</PanelBadge>}
          {inert && <ScopeBadge id={id} />}
          {shared > 1 && (
            <PanelBadge variant="default" title={sharedTitle}>
              ×{shared}
            </PanelBadge>
          )}
        </span>
        <span className={styles.tokenValue}>{display}</span>
        {changed && <ChangedMark />}
      </PanelRow>
      {active && editor}
    </li>
  );
}

function readout(token: PaletteToken | undefined, value: string) {
  if (token?.kind === "raw") {
    if (value.trim() === "none") return "none";
    if (value.includes("gradient(")) return "gradient";
    if (token.id.includes("shadow") || token.id.includes("elevation")) return "shadow";
  }
  if (token?.kind === "length") return lengthValue(token.id, value);
  if (token?.kind === "angle") return `${formatAngle(angleValue(token.id, value))}°`;
  if (token?.kind === "font") return fontChoiceForValue(value).label;
  const parsed =
    token?.kind === "channels" ? parseChannelsToRgba(value) : parseColorToRgba(value);
  return parsed ? describeColor(parsed) : value;
}

function lengthValue(id: string, value: string) {
  return value.trim() || getLengthSpec(id)?.fallback || "";
}

function EmptyResults() {
  return <p className={styles.mergedHint}>No colors match your search.</p>;
}

interface CatalogProps {
  editor: ReactNode;
  theme: ColorScheme;
  query: string;
  selectedToken: string | null;
  currentValue: (id: string) => string;
  isOverridden: (id: string) => boolean;
  onSelect: (id: string) => void;
}

function swatchFor(token: PaletteToken | undefined, value: string) {
  if (token?.kind === "channels") return `rgb(${value})`;
  if (token?.kind === "length") return lengthValue(token.id, value);
  if (token?.kind === "angle") return String(angleValue(token.id, value));
  if (token?.kind === "font") return fontChoiceForValue(value).stack;
  return value;
}

export function EssentialsView({
  editor,
  theme,
  query,
  selectedToken,
  currentValue,
  isOverridden,
  onSelect,
}: CatalogProps) {
  const groups = ESSENTIALS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        query.length === 0 ||
        item.label.toLowerCase().includes(query) ||
        item.id.toLowerCase().includes(query),
    ),
  })).filter((group) => group.items.length > 0);

  if (groups.length === 0) return <EmptyResults />;

  return (
    <>
      {groups.map((group) => (
        <section key={group.id} className={styles.group}>
          <div className={styles.essentialHead}>
            <span className={styles.groupTitle}>{group.title}</span>
          </div>
          {group.blurb && <p className={styles.essentialBlurb}>{group.blurb}</p>}
          <ul className={styles.tokenList}>
            {group.items.map((item) => {
              const token = getToken(item.id);
              if (!token) return null;
              const value = currentValue(item.id);
              return (
                <TokenRow
                  editor={editor}
                  key={item.id}
                  id={item.id}
                  label={item.label}
                  display={readout(token, value)}
                  swatch={swatchFor(token, value)}
                  kind={token.kind}
                  active={selectedToken === item.id}
                  changed={isOverridden(item.id)}
                  inert={isInertInTheme(item.id, theme)}
                  onSelect={() => onSelect(item.id)}
                />
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

interface SectionsProps extends CatalogProps {
  expanded: Set<string>;
  sharedCounts: Map<string, number>;
  onToggleGroup: (id: string) => void;
}

export function SectionsView({
  editor,
  theme,
  query,
  selectedToken,
  currentValue,
  isOverridden,
  onSelect,
  expanded,
  sharedCounts,
  onToggleGroup,
}: SectionsProps) {
  const matches = (token: PaletteToken) =>
    query.length === 0 ||
    token.label.toLowerCase().includes(query) ||
    token.id.toLowerCase().includes(query);

  const groups = PALETTE_GROUPS.map((group) => ({
    ...group,
    visibleTokens: group.tokens.filter(matches),
  })).filter((group) => group.visibleTokens.length > 0);

  if (groups.length === 0) return <EmptyResults />;

  return (
    <>
      {groups.map((group) => {
        const isOpen = query.length > 0 || expanded.has(group.id);
        return (
          <section key={group.id} className={styles.group}>
            <Button
              type="button"
              variant="ghost"
              size="auto"
              className={cn(
                styles.groupHeader,
                "w-full min-h-8 justify-start gap-2 rounded-none px-1.5 py-2 text-left text-[0.8125rem] font-semibold [@media(pointer:coarse)]:min-h-11",
              )}
              aria-expanded={isOpen}
              onClick={() => onToggleGroup(group.id)}
            >
              <span className={styles.groupTitle}>{group.title}</span>
              <span className={styles.groupCount}>{group.tokens.length}</span>
              <ExpandIndicator isExpanded={isOpen} className="theme-text-muted" />
            </Button>
            {isOpen && (
              <>
                {group.blurb && <p className={styles.groupBlurb}>{group.blurb}</p>}
                <ul className={styles.tokenList}>
                  {group.visibleTokens.map((token) => {
                    const value = currentValue(token.id);
                    return (
                      <TokenRow
                        editor={editor}
                        key={token.id}
                        id={token.id}
                        label={token.label}
                        display={readout(token, value)}
                        swatch={swatchFor(token, value)}
                        kind={token.kind}
                        raw={token.kind === "raw"}
                        shared={sharedCounts.get(token.id) ?? 1}
                        sharedTitle={`Shared by ${sharedCounts.get(token.id) ?? 1} tokens. Open the Identical view to edit them together.`}
                        active={selectedToken === token.id}
                        changed={isOverridden(token.id)}
                        inert={isInertInTheme(token.id, theme)}
                        onSelect={() => onSelect(token.id)}
                      />
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        );
      })}
    </>
  );
}

interface MergedProps {
  editor: ReactNode;
  groups: ColorGroup[];
  query: string;
  activeKey: string | null;
  theme: ColorScheme;
  onSelect: (repId: string) => void;
  isOverridden: (id: string) => boolean;
}

export function MergedView({
  editor,
  groups,
  query,
  activeKey,
  theme,
  onSelect,
  isOverridden,
}: MergedProps) {
  const visible = groups.filter((group) => {
    if (!query || group.key === activeKey) return true;
    if (group.value.toLowerCase().includes(query)) return true;
    return group.ids.some((id) => {
      const token = getToken(id);
      return token?.label.toLowerCase().includes(query) || token?.id.toLowerCase().includes(query);
    });
  });

  if (visible.length === 0) return <EmptyResults />;

  return (
    <ul className={styles.tokenList}>
      {visible.map((group) => {
        const parsed = parseColorToRgba(group.value);
        return (
          <TokenRow
            editor={editor}
            key={group.ids[0]}
            id={group.ids[0]}
            label={getToken(group.ids[0])?.label ?? group.ids[0]}
            display={parsed ? describeColor(parsed) : group.value}
            swatch={group.value}
            shared={group.ids.length}
            sharedTitle={`Editing all ${group.ids.length} of these tokens together.`}
            active={activeKey === group.key}
            changed={group.ids.some(isOverridden)}
            inert={group.ids.every((id) => isInertInTheme(id, theme))}
            onSelect={() => onSelect(group.ids[0])}
          />
        );
      })}
    </ul>
  );
}

export function channelSwatch(id: string, value: string) {
  return swatchFor(getToken(id), value);
}
