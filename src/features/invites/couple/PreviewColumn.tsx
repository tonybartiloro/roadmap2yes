"use client";

import { useContext, type Ref } from "react";
import Link from "next/link";
import { ChevronDown, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { InviteContent } from "@/domain/invites";
import { NativeSelect } from "@/features/decisions/form-bits";
import { cn } from "@/lib/utils";
import { FIELD_LABEL } from "./Blocks";
import { COPY } from "./copy";
import { InvitePreview } from "./InvitePreview";
import type { PreviewOption } from "./summary";
import { VideoBusy } from "./video-busy";

export const SAMPLE = "sample";

const OPTIONS_LINK = (
  <Link href="/altro/profili" className="text-primary underline underline-offset-4">
    Vai a Opzioni
  </Link>
);

/** "Per chi", the preview for that recipient and "Manda una prova". */
export function PreviewColumn({
  options,
  picked,
  onPick,
  hasCouple,
  content,
  heading,
  notHere,
  onTest,
  testRef,
  testing,
  className,
}: {
  options: readonly PreviewOption[];
  /** Null = the sample names. */
  picked: PreviewOption | null;
  onPick: (id: string) => void;
  hasCouple: boolean;
  content: InviteContent;
  heading: string;
  /** Why the chosen recipient is not the one shown. */
  notHere: string | null;
  /** Null = this person cannot try the invitation (read only). */
  onTest: (() => void) | null;
  testRef: Ref<HTMLButtonElement>;
  testing: boolean;
  className?: string;
}) {
  const busy = useContext(VideoBusy);
  return (
    <div
      className={cn("bg-card shadow-card flex min-w-0 flex-col gap-3 rounded-xl p-4", className)}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor="inv-for" className={FIELD_LABEL}>
          Per chi
        </label>
        <div className="relative">
          <NativeSelect
            id="inv-for"
            className="bg-surface appearance-none truncate pr-10 pl-3.5"
            value={picked ? picked.id : SAMPLE}
            onChange={(e) => onPick(e.target.value)}
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
            <option value={SAMPLE}>{COPY.sample}</option>
          </NativeSelect>
          <ChevronDown aria-hidden className="pointer-events-none absolute top-3 right-3 size-5" />
        </div>
        {/* always there, so that the change is announced */}
        <p
          role="status"
          className={notHere ? "text-muted-foreground text-sm" : "sr-only"}
          data-testid="not-here"
        >
          {notHere}
        </p>
      </div>
      {picked && !hasCouple ? (
        <p className="text-sm" data-testid="sample-couple">
          Mancano i vostri nomi: qui vedi nomi di esempio. {OPTIONS_LINK}
        </p>
      ) : null}
      <VideoBusy value={busy || testing}>
        <InvitePreview
          look="panel"
          content={content}
          heading={heading}
          {...(picked ? {} : { names: COPY.sample })}
        />
      </VideoBusy>
      {onTest ? (
        <div className="border-border flex flex-col gap-2 border-t pt-3 text-center">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            ref={testRef}
            disabled={!hasCouple}
            onClick={onTest}
          >
            <FlaskConical aria-hidden /> Manda una prova
          </Button>
          {hasCouple ? (
            <p className="text-muted-foreground text-sm">{COPY.testHint}</p>
          ) : (
            <p className="text-muted-foreground text-sm" data-testid="test-blocked">
              Mancano i vostri nomi. {OPTIONS_LINK}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
