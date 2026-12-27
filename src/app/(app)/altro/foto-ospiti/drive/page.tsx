import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { DriveGuide } from "@/features/photos/settings/DriveGuide";
import { RETURN_PATH } from "@/features/photos/settings/paths";
import { getWriter } from "@/features/photos/settings/session";
import { readSiteUrl } from "@/lib/app-config";
import { OptionPage } from "../../OptionPage";
import { TRAILS } from "@/components/trails";

export const metadata: Metadata = { title: "Collega Google Drive" };
export const maxDuration = 60;

export default async function DriveGuidePage() {
  await connection();
  if (!(await getWriter())) redirect("/altro/foto-ospiti");
  return (
    <OptionPage title="Collega Google Drive" trail={TRAILS["/altro/foto-ospiti/drive"]}>
      <DriveGuide returnAddress={`${new URL(readSiteUrl()).origin}${RETURN_PATH}`} />
    </OptionPage>
  );
}
