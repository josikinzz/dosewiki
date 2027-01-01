import { Icon } from "@/components/common/Icon";
import { cn } from "@/lib/utils";
import { COVERAGE_GLYPHS, GLYPH_SIZE } from "./coverageGlyphs";
import {
  COVERAGE_CITATION_DISPLAY,
  COVERAGE_CONTENT_DISPLAY,
  COVERAGE_REVIEW_DISPLAY,
  COVERAGE_STUB_DISPLAY,
  COVERAGE_TONE_CLASS,
  type CoverageStatusDisplay,
} from "./coverageStatusDisplay";

function LegendRow({ display }: { display: CoverageStatusDisplay }) {
  const toneClass = COVERAGE_TONE_CLASS[display.tone];

  return (
    <li className="flex items-baseline gap-3">
      <span className="flex w-4 shrink-0 justify-center">
        {display.glyph ? (
          <Icon
            icon={COVERAGE_GLYPHS[display.glyph]}
            size={GLYPH_SIZE}
            className={cn("block translate-y-0.5", toneClass)}
          />
        ) : (
          <span aria-hidden className={toneClass}>
            {display.mark ?? " "}
          </span>
        )}
      </span>
      <span className="min-w-0">
        <span className="theme-text-primary text-sm font-semibold">
          {display.label}
        </span>{" "}
        <span className="theme-text-faint text-sm">{display.description}</span>
      </span>
    </li>
  );
}

export function CoverageLegend() {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <div>
        <h3 className="theme-text-faint mb-3 type-meta-label">
          Content coverage
        </h3>
        <ul className="space-y-2">
          {Object.entries(COVERAGE_CONTENT_DISPLAY).map(([key, display]) => (
            <LegendRow key={key} display={display} />
          ))}
        </ul>
      </div>
      <div>
        <h3 className="theme-text-faint mb-3 type-meta-label">
          Citation coverage
        </h3>
        <ul className="space-y-2">
          {Object.entries(COVERAGE_CITATION_DISPLAY).map(([key, display]) => (
            <LegendRow key={key} display={display} />
          ))}
        </ul>
      </div>
      <div>
        <h3 className="theme-text-faint mb-3 type-meta-label">
          Article columns
        </h3>
        <ul className="space-y-2">
          <li className="flex items-baseline gap-3">
            <span className="theme-text-faint flex w-4 shrink-0 justify-center text-xs tabular-nums">
              /
            </span>
            <span className="min-w-0">
              <span className="theme-text-primary text-sm font-semibold">
                Routes
              </span>{" "}
              <span className="theme-text-faint text-sm">
                Routes with an empty dose or duration table.
              </span>
            </span>
          </li>
          {Object.entries(COVERAGE_STUB_DISPLAY).map(([key, display]) => (
            <LegendRow key={key} display={display} />
          ))}
          {Object.entries(COVERAGE_REVIEW_DISPLAY).map(([key, display]) => (
            <LegendRow key={key} display={display} />
          ))}
        </ul>
      </div>
    </div>
  );
}
