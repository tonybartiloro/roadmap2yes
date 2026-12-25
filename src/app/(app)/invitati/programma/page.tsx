import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { canReadGuests } from "@/features/guests/data";
import { pageContext } from "@/features/guests/server";
import { loadProgramme } from "@/features/programme/data";
import {
  ProgrammeLoadFailure,
  ProgrammeNotReady,
  ProgrammeScreen,
} from "@/features/programme/ProgrammeScreen";

export const metadata: Metadata = { title: "Programma della giornata" };

/** The programme of the day (FEAT-2026-037). Without `guests/read`, Invitati itself explains. */
export default async function ProgrammeRoute() {
  const { db } = await pageContext();
  if (!(await canReadGuests(db))) redirect("/invitati");
  const load = await loadProgramme(db);
  if (load.status === "off") return <ProgrammeNotReady />;
  if (load.status === "error") return <ProgrammeLoadFailure />;
  return <ProgrammeScreen {...load} />;
}
