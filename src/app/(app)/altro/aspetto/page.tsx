import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { ThemeGallery } from "@/components/ThemeGallery";
import { saveThemeAction } from "@/features/appearance/actions";
import { readSavedThemeName, type Db } from "@/features/appearance/data";
import { createClient } from "@/lib/supabase/server";
import { retiredThemeName } from "@/themes/approved";

export const metadata: Metadata = { title: "Aspetto" };

/** A failed read only drops the notice: the page works without it. */
async function retiredName(): Promise<string | null> {
  try {
    const db = (await createClient()) as unknown as Db;
    return retiredThemeName(await readSavedThemeName(db));
  } catch {
    return null;
  }
}

/**
 * Altro > Aspetto (AC49). The theme belongs to the wedding: "Usa questo tema" saves it with the
 * server action and the gallery then applies it and writes the cookie. Light/dark is per device.
 */
export default async function AspettoPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Aspetto"
        back={{ href: "/altro", label: "Opzioni" }}
        className="mb-0 md:mb-0"
      />
      <ThemeGallery onSave={saveThemeAction} retiredName={await retiredName()} />
    </div>
  );
}
