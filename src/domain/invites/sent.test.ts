import { describe, expect, it } from "vitest";
import type { LinkState } from "@/features/rsvp/view";
import { buildInviteContent } from "./content";
import {
  addressChanged,
  emailFailedText,
  emailMark,
  emailSeen,
  emptyArchive,
  noCopyText,
  personEmail,
  recipientMark,
  resendReasons,
  resendReasonText,
  sameCard,
  sentContent,
  sentMessage,
  sentNames,
  sentSubject,
  type CurrentFacts,
  type CurrentPerson,
  type LatestSent,
  type SentEmail,
  type SentInvite,
  type SentPerson,
} from "./sent";

const sent = (name: string, part: "wedding" | "party" = "wedding"): SentPerson => ({
  part,
  guestId: `id-${name}`,
  firstName: name,
  address: null,
});
const deleted = (part: "wedding" | "party" = "wedding"): SentPerson => ({ part, guestId: null, firstName: null, address: null });
const guest = (name: string, partyOnly = false): CurrentPerson => ({ id: `id-${name}`, firstName: name, partyOnly });

const COPY: SentInvite = {
  id: "copy-1",
  linkId: "link-1",
  channel: "video",
  event: "wedding",
  sentAt: "2026-12-23T10:00:00Z",
  sentBy: "user-1",
  style: "fioritura",
  palette: 2,
  couple: ["Tito", "Jolanda"],
  date: "2027-06-12",
  time: "16:30",
  place: "Villa Aurora, Fiesole",
  people: [sent("Anna"), sent("Luca")],
  phrase: "Con gioia {vi} invitiamo al nostro matrimonio",
  message: "Ciao {nomi}, ci vediamo il {data}!\n{link}",
  messageText: null,
};
const copy = (patch: Partial<SentInvite> = {}): SentInvite => ({ ...COPY, ...patch });

const FACTS: CurrentFacts = { date: "2027-06-12", place: "Villa Aurora, Fiesole", ceremonyTime: "16:30", partyTime: "21:30" };

/** Reasons in words; every person of a copy has it as the last one, unless `byGuest` says otherwise. */
function why(
  people: CurrentPerson[],
  copies: SentInvite[] = [COPY],
  facts: Partial<CurrentFacts> = {},
  linkId: string | null = "link-1",
  byGuest: Record<string, string> = Object.fromEntries(
    copies.toReversed().flatMap((c) => c.people.flatMap((p) => (p.guestId ? [[p.guestId, c.id]] : []))),
  ),
) {
  return resendReasons({ people, facts: { ...FACTS, ...facts }, latest: { copies, byGuest }, linkId }).map(resendReasonText);
}

describe("sentContent", () => {
  it("is the card that was drawn, whatever the couple changed since", () => {
    expect(sentContent(COPY)).toEqual(
      buildInviteContent({
        event: "wedding",
        people: [
          { firstName: "Anna", category: "adult" },
          { firstName: "Luca", category: "child" },
        ],
        partner1: "Jolanda",
        partner2: "Tito",
        first: 2,
        date: "2027-06-12",
        time: "16:30",
        place: "Villa Aurora, Fiesole",
        style: "fioritura",
        palette: 2,
      }),
    );
  });

  it("keeps the order of the copy and draws only the people of its event", () => {
    const content = sentContent(copy({ people: [sent("Leo"), sent("Marta"), sent("Nina", "party")] }));
    expect(content?.names).toEqual(["Leo", "Marta"]);
  });

  it("the party's card", () => {
    const content = sentContent(
      copy({ event: "party", style: "luci", palette: 4, time: "21:30", phrase: "{vi} aspettiamo", people: [sent("Sofia", "party")] }),
    );
    expect(content).toMatchObject({ style: "luci", palette: 4, names: ["Sofia"], timeText: "dalle 21.30", phrase: "Ti aspettiamo" });
  });

  it("a person deleted for good is said, never a blank, and still counts for ti/vi", () => {
    expect(sentContent(copy({ people: [sent("Anna"), deleted(), sent("Leo")] }))?.namesText).toBe("Anna, 1 persona eliminata e Leo");
    const alone = sentContent(copy({ people: [deleted(), deleted(), sent("Nina", "party")] }));
    expect(alone?.namesText).toBe("2 persone eliminate");
    expect(alone?.phrase).toBe("Con gioia vi invitiamo al nostro matrimonio");
  });

  it("one partner, no time, no place", () => {
    expect(sentContent(copy({ couple: ["Tito"], time: null, place: null }))).toMatchObject({
      coupleText: "Tito",
      timeText: null,
      placeText: "Luogo da confermare",
    });
  });
});

