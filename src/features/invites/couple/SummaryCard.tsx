"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SaveTheDateBlock, type SaveTheDateEntry } from "../save-the-date/SaveTheDateBlock";
import { COPY } from "./copy";
import { EmailServiceNote } from "./EmailOffer";
import type { TabEmail } from "./InvitesTab";
import type { InviteCounts, Missing } from "./summary";

/** Riepilogo: the numbers, what is missing with the way to fix it, and the lines of the design. No switch (AC1). */
function SummaryBlock({ counts, missing, canWrite }: { counts: InviteCounts | null; missing: readonly Missing[]; canWrite: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {counts ? (
        <p className="text-lg font-medium" data-testid="invite-counts">
          Mandati {counts.sent} · Da mandare {counts.toSend}
          {counts.resend > 0 ? ` · Da rimandare ${counts.resend}` : ""}
        </p>
      ) : null}
      {missing.map((item) => (
        <div key={item.key} className="border-border flex flex-col items-start gap-1 rounded-md border p-3" data-testid={`missing-${item.key}`}>
          <p>{item.text}</p>
          <Link href={item.href} className="text-primary inline-flex min-h-11 items-center underline underline-offset-4">
            {item.link}
          </Link>
        </div>
      ))}
      <p>{COPY.opensWhenSent}</p>
      {canWrite ? <p className="text-muted-foreground">{COPY.trial}</p> : <p className="text-muted-foreground">{COPY.readOnly}</p>}
    </div>
  );
}

export function SummaryCard({
  counts,
  missing,
  canWrite,
  onShowResend,
  email,
  saveTheDate,
}: {
  counts: InviteCounts | null;
  missing: readonly Missing[];
  canWrite: boolean;
  onShowResend?: (() => void) | undefined;
  email?: TabEmail | undefined;
  saveTheDate?: SaveTheDateEntry | undefined;
}) {
  return (
    <section aria-labelledby="inv-summary" className="flex flex-col gap-3">
      <h2 id="inv-summary" className="text-xl font-semibold">
        Riepilogo
      </h2>
      <SummaryBlock counts={counts} missing={missing} canWrite={canWrite} />
      {counts && counts.resend > 0 && onShowResend ? (
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={onShowResend}>
          {`Vedi chi è da rimandare (${counts.resend})`}
        </Button>
      ) : null}
      {canWrite && email?.service ? (
        <>
          <EmailServiceNote service={email.service} />
          {email.service === "on" && email.toAll ? (
            <Button type="button" className="min-h-11 self-start" onClick={email.toAll.onOpen}>
              {email.toAll.started && email.toAll.left > 0
                ? `Riprendi (${email.toAll.left === 1 ? "1 rimasto" : `${email.toAll.left} rimasti`})`
                : "Manda a tutti"}
            </Button>
          ) : null}
        </>
      ) : null}
      {saveTheDate ? <SaveTheDateBlock {...saveTheDate} canWrite={canWrite} /> : null}
    </section>
  );
}
