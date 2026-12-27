import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { TRAILS } from "@/components/trails";
import { FocusHeading } from "@/features/guide/FocusHeading";
import { GuideArticle } from "@/features/guide/GuideArticle";
import { GuideHome } from "@/features/guide/GuideHome";
import { GUIDE_TITLE_ID } from "@/features/guide/GuideMarkdown";
import { GuideIndex } from "@/features/guide/GuideIndex";
import { extractTitle, OVERVIEW_SLUG, stripChangelog } from "@/features/guide/markdown";
import { loadGuide } from "@/features/guide/source";

export const metadata: Metadata = { title: "Guida" };

/** Guida: one row per row of the README table in docs/functional, in its order. */
export default async function GuidePage() {
  const { index, slugs, pages } = await loadGuide();
  const overview = stripChangelog(pages.get(OVERVIEW_SLUG) ?? "");
  return (
    <>
      <FocusHeading targetId={GUIDE_TITLE_ID} />
      <GuideHome
        index={
          <div className="flex max-w-[37rem] flex-col">
            <PageHeader
              title={
                <span id={GUIDE_TITLE_ID} tabIndex={-1} className="focus:outline-none">
                  Guida
                </span>
              }
              trail={TRAILS["/guida"]}
            />
            <p className="text-muted-foreground mb-4">
              Come si usa roadmap2yes, pagina per pagina.
            </p>
            <GuideIndex entries={index} />
          </div>
        }
        overview={
          <GuideArticle
            title={extractTitle(overview) ?? "Panoramica"}
            source={overview}
            slugs={slugs}
          />
        }
      />
    </>
  );
}
