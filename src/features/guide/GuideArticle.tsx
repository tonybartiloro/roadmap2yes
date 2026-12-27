import "server-only";
import Link from "next/link";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { TRAILS } from "@/components/trails";
import { GUIDE_TITLE_ID, GuideMarkdown } from "./GuideMarkdown";
import { stripTitle } from "./markdown";

const BACK_CLASS =
  "text-primary focus-visible:ring-ring -mx-1 inline-flex min-h-11 items-center self-start rounded-sm px-1 font-semibold underline underline-offset-2 focus-visible:ring-2 focus-visible:outline-none lg:hidden";

/**
 * One page of the Guide: one `h1`, one text. Below 1024 px the way up is above the title and the
 * text is in a card; from 1024 px the card holds both and the index takes the place of "back".
 */
export function GuideArticle({
  title,
  source,
  slugs,
}: {
  title: string;
  source: string;
  slugs: readonly string[];
}) {
  const body = stripTitle(source);
  return (
    <div className="flex w-full max-w-[37rem] flex-col gap-4 lg:max-w-[39rem]">
      <article className="lg:bg-card lg:shadow-card flex flex-col gap-4 lg:rounded-xl lg:p-8">
        <header>
          <Breadcrumbs trail={TRAILS["/guida/[...pagina]"]} className="lg:hidden" />
          <div className="flex min-h-12 items-center">
            <h1
              id={GUIDE_TITLE_ID}
              tabIndex={-1}
              className="font-heading text-page min-w-0 scroll-mt-4 [overflow-wrap:anywhere] focus:outline-none lg:text-[2.125rem] lg:leading-10"
            >
              {title}
            </h1>
          </div>
        </header>
        <div className="bg-card shadow-card min-w-0 rounded-lg p-4 lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none">
          {body.trim() === "" ? (
            <p className="text-muted-foreground">Questa pagina è ancora vuota.</p>
          ) : (
            <GuideMarkdown source={body} slugs={slugs} label={title} />
          )}
        </div>
      </article>
      <Link href="/guida" className={BACK_CLASS}>
        Torna alla Guida
      </Link>
    </div>
  );
}