describe("sentNames", () => {
  it("everybody the send was for, the party's people included", () => {
    expect(sentNames([sent("Anna"), deleted(), sent("Leo", "party"), deleted("party")])).toEqual(["Anna", "2 persone eliminate", "Leo"]);
  });
});

describe("sentMessage", () => {
  it("fills the template with the data of then, without the link", () => {
    expect(sentMessage(COPY)).toBe("Ciao Anna e Luca, ci vediamo il 12 giugno 2027!\n[link]");
  });

  it("names the party's people of a mixed invitation", () => {
    const mixed = copy({
      people: [sent("Anna"), sent("Leo", "party"), sent("Nina", "party")],
      message: "Ciao {nomi}! {vi} aspettiamo.\nC'è anche un invito al party per {nomi_party}.\n{link}",
    });
    expect(sentMessage(mixed)).toBe("Ciao Anna! Ti aspettiamo.\nC'è anche un invito al party per Leo e Nina.\n[link]");
  });

  it("a text edited by hand is shown as it is, braces and dollars too", () => {
    expect(sentMessage(copy({ message: null, messageText: "Cari, {a presto} $& {link}" }))).toBe("Cari, {a presto} $& [link]");
  });

  it("null when the edited text went away with a person", () => {
    expect(sentMessage(copy({ message: null, messageText: null }))).toBeNull();
  });
});

describe("resendReasons (AC12)", () => {
  const both = [guest("Anna"), guest("Luca")];

  it("nothing changed, or only the order: not to be sent again", () => {
    expect(why(both)).toEqual([]);
    expect(why(both.toReversed())).toEqual([]);
  });

  it("says what the guest received; put back as it was, the reason goes", () => {
    expect(why(both, [COPY], { date: "2027-06-19" })).toEqual(["Aveva la data 12 giugno 2027"]);
    expect(why(both, [COPY], { place: "Villa Belvedere, Siena" })).toEqual(["Aveva il luogo Villa Aurora, Fiesole"]);
    expect(why(both, [COPY], { ceremonyTime: "17:00" })).toEqual(["Aveva le ore 16.30"]);
    expect(why(both, [COPY], { date: null, ceremonyTime: null, place: null })).toEqual([
      "Aveva la data 12 giugno 2027",
      "Aveva il luogo Villa Aurora, Fiesole",
      "Aveva le ore 16.30",
    ]);
    expect(why(both, [COPY], { place: " Villa  Aurora, Fiesole ", ceremonyTime: "16:30:00" })).toEqual([]);
  });

  it("a datum that was not there and now is", () => {
    expect(why(both, [copy({ place: null, time: null })])).toEqual(["Aveva il luogo da confermare", "Non aveva l'ora"]);
  });

  it("style, colours, phrase and the hour of the other event do not count", () => {
    expect(why(both, [copy({ style: "fedi", palette: 4, phrase: "Altro", couple: ["Jolanda"] })], { partyTime: "23:00" })).toEqual([]);
  });

  it("names: renamed, moved away, in the trash, deleted for good", () => {
    expect(why([guest("Anna"), { ...guest("Luca"), firstName: "Gianluca" }])).toEqual(["I nomi sono cambiati"]);
    expect(why([guest("Anna")])).toEqual(["I nomi sono cambiati"]);
    expect(why([guest("Anna")], [copy({ people: [sent("Anna"), deleted()] })])).toEqual(["I nomi sono cambiati"]);
  });

  it("one person added has a name, more changes do not (BR11)", () => {
    expect(why([...both, guest("Leo")])).toEqual(["Non c'era Leo"]);
    expect(why([...both, guest("Leo"), guest("Nina")])).toEqual(["I nomi sono cambiati"]);
    expect(why([guest("Anna"), guest("Leo")])).toEqual(["I nomi sono cambiati"]);
  });

  it("two people with the same name are two", () => {
    const twins = [guest("Marta"), { id: "id-other", firstName: "Marta" }];
    expect(why(twins, [copy({ people: [sent("Marta")] })])).toEqual(["Non c'era Marta"]);
  });

  it("mixed invitation: the party's names are not on the card, a new person behind the link counts", () => {
    const mixed = copy({ people: [sent("Anna"), sent("Nina", "party")] });
    expect(why([guest("Anna"), { ...guest("Nina", true), firstName: "Ninetta" }], [mixed])).toEqual([]);
    expect(why([guest("Anna")], [mixed])).toEqual([]);
    expect(why([guest("Anna"), guest("Nina", true), guest("Leo", true)], [mixed])).toEqual(["Non c'era Leo"]);
    expect(why([guest("Anna"), guest("Nina")], [mixed])).toEqual(["Non c'era Nina"]);
  });

  it("from the party alone to the wedding: the other invitation, not another hour", () => {
    const party = copy({ event: "party", style: "luci", time: "21:30", people: [sent("Sofia", "party")] });
    expect(why([guest("Sofia", true)], [party])).toEqual([]);
    expect(why([guest("Sofia")], [party])).toEqual(["Aveva l'invito al party"]);
  });

  it("someone moved into an invitation already sent: its own video speaks, one reason per datum", () => {
    const newer = copy({ id: "copy-2", linkId: "link-2", people: [sent("Leo"), sent("Sofia")] });
    expect(why([...both, guest("Leo")], [newer, COPY])).toEqual(["Non c'era Leo"]);
    expect(why([guest("Sofia")], [newer, COPY], {}, "link-2")).toEqual(["I nomi sono cambiati"]);
  });

  it("only the last send of each person counts; without one there is nothing to compare", () => {
    const old = copy({ id: "copy-0", date: "2027-05-01" });
    expect(why(both, [COPY, old])).toEqual([]);
    expect(why([guest("Paolo")])).toEqual([]);
    expect(why([guest("Paolo")], [])).toEqual([]);
  });
});

