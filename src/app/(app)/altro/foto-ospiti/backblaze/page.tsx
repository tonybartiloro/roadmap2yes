import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { B2Guide } from "@/features/photos/settings/B2Guide";
import { getWriter } from "@/features/photos/settings/session";
import { OptionPage } from "../../OptionPage";

export const metadata: Metadata = { title: "Collega Backblaze" };
export const maxDuration = 60;

export default async function BackblazeGuidePage() {
  await connection();
  if (!(await getWriter())) redirect("/altro/foto-ospiti");
  return (
    <OptionPage
      title="Collega Backblaze"
      back={{ href: "/altro/foto-ospiti", label: "Foto degli ospiti" }}
    >
      <B2Guide />
    </OptionPage>
  );
}
