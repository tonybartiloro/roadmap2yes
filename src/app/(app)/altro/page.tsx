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

/**
 * The route `/altro`: "Altro" with the Regali and Data e location cards below 1024 px; from there
 * "Opzioni", its three groups side by side, then Guida, Info and "Esci" (design §7, AC62). The DOM
 * order is the phone's; the grid only moves Guida under the groups.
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
      {/* The DOM is the phone's order; where Guida is drawn under the groups, `reading-flow` makes the
          keyboard follow the drawing in the browsers that have it (REV-41). */}
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-3 lg:items-start lg:gap-4 lg:[reading-flow:grid-order]">
        <HubCards />
        <div className={`${CARD} lg:order-2 lg:col-span-2`}>
          <OptionRow
            href="/guida"
            icon={<BookOpen />}
            title="Guida"
            detail="Come si usa roadmap2yes, passo passo"
          />
        </div>
        <h2 className="text-section mt-2 lg:hidden">{OPTIONS_SECTION_LABEL}</h2>
        {OPTION_GROUPS.map(({ title, links }) => (
          <div key={title} className="lg:bg-card lg:shadow-card lg:order-1 lg:rounded-xl">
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
        <ul className={`${CARD} lg:order-2`}>
          <Row {...INFO_ITEM} />
        </ul>
        <section aria-label="Esci" className="lg:order-3 lg:col-span-3">
          <SignOutButton>Esci</SignOutButton>
        </section>
      </div>
    </div>
  );
}
