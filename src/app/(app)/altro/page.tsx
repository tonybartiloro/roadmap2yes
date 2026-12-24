import type { Metadata } from "next";
import Link from "next/link";
import {
  Bell,
  BookOpen,
  ChevronRight,
  Info,
  KeyRound,
  Mail,
  MailPlus,
  Palette,
  Send,
  SlidersHorizontal,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import { navVisibility } from "@/components/nav-visibility";
import { PageHeader } from "@/components/PageHeader";
import { OPTIONS_SECTION_LABEL } from "@/components/section-label";
import { SignOutButton } from "@/features/auth/SignOutButton";
import { LIST_COPY } from "@/features/email-texts/copy";
import { COPY } from "@/features/email-service/copy";
import { createClient } from "@/lib/supabase/server";
import { HubCards } from "./HubCards";

export const metadata: Metadata = { title: OPTIONS_SECTION_LABEL };

type Item = { href: string; label: string; description: string; icon: LucideIcon };

/** The groups show their names from 1024 px; below, the same rows are one list in this order. */
const GROUPS: ReadonlyArray<{ title?: string; links: readonly Item[] }> = [
  {
    title: "Voi",
    links: [
      {
        href: "/altro/account",
        label: "Il tuo accesso",
        description: "Cambia il tuo codice o l'email con cui entri.",
        icon: KeyRound,
      },
      {
        href: "/altro/profili",
        label: "Profili",
        description: "I dati tuoi e del tuo partner.",
        icon: UserCog,
      },
    ],
  },
  {
    title: "Matrimonio",
    links: [
      {
        href: "/altro/impostazioni",
        label: "Impostazioni nozze",
        description: "Rito, date, invitati, stile, luogo e budget iniziale.",
        icon: SlidersHorizontal,
      },
      {
        href: "/altro/invito",
        label: "Invito al partner",
        description: "Stato dell'invito, link e nuovo invio.",
        icon: MailPlus,
      },
      {
        href: "/altro/aspetto",
        label: "Aspetto",
        description: "Il tema dell'app, chiaro o scuro.",
        icon: Palette,
      },
    ],
  },
  {
    title: "Email",
    links: [
      {
        href: "/altro/promemoria",
        label: "Promemoria email",
        description: "Scegli quali email ricevere.",
        icon: Bell,
      },
      {
        href: "/altro/testi-email",
        label: LIST_COPY.menuTitle,
        description: LIST_COPY.menuDescription,
        icon: Mail,
      },
      {
        href: "/altro/servizio-email",
        label: COPY.title,
        description: COPY.menuDescription,
        icon: Send,
      },
    ],
  },
  {
    links: [
      {
        href: "/altro/info",
        label: "Info",
        description: "Versione e stato del servizio.",
        icon: Info,
      },
    ],
  },
];

const ROW =
  "hover:bg-muted focus-visible:ring-ring flex min-h-14 items-center gap-3 px-4 py-3 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset";

function Row({ href, label, description, icon: Icon }: Item) {
  return (
    <li>
      <Link href={href} className={ROW}>
        <Icon aria-hidden className="text-primary size-5 shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{label}</span>
          <span className="text-muted-foreground text-sm">{description}</span>
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
      </Link>
    </li>
  );
}

/**
 * The route `/altro`: "Altro" with the Regali and Data e location cards below 1024 px, "Opzioni" from
 * there (design §4). The index of the secondary areas, plus "Esci" (AC62).
 */
export default async function AltroPage() {
  const { gifts } = await navVisibility(await createClient());
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <PageHeader
        title={
          <>
            <span className="lg:hidden">Altro</span>
            <span className="hidden lg:inline">{OPTIONS_SECTION_LABEL}</span>
          </>
        }
        help="/altro"
        className="mb-0 md:mb-0"
      />
      <HubCards gifts={gifts} />
      <Link
        href="/guida"
        className="bg-card shadow-card hover:bg-muted focus-visible:ring-ring flex min-h-14 items-center gap-3 rounded-lg px-4 py-3 focus-visible:ring-2 focus-visible:outline-none"
      >
        <BookOpen aria-hidden className="text-primary size-6 shrink-0" />
        <span className="flex flex-1 flex-col">
          <span className="font-semibold">Guida</span>
          <span className="text-muted-foreground text-sm">
            Come si usa roadmap2yes, passo passo
          </span>
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
      </Link>
      <h2 className="text-section mt-2 lg:hidden">{OPTIONS_SECTION_LABEL}</h2>
      <div className="max-lg:divide-border max-lg:bg-card max-lg:shadow-card max-lg:divide-y max-lg:overflow-hidden max-lg:rounded-lg lg:flex lg:flex-col lg:gap-6">
        {GROUPS.map(({ title, links }) => (
          <div key={title ?? "info"} className="lg:flex lg:flex-col lg:gap-2">
            {title ? <h2 className="text-section hidden lg:block">{title}</h2> : null}
            <ul className="divide-border lg:bg-card lg:shadow-card divide-y lg:overflow-hidden lg:rounded-xl">
              {links.map((link) => (
                <Row key={link.href} {...link} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      <section aria-label="Esci">
        <SignOutButton>Esci</SignOutButton>
      </section>
    </div>
  );
}
