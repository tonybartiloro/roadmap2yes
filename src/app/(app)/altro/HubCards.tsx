import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Gift, MapPin, type LucideIcon } from "lucide-react";
import { plural } from "@/components/format";
import { navVisibility } from "@/components/nav-visibility";
import { giftsSummary } from "@/domain/gifts";
import { loadDecisionList } from "@/features/decisions/data";
import type { Db as DecisionsDb } from "@/features/decisions/data";
import { loadGifts } from "@/features/gifts/data";
import { createClient } from "@/lib/supabase/server";

/** What a card says under its title; a failed read leaves the title alone. */
async function gifts(): Promise<string | null> {
  try {
    const { items, received } = await loadGifts(await createClient());
    const { toThank, itemCount } = giftsSummary(items, received);
    if (toThank > 0) return `${toThank} da ringraziare`;
    return itemCount > 0
      ? `${plural(itemCount, "voce", "voci")} in lista`
      : "Nessuna voce in lista";
  } catch {
    return null;
  }
}

/** The choices already made: the date and the location, whichever there are. */
async function chosen(): Promise<string | null> {
  try {
    const db = (await createClient()) as unknown as DecisionsDb;
    const items = await loadDecisionList(db);
    const texts = ["date", "location"].map(
      (key) => items.find((item) => item.key === key)?.chosenText,
    );
    return texts.filter(Boolean).join(", ") || null;
  } catch {
    return null;
  }
}

function Card({
  href,
  title,
  icon: Icon,
  detail,
}: {
  href: string;
  title: string;
  icon: LucideIcon;
  detail?: string | null;
}) {
  return (
    <Link
      href={href}
      className="bg-card shadow-card hover:bg-muted focus-visible:ring-ring flex h-full min-h-28 min-w-0 flex-col gap-2 rounded-lg p-4 focus-visible:ring-2 focus-visible:outline-none"
    >
      <Icon aria-hidden className="text-primary size-6 shrink-0" />
      <span className="font-semibold">{title}</span>
      {detail ? (
        <span className="text-muted-foreground text-sm [overflow-wrap:anywhere]">{detail}</span>
      ) : null}
    </Link>
  );
}

async function ReadCard({
  read,
  ...card
}: Omit<Parameters<typeof Card>[0], "detail"> & { read: () => Promise<string | null> }) {
  return <Card {...card} detail={await read()} />;
}

const GRID = "grid grid-cols-2 gap-3 lg:hidden";

/** Which cards there are depends on the gifts permission, read here so the options never wait. */
async function Cards() {
  await connection();
  const visible = await navVisibility(await createClient());
  const cards = [
    ...(visible.gifts ? [{ href: "/regali", title: "Regali", icon: Gift, read: gifts }] : []),
    { href: "/scelte", title: "Data e location", icon: MapPin, read: chosen },
  ];
  return (
    <ul className={GRID} data-testid="altro-cards">
      {cards.map(({ read, ...card }) => (
        <li key={card.href} className="min-w-0 only:col-span-2">
          <Suspense fallback={<Card {...card} />}>
            <ReadCard {...card} read={read} />
          </Suspense>
        </li>
      ))}
    </ul>
  );
}

/**
 * The two large cards of "Altro" (design §4): Regali and Data e location are one tap away here on
 * phones; from 1024 px they are in the menu. Each reads on its own, after the page is drawn.
 */
export function HubCards() {
  const place = <div className="bg-card shadow-card h-28 rounded-lg" />;
  return (
    <Suspense
      fallback={
        <div aria-hidden className={GRID}>
          {place}
          {place}
        </div>
      }
    >
      <Cards />
    </Suspense>
  );
}
