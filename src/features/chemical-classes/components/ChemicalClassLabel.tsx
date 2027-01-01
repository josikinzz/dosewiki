import { Icon } from "@/components/common/Icon";
import { icons } from "@/utils/iconNames";

/** Keeps a short closing abbreviation such as "(x-NBOMe)" in one piece. */
function UnbrokenEnding({ text }: { text: string }) {
  const ending = text.match(/\([^()]{1,12}\)$/)?.[0];
  if (!ending) return text;
  return <>{text.slice(0, -ending.length)}<span className="whitespace-nowrap">{ending}</span></>;
}

export function ChemicalClassName({ label }: { label: string }) {
  const prefix = label.match(/^.+(?:\)|oxy)(?=phenethylamine|amphetamine)/i)?.[0];
  if (!prefix) return <UnbrokenEnding text={label} />;

  return (
    <>
      {prefix}
      <wbr />
      <UnbrokenEnding text={label.slice(prefix.length)} />
    </>
  );
}

export function ChemicalClassLabel({
  label,
  count,
  crossReference = false,
}: {
  label: string;
  count: number;
  crossReference?: boolean;
}) {
  return (
    <span className="min-w-0 wrap-anywhere">
      <ChemicalClassName label={label} />
      {(count > 0 || crossReference) && (
        <span className="theme-text-faint whitespace-nowrap font-normal">
          {count > 0 && <>&nbsp;· {count}</>}
          {crossReference && (
            <Icon icon={icons.arrowRight} size={14} className="ms-1.5 inline-block rtl:rotate-180" />
          )}
        </span>
      )}
    </span>
  );
}