describe("the last send was only the message (AC12)", () => {
  const video = copy({ id: "copy-0", date: "2027-05-01" });
  const message = copy({ id: "copy-1", channel: "message", date: "2027-05-01" });

  it("nothing to send again, whatever changed: the link shows the data of now", () => {
    expect(why([guest("Anna"), guest("Luca"), guest("Leo")], [message, video])).toEqual([]);
  });

  it("someone else of the invitation whose last send is an old video still counts", () => {
    const alone = copy({ id: "copy-2", channel: "message", people: [sent("Anna")] });
    expect(why([guest("Anna"), guest("Luca")], [alone, video])).toEqual(["Aveva la data 1 maggio 2027"]);
  });
});

describe("addressChanged (BR11)", () => {
  it("another address, whatever the capitals", () => {
    expect(addressChanged("anna@example.test", "anna2@example.test")).toBe(true);
    expect(addressChanged("anna@example.test", " Anna@Example.test ")).toBe(false);
  });
  it("chat, or no address any more: nothing to send again to", () => {
    expect(addressChanged(null, "anna@example.test")).toBe(false);
    expect(addressChanged("anna@example.test", null)).toBe(false);
    expect(addressChanged("anna@example.test", "")).toBe(false);
  });
});

describe("emails", () => {
  const at = (name: string, part: "wedding" | "party" = "wedding"): SentPerson => ({
    ...sent(name, part),
    address: `${name.toLowerCase()}@example.test`,
  });
  const withAddress = (name: string, partyOnly = false): CurrentPerson => ({
    ...guest(name, partyOnly),
    email: `${name.toLowerCase()}@example.test`,
  });
  const email = (patch: Partial<SentInvite> = {}, state: Partial<SentEmail> = {}): SentInvite =>
    copy({
      id: "email-1",
      channel: "email",
      people: [at("Anna"), sent("Luca")],
      message: "Ciao {nomi}",
      email: { service: "gmail", status: "sent", reason: null, subject: "{sposi} si sposano: l'invito per {nomi}", ...state },
      ...patch,
    });
  /** As `loadLatestSent` gives it: who has an address has the email; one that did not leave is not a send. */
  const book = (emails: SentInvite[], chat: SentInvite[] = [], byGuest: Record<string, string> = {}): LatestSent => {
    const to = (list: SentInvite[]) =>
      Object.fromEntries(list.toReversed().flatMap((c) => c.people.flatMap((p) => (p.address ? [[p.guestId!, c.id]] : []))));
    const left = emails.filter((c) => c.email?.status !== "failed");
    return { copies: [...left, ...chat], byGuest: { ...to(left), ...byGuest }, emails: { copies: emails, byGuest: to(emails) } };
  };
  const reasons = (people: CurrentPerson[], latest: LatestSent, facts: Partial<CurrentFacts> = {}) =>
    resendReasons({ people, facts: { ...FACTS, ...facts }, latest, linkId: "link-1" }).map(resendReasonText);
  const both = [withAddress("Anna"), guest("Luca")];

  it("the texts as they left, with Aggiornato: in front", () => {
    expect(sentSubject(email())).toBe("Tito e Jolanda si sposano: l'invito per Anna e Luca");
    expect(sentSubject(email({}, { subject: "Aggiornato: {vi} aspettiamo" }))).toBe("Aggiornato: Vi aspettiamo");
    expect(sentMessage(email())).toBe("Ciao Anna e Luca");
    expect(sentSubject(COPY)).toBeNull();
  });

  it("changed data: Da rimandare, as after a video", () => {
    expect(reasons(both, book([email()]))).toEqual([]);
    expect(reasons(both, book([email()]), { date: "2027-06-19" })).toEqual(["Aveva la data 12 giugno 2027"]);
    expect(reasons([...both, guest("Leo")], book([email()]))).toEqual(["Non c'era Leo"]);
  });

  it("the address changed (BR11), until something is sent again in chat", () => {
    const moved = [{ ...withAddress("Anna"), email: "anna2@example.test" }, guest("Luca")];
    expect(reasons(moved, book([email()]))).toEqual(["L'indirizzo è cambiato"]);
    const chat = copy({ id: "copy-9", sentAt: "2026-12-24T10:00:00Z" });
    expect(reasons(moved, book([email()], [chat], { "id-Anna": "copy-9", "id-Luca": "copy-9" }))).toEqual([]);
  });

  it("mixed invitation: each email is compared with the card of who got it", () => {
    const people = [withAddress("Anna"), withAddress("Nina", true)];
    const wedding = email({ people: [at("Anna"), sent("Nina", "party")] });
    const party = email({ id: "email-2", event: "party", style: "luci", time: "21:30", people: [sent("Anna"), at("Nina", "party")] });
    expect(reasons(people, book([wedding, party]))).toEqual([]);
    expect(reasons(people, book([wedding, party]), { partyTime: "22:00" })).toEqual(["Aveva le ore 21.30"]);
    // someone new at the party gets an email of their own: Anna's card is the same
    expect(reasons([...people, guest("Leo", true)], book([wedding]))).toEqual([]);
    expect(reasons([withAddress("Nina")], book([party]))).toContain("Aveva l'invito al party");
  });

  it("the state of one person, with the reason in words and never the code", () => {
    const failed = book([email({}, { status: "failed", reason: "address" })]);
    expect(personEmail(both[0]!, failed)).toEqual({
      sendId: "email-1",
      status: "failed",
      sentAt: COPY.sentAt,
      address: "anna@example.test",
      addressChanged: false,
      failed: "L'indirizzo non esiste o non riceve email",
    });
    expect(personEmail(both[1]!, failed)).toBeNull();
    expect(personEmail(both[0]!, { copies: [], byGuest: {} })).toBeNull();
    expect(emailFailedText("address_changed")).toBe("Nel frattempo è cambiato l'indirizzo");
    expect(emailFailedText("mai_visto")).toBe("Qualcosa non ha funzionato");
  });

  it("one mark: Non partita before Non sappiamo; on the link in use; a later chat send settles it", () => {
    const people = [withAddress("Anna"), withAddress("Luca")];
    const failed = email({ people: [at("Anna"), sent("Luca")] }, { status: "failed", reason: "later" });
    const unsure = email({ id: "email-2", people: [sent("Anna"), at("Luca")] }, { status: "uncertain", reason: "x" });
    const mark = (latest: LatestSent, linkId: string | null = "link-1") => emailMark({ people, latest, linkId });
    expect(mark(book([failed, unsure]))).toEqual({ kind: "email_failed", reason: "Il servizio di posta era occupato" });
    expect(mark(book([unsure]))).toEqual({ kind: "email_uncertain" });
    expect(mark(book([email()]))).toBeNull();
    expect(mark(book([email({}, { status: "claimed" })]))).toBeNull();
    expect(mark(book([failed]), "link-2")).toBeNull();
    expect(mark(book([failed]), null)).toBeNull();
    const chat = (sentAt: string) => copy({ id: "copy-9", channel: "message", sentAt });
    expect(mark(book([failed], [chat("2026-12-24T10:00:00Z")], { "id-Anna": "copy-9" }))).toBeNull();
    expect(mark(book([failed], [chat("2026-12-22T10:00:00Z")], { "id-Anna": "copy-9" }))?.kind).toBe("email_failed");
  });

  it("the email seen is the newest to that address on the same card", () => {
    const shared = (name: string, partyOnly = false) => ({ ...guest(name, partyOnly), email: "Casa@example.test " });
    const older = email({ id: "email-1", people: [{ ...sent("Anna"), address: "casa@example.test" }] });
    const newer = email({ id: "email-2", sentAt: "2026-12-23T10:00:00.5Z", people: [{ ...sent("Luca"), address: "casa@example.test" }] });
    const latest = book([newer, older]);
    const people = [shared("Anna"), shared("Luca"), shared("Leo"), withAddress("Marta"), shared("Nina", true)];
    expect(emailSeen(people[0]!, people, latest)).toBe("email-2");
    expect(emailSeen(people[2]!, people, latest)).toBe("email-2"); // added later: nothing of their own
    expect(emailSeen(people[3]!, people, latest)).toBeNull();
    expect(emailSeen(people[4]!, people, latest)).toBeNull(); // the other card
    expect(emailSeen({ ...people[0]!, email: "nuovo@example.test" }, people, latest)).toBe("email-1");
  });

  it("sameCard: what puts Aggiornato: in front", () => {
    const card = { event: "wedding", date: "2027-06-12", time: "16:30", place: "Villa Aurora, Fiesole", names: ["Luca", "Anna "] } as const;
    expect(sameCard(COPY, card)).toBe(true);
    for (const other of [{ date: "2027-06-13" }, { time: null }, { place: null }, { names: ["Anna"] }, { event: "party" as const }]) {
      expect(sameCard(COPY, { ...card, ...other })).toBe(false);
    }
  });
});

