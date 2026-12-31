import type { ReactNode } from "react";

interface CategoryIntroFrameProps {
  activeTab: string;
  showDivider?: boolean;
  children: ReactNode;
}

export function CategoryIntroFrame({ activeTab, showDivider = true, children }: CategoryIntroFrameProps) {
  return (
    <section
      key={activeTab}
      aria-label="Substance index tab introduction"
      className="theme-section-card-enter mx-auto mt-6 flex max-w-[70ch] flex-col px-4 text-start sm:mt-7"
    >
      {showDivider ? <span aria-hidden className="theme-horizontal-divider" /> : null}

      <div className={showDivider ? "mt-4" : undefined}>{children}</div>
    </section>
  );
}
