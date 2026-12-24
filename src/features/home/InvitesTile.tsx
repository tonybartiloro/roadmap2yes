import Link from "next/link";
import { plural } from "@/components/format";
import { InviteCard } from "@/features/invites/public/InviteCard";
import type { InvitesTileData } from "./box-data";

function invitesText({ sent, toSend }: InvitesTileData): string {
  if (sent === 0 && toSend === 0) return "Aggiungi gli invitati per mandarli";
  if (sent === 0) return `Nessuno mandato, ${plural(toSend, "pronto", "pronti")}`;
  const done = plural(sent, "mandato", "mandati");
  return toSend === 0 ? `${done}: ci sono tutti` : `${done}, ${toSend} da mandare`;
}

/** The invitation as the couple has chosen it: HTML, no picture. The whole box is one link. */
export function InvitesTile({ data }: { data: InvitesTileData }) {
  return (
    <section
      aria-label="I vostri inviti"
      className="shadow-card focus-within:ring-ring relative flex min-h-80 min-w-0 flex-col overflow-hidden rounded-xl focus-within:ring-2"
    >
      <div aria-hidden inert className="relative min-h-0 flex-1 overflow-hidden">
        {/* drawn three times as large and scaled down: a narrow card, whole down to the names */}
        <div className="absolute top-0 left-0 h-[300%] w-[300%] origin-top-left scale-[0.3333]">
          <InviteCard content={data.content} className="absolute inset-0" />
        </div>
      </div>
      <div className="bg-card relative px-[22px] pt-3.5 pb-[18px]">
        <h2 className="text-base font-semibold">
          <Link
            href="/invitati?vista=inviti"
            className="outline-none after:absolute after:inset-x-0 after:-inset-y-[100vh]"
          >
            I vostri inviti
          </Link>
        </h2>
        <p className="text-muted-foreground text-sm">{invitesText(data)}</p>
      </div>
    </section>
  );
}
