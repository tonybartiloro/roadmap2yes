import type { Metadata } from "next";
import { BookOpen } from "lucide-react";
import { OptionRow } from "@/components/OptionRow";
import { PageHeader } from "@/components/PageHeader";
import { OPTIONS_SECTION_LABEL } from "@/components/section-label";
import { SignOutButton } from "@/features/auth/SignOutButton";
import { HubCards } from "./HubCards";
import { INFO_ITEM, OPTION_GROUPS, type OptionItem } from "./groups";
import { ThemeDots } from "./ThemeDots";

export const metadata: Metadata = { title: OPTIONS_SECTION_LABEL };

const CARD = "bg-card shadow-card overflow-hidden rounded-lg lg:rounded-xl";

function Row({ href, label, description, icon: Icon }: OptionItem) {
  return (
    <li>
      <OptionRow
        href={href}
        icon={<Icon />}
        title={label}
        detail={description}
        {...(href === "/altro/aspetto" ? { extra: <ThemeDots /> } : {})}
      />
    </li>
  );
}

/** Drawn twice, one per width: each is read and reached where it is seen (FEAT-2026-033, AC10). */
function Guide({ className }: { className: string }) {
  return (
    <div className={`${CARD} ${className}`}>
      <OptionRow
        href="/guida"
        icon={<BookOpen />}
        title="Guida"
        detail="Come si usa roadmap2yes, passo passo"
      />
    </div>
  );
}

/**
 * The route `/altro`: "Altro" with the Regali and Data e location cards below 1024 px; from there
 * "Opzioni", its three groups side by side, then Guida, Info and "Esci" (design §7, AC62).
 */
export default function AltroPage() {
  return (
    <div data-wide className="flex flex-col">
      <PageHeader
        title={
          <>
            <span className="lg:hidden">Altro</span>
            <span className="hidden lg:inline">{OPTIONS_SECTION_LABEL}</span>
          </>
        }
        help="/altro"
      />
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-3 lg:items-start lg:gap-4">
        <HubCards />
        <Guide className="lg:hidden" />
        <h2 className="text-section mt-2 lg:hidden">{OPTIONS_SECTION_LABEL}</h2>
        {OPTION_GROUPS.map(({ title, links }) => (
          <div key={title} className="lg:bg-card lg:shadow-card lg:rounded-xl">
            <h2 className="text-section max-lg:text-muted-foreground mb-2 max-lg:font-sans max-lg:text-sm max-lg:font-semibold lg:mb-1 lg:px-4 lg:pt-4">
              {title}
            </h2>
            <ul className={`${CARD} divide-border divide-y lg:shadow-none`}>
              {links.map((link) => (
                <Row key={link.href} {...link} />
              ))}
            </ul>
          </div>
        ))}
        <Guide className="hidden lg:col-span-2 lg:block" />
        <ul className={CARD}>
          <Row {...INFO_ITEM} />
        </ul>
        <section aria-label="Esci" className="lg:col-span-3">
          <SignOutButton>Esci</SignOutButton>
        </section>
      </div>
    </div>
  );
}
