"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";

const MailingListInviteDialog = dynamic(() =>
  import("./MailingListInviteDialog").then((module) => module.MailingListInviteDialog),
);

export function MailingListInvite({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const t = useT();

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost" shape="pill"
        size="auto"
        className={cn(
          "type-chip-label min-h-11 min-w-11 gap-2 p-3 [&_svg]:size-5",
          className,
        )}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span className="max-w-24 text-end whitespace-normal text-balance max-sm:sr-only">
          {t("Mailing list")}
        </span>
        <Icon icon="f7:envelope-badge" size={20} />
      </Button>
      {open ? (
        <MailingListInviteDialog
          open={open}
          onOpenChange={setOpen}
          restoreFocus={() => triggerRef.current?.focus()}
        />
      ) : null}
    </>
  );
}
