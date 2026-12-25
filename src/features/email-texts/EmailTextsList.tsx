import Link from "next/link";
import { ChevronRight, Info, MailX } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  EMAIL_ENTRIES,
  EMAIL_OFF_COPY,
  LIST_COPY,
  NOT_READY_COPY,
  modifiedLabel,
  type EmailEntry,
} from "./copy";
import type { EmailTextItem, EmailTextsSnapshot } from "./types";

const SHORT_DATE = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Rome",
});

/** "3 dic" (the short date of design 1.2), in Rome time like the rest of the app. */
function shortDate(iso: string): string {
  return SHORT_DATE.format(new Date(iso)).replace(/\./g, "");
}

function StatusLine({
  item,
  partnerName,
}: {
  item: EmailTextItem | undefined;
  partnerName: string | null;
}) {
  if (!item) return null;
  if (!item.modified || !item.updatedAt)
    return <Badge variant="secondary">{LIST_COPY.statusDefault}</Badge>;
  return (
    <span className="text-sm font-semibold">
      {modifiedLabel(item.updatedBy, partnerName, shortDate(item.updatedAt))}
    </span>
  );
}

function Row({ entry, snapshot }: { entry: EmailEntry; snapshot: EmailTextsSnapshot }) {
  const item = snapshot.items.find((candidate) => candidate.kind === entry.kind);
  return (
    <li>
      <Link
        href={`/altro/testi-email/${entry.slug}`}
        className="hover:bg-muted/50 focus-visible:ring-ring flex min-h-14 items-center gap-3 px-4 py-3 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      >
        <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="font-semibold">{entry.name}</span>
          <span className="text-muted-foreground text-sm">{entry.when}</span>
          {entry.group === "editable" ? (
            <StatusLine item={item} partnerName={snapshot.partnerName} />
          ) : null}
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
      </Link>
    </li>
  );
}

function Group({
  id,
  title,
  entries,
  snapshot,
}: {
  id: string;
  title: string;
  entries: readonly EmailEntry[];
  snapshot: EmailTextsSnapshot;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-section px-1">
        {title}
      </h2>
      <ul className="bg-card shadow-card divide-border divide-y overflow-hidden rounded-lg lg:rounded-xl">
        {entries.map((entry) => (
          <Row key={entry.slug} entry={entry} snapshot={snapshot} />
        ))}
      </ul>
    </section>
  );
}

/** The six emails in two groups (design 1.2). Notices first: old schema, or emails switched off. */
export function EmailTextsList({
  snapshot,
  emailEnabled,
}: {
  snapshot: EmailTextsSnapshot;
  emailEnabled: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="text-muted-foreground text-lg">{LIST_COPY.intro}</p>
      {snapshot.ready ? null : (
        <Alert role="status" data-testid="email-texts-not-ready">
          <Info aria-hidden className="size-5" />
          <AlertDescription>{NOT_READY_COPY.list}</AlertDescription>
        </Alert>
      )}
      {emailEnabled ? null : (
        <Alert role="status" data-testid="email-off-explanation">
          <MailX aria-hidden className="size-5" />
          <AlertTitle>{EMAIL_OFF_COPY.title}</AlertTitle>
          <AlertDescription>{EMAIL_OFF_COPY.long}</AlertDescription>
        </Alert>
      )}
      <Group
        id="email-texts-editable"
        title={LIST_COPY.groupEditable}
        entries={EMAIL_ENTRIES.filter((entry) => entry.group === "editable")}
        snapshot={snapshot}
      />
      <Group
        id="email-texts-fixed"
        title={LIST_COPY.groupFixed}
        entries={EMAIL_ENTRIES.filter((entry) => entry.group === "fixed")}
        snapshot={snapshot}
      />
    </div>
  );
}
