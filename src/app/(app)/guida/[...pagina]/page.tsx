import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FocusHeading } from "@/features/guide/FocusHeading";
import { GuideArticle } from "@/features/guide/GuideArticle";
import { GUIDE_TITLE_ID } from "@/features/guide/GuideMarkdown";
import { extractTitle, stripChangelog } from "@/features/guide/markdown";
import { isGuideSlug, loadGuide } from "@/features/guide/source";

type Params = Promise<{ pagina: string[] }>;

/** The page's source, only for a single segment that is exactly a real file name (R3). */
async function loadPage(params: Params) {
  const { pagina } = await params;
  const guide = await loadGuide();
  const slug = pagina.length === 1 ? (pagina[0] ?? "") : "";
  if (!isGuideSlug(slug, guide.slugs)) return null;
  const source = stripChangelog(guide.pages.get(slug) ?? "");
  const label = guide.index.find((entry) => entry.slug === slug)?.label ?? slug;
  return { slugs: guide.slugs, source, title: extractTitle(source) ?? label };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const page = await loadPage(params);
  return { title: page ? `${page.title} · Guida` : "Pagina non trovata" };
}

export default async function GuideDocPage({ params }: { params: Params }) {
  const page = await loadPage(params);
  if (!page) notFound();
  return (
    <>
      <FocusHeading targetId={GUIDE_TITLE_ID} />
      <GuideArticle title={page.title} source={page.source} slugs={page.slugs} />
    </>
  );
}
