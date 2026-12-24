import { inviteNames, joinNames, type InviteEvent, type InvitePerson } from "@/domain/invites";
import type { GuestView } from "@/features/guests/data";
import { linkOf, type Recipient, type RsvpSnapshot } from "@/features/rsvp/view";

/** Pure parts of the Inviti tab: the numbers of Riepilogo, what is missing, and who the preview can be for. */

export type InviteCounts = Readonly<{ sent: number; toSend: number; resend: number }>;

/**
 * One count per invitation (a link), each in one number only: `resend` = "Da rimandare" (`isResend`: sent, with data
 * that changed since); `sent` = its link works and opened the invitation; `toSend` = every other one, also when the
 * link they had does not work any more.
 */
export function inviteCounts(
  recipients: readonly Recipient[],
  snapshot: Pick<RsvpSnapshot, "links">,
  openLinkIds: ReadonlySet<string>,
  isResend: (recipient: Recipient) => boolean = () => false,
): InviteCounts {
  let sent = 0;
  let toSend = 0;
  let resend = 0;
  for (const recipient of recipients) {
    if (isResend(recipient)) {
      resend += 1;
      continue;
    }
    const link = linkOf(recipient, snapshot.links);
    if (link?.working && openLinkIds.has(link.id)) sent += 1;
    else toSend += 1;
  }
  return { sent, toSend, resend };
}

export type Missing = Readonly<{ key: "couple" | "date" | "place"; text: string; href: string; link: string }>;

/** What the invitation cannot say yet (AC1, BR4), in the order of the design. */
export function missingItems(input: { couple: readonly string[]; date: string | null; place: string | null }): Missing[] {
  const out: Missing[] = [];
  if (input.couple.length === 0) {
    out.push({
      key: "couple",
      text: "Scrivi almeno il nome di uno sposo per mandare gli inviti.",
      href: "/altro/profili",
      link: "Vai a Opzioni",
    });
  }
  if (input.date === null) {
    out.push({
      key: "date",
      text: "La data non è ancora scelta: l'invito dirà Data da confermare. Video ed email non partono.",
      href: "/scelte/date",
      link: "Vai a Data e location",
    });
  }
  if (input.place === null) {
    out.push({
      key: "place",
      text: "Il luogo non è ancora scelto: l'invito dirà Luogo da confermare.",
      href: "/scelte/location",
      link: "Vai a Data e location",
    });
  }
  return out;
}

export type PreviewOption = Readonly<{
  id: string;
  label: string;
  people: readonly InvitePerson[];
  /** The guests behind `people`, in the same order. */
  guestIds: readonly string[];
}>;

/**
 * The recipients the preview can use, with the first names of THAT invitation (never the group's name, BR1).
 * Wedding: the people who are at the wedding; party: only those invited to the party alone. A recipient with nobody
 * for the event is left out (the preview then uses declared sample names).
 */
export function previewOptions(
  recipients: readonly Recipient[],
  guests: readonly GuestView[],
  event: InviteEvent,
): PreviewOption[] {
  const byId = new Map(guests.map((g) => [g.id, g]));
  return recipients.flatMap((recipient) => {
    // `memberIds` is already in the one order of the names (REV2-4): its index is the position.
    const coming = recipient.memberIds
      .map((id, position) => ({ guest: byId.get(id), position }))
      .filter(
        (m): m is { guest: GuestView; position: number } =>
          m.guest !== undefined && (event === "wedding" ? m.guest.partyOnly !== true : m.guest.partyOnly === true),
      );
    const people = coming.map(({ guest, position }) => ({ firstName: guest.firstName, category: guest.category, position }));
    const label = joinNames(inviteNames(people));
    const guestIds = coming.map((m) => m.guest.id);
    return label === "" ? [] : [{ id: `${recipient.kind}:${recipient.id}`, label, people, guestIds }];
  });
}
