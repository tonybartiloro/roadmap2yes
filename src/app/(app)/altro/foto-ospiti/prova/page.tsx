import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { CheckRunner } from "@/features/photos/settings/CheckRunner";
import { CODE_SHAPE, SERVICE_NAME, type CheckKind } from "@/features/photos/settings/codes";
import { getWriter } from "@/features/photos/settings/session";
import { OptionPage } from "../../OptionPage";

export const metadata: Metadata = { title: "La prova del collegamento" };
/** Reading the test file back talks to the service from a server action. */
export const maxDuration = 60;

/** The connection check. Its content policy is wider (next.config): it must be opened as a full document. */
export default async function CheckPage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string; e?: string }>;
}) {
  await connection();
  const { s, e } = await searchParams;
  if (!(await getWriter())) redirect("/altro/foto-ospiti");
  const kind: CheckKind = s === "backblaze" ? "b2" : "drive";
  const returned = e && CODE_SHAPE.test(e) ? e : null;
  return (
    <OptionPage
      title={`Prova di ${SERVICE_NAME[kind]}`}
      back={{ href: "/altro/foto-ospiti", label: "Foto degli ospiti" }}
    >
      <CheckRunner kind={kind} returned={returned} />
    </OptionPage>
  );
}
