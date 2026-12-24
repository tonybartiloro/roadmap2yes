"use client";

import Link from "next/link";
import { Label } from "@/components/ui/label";
import type { InviteContent } from "@/domain/invites";
import { NativeSelect } from "@/features/decisions/form-bits";
import { COPY } from "./copy";
import { InvitePreview } from "./InvitePreview";
import type { PreviewOption } from "./summary";

export const SAMPLE = "sample";

/** "Per chi" and the preview for that recipient. */
export function PreviewColumn({
  options,
  picked,
  onPick,
  hasCouple,
  content,
  heading,
}: {
  options: readonly PreviewOption[];
  /** Null = the sample names. */
  picked: PreviewOption | null;
  onPick: (id: string) => void;
  hasCouple: boolean;
  content: InviteContent;
  heading: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3 md:sticky md:top-4 md:col-start-2 md:row-span-5 md:row-start-1">
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor="inv-for">Per chi</Label>
        <NativeSelect id="inv-for" value={picked ? picked.id : SAMPLE} onChange={(e) => onPick(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
          <option value={SAMPLE}>{COPY.sample}</option>
        </NativeSelect>
      </div>
      {picked && !hasCouple ? (
        <p className="text-sm" data-testid="sample-couple">
          Mancano i vostri nomi: qui vedi nomi di esempio.{" "}
          <Link href="/altro/profili" className="text-primary underline underline-offset-4">
            Vai a Opzioni
          </Link>
        </p>
      ) : null}
      <InvitePreview content={content} heading={heading} {...(picked ? {} : { names: COPY.sample })} />
    </div>
  );
}
