import Link from "next/link";
import { BrandLink } from "@/components/BrandLink";
import { HelpLink } from "@/components/HelpLink";
import { Button } from "@/components/ui/button";
import styles from "./hero.module.css";
import type { HeroView } from "./model";

export const DATE_HREF = "/scelte/date";

/**
 * Roses, names, countdown (design §6). The names are the page's title (hidden from view on a
 * computer, where the menu shows them); the count is one link to the date, read in one go.
 * `view` is missing while it loads or when it could not be read.
 */
export function Hero({ names, view }: { names: string | null; view?: HeroView }) {
  const linked = view?.state === "countdown";
  const askDate = view?.state === "none" || view?.state === "period" || view?.state === "expired";
  return (
    <div className={styles.hero} data-testid="home-hero">
      <div aria-hidden className={styles.art} />
      <BrandLink variant="pill" className="absolute top-3.5 left-4" />
      <HelpLink route="/" variant="round" className="absolute top-3.5 right-4" />
      <h1 className={`${styles.names} lg:sr-only`}>{names ?? "Home"}</h1>
      {view ? (
        <section aria-label="Conto alla rovescia" className="contents">
          {linked ? (
            <Link href={DATE_HREF} className={styles.countLink}>
              <span className="sr-only">{view.label}</span>
              <Words view={view} />
            </Link>
          ) : (
            <>
              <p className="sr-only">{view.label}</p>
              <Words view={view} />
            </>
          )}
          {askDate ? (
            <Button asChild className="mt-3.5">
              <Link href={DATE_HREF}>Scegli la data</Link>
            </Button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** The visible words; the sentence for screen readers is next to them. */
function Words({ view }: { view: HeroView }) {
  const number = view.unit !== null;
  return (
    <span aria-hidden className="contents">
      <span
        className={number ? styles.count : styles.word}
        data-long={view.headline.length > (number ? 3 : 20) ? "" : undefined}
        data-count={number ? "" : undefined}
      >
        {view.headline}
      </span>
      {view.unit ? <span className={styles.unit}>{view.unit}</span> : null}
      <span className={`${styles.line} block`}>{view.line}</span>
      {view.tag ? (
        <span className="bg-gold-soft text-gold-text mt-2 inline-block max-w-full rounded-md px-3 py-1 text-sm font-semibold [overflow-wrap:anywhere]">
          {view.tag}
        </span>
      ) : null}
    </span>
  );
}
