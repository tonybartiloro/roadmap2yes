import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { R2Guide } from "@/features/photos/settings/R2Guide";
import { getWriter } from "@/features/photos/settings/session";
import { readSiteUrl } from "@/lib/app-config";
import { OptionPage } from "../../OptionPage";
import { TRAILS } from "@/components/trails";

export const metadata: Metadata = { title: "Collega Cloudflare" };
export const maxDuration = 60;

export default async function CloudflareGuidePage() {
  await connection();
  if (!(await getWriter())) redirect("/altro/foto-ospiti");
  return (
    <OptionPage title="Collega Cloudflare" trail={TRAILS["/altro/foto-ospiti/cloudflare"]}>
      <R2Guide origin={new URL(readSiteUrl()).origin} />
    </OptionPage>
  );
}
