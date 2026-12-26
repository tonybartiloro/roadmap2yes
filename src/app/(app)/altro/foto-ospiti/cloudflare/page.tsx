import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { R2Guide } from "@/features/photos/settings/R2Guide";
import { getWriter } from "@/features/photos/settings/session";
import { readSiteUrl } from "@/lib/app-config";
import { OptionPage } from "../../OptionPage";

export const metadata: Metadata = { title: "Collega Cloudflare" };
export const maxDuration = 60;

export default async function CloudflareGuidePage() {
  await connection();
  if (!(await getWriter())) redirect("/altro/foto-ospiti");
  return (
    <OptionPage
      title="Collega Cloudflare"
      back={{ href: "/altro/foto-ospiti", label: "Foto degli ospiti" }}
    >
      <R2Guide origin={new URL(readSiteUrl()).origin} />
    </OptionPage>
  );
}
