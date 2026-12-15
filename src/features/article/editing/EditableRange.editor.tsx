"use client";

import { doseRangeTransformer, durationStageTransformer } from "@/data/schema/transformers";
import type { DoseRange, DurationStage } from "@/schema";
import { EditableValue } from "./EditableValue";

// Keep structured parsers and staff commit controls out of the reader bundle.
export default function EditableRange({ kind, path, bounds, route, label, children }: {
  kind: "dose" | "duration";
  path: string;
  bounds: DoseRange | DurationStage | null | undefined;
  route: string;
  label: string;
  children: string;
}) {
  const dose = kind === "dose";
  const transformer = dose ? doseRangeTransformer : durationStageTransformer;
  return (
    <EditableValue<DoseRange | DurationStage>
      emptyLabel={dose ? "Add {{tier}} dose" : "Add {{stage}} duration"}
      format={transformer.toForm}
      label={dose ? "{{route}} {{tier}} dose" : "{{route}} {{stage}} duration"}
      labelValues={dose ? { route, tier: label.toLowerCase() } : { route, stage: label.toLowerCase() }}
      parse={transformer.toSchema}
      parseErrorLabel={dose ? "Enter a dose like 10-20 mg, 10+ mg, or <20 mg." : "Enter a duration like 30-60 minutes, 2+ hours, or <30 minutes."}
      citeHint={dose ? "Cite this dose in the route notes." : "Cite this duration in the route notes."}
      path={path}
      value={{ min: bounds?.min ?? null, max: bounds?.max ?? null, unit: bounds?.unit ?? "" }}
    >
      {children}
    </EditableValue>
  );
}