describe("recipientMark (AC16)", () => {
  const reasons = [{ kind: "names" }] as const;
  const shared: LinkState = { kind: "shared", sharedAt: "2026-12-23T10:00:00Z" };
  const failed = { kind: "email_failed", reason: "x" } as const;

  it("one mark, in the order of the brief", () => {
    expect(recipientMark({ link: shared, reasons, email: failed })).toMatchObject({ kind: "resend", reasons });
    expect(recipientMark({ link: shared, reasons: [], email: failed })).toEqual(failed);
    expect(recipientMark({ link: shared, reasons: [], email: { kind: "email_uncertain" } }).kind).toBe("email_uncertain");
    expect(recipientMark({ link: shared, reasons: [] })).toEqual(shared);
  });

  it("a link that does not work is another thing from Da rimandare", () => {
    const dead: LinkState = { kind: "resend", guestIds: ["id-Anna"] };
    expect(recipientMark({ link: dead, reasons })).toEqual({ kind: "link_dead" });
    expect(recipientMark({ link: { kind: "expired", on: "2027-07-12" }, reasons })).toEqual({ kind: "expired", on: "2027-07-12" });
  });

  it("a new link, or one shared without the invitation, was never sent: nothing to send again", () => {
    expect(recipientMark({ link: { kind: "to_share" }, reasons }).kind).toBe("to_share");
    expect(recipientMark({ link: { ...shared, withoutInvite: true }, reasons })).toEqual({ ...shared, withoutInvite: true });
    expect(recipientMark({ link: { kind: "none" }, reasons }).kind).toBe("none");
  });

  it("a send of release 2 has no copy: Condiviso, with nothing to reopen", () => {
    expect(recipientMark({ link: shared, reasons: resendReasons({ people: [guest("Anna")], facts: FACTS, latest: { copies: [], byGuest: {} } }) })).toEqual(shared);
    expect(emptyArchive("2026-12-23T10:00:00Z")).toBe("no_copy");
    expect(emptyArchive(null)).toBe("never");
    expect(emptyArchive(undefined)).toBe("never");
    // 23:30 UTC is already the day after in Italy
    expect(noCopyText("2026-12-22T23:30:00Z")).toBe("Mandato il 23 dicembre. Di questo invio non c'è una copia da rivedere.");
  });
});
