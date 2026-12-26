import type { Metadata } from "next";
import { connection } from "next/server";
import { loadSettingsPage } from "@/features/photos/settings/data";
import { SettingsView } from "@/features/photos/settings/SettingsView";
import { getNow } from "@/lib/clock";
import { createClient } from "@/lib/supabase/server";
import { OptionPage } from "../OptionPage";

export const metadata: Metadata = { title: "Foto degli ospiti" };
/** Removing files talks to the storage services from a server action. */
export const maxDuration = 60;

/** Opzioni > Foto degli ospiti. Never prerendered; no key or box is ever read here. */
export default async function PhotoOptionsPage() {
  await connection();
  const page = await loadSettingsPage(await createClient(), await getNow());
  return (
    <OptionPage
      title="Foto degli ospiti"
      help="/altro/foto-ospiti"
      className="max-w-[760px] xl:max-w-none"
    >
      <SettingsView page={page} />
    </OptionPage>
  );
}
