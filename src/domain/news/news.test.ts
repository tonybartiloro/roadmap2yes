import { describe, expect, it } from "vitest";
import { buildNews, formatShortDate, type NewsInput } from ".";

const people = [
  { userId: "tito", firstName: "Tito" },
  { userId: "jola", firstName: "Jolanda" },
];
const base: NewsInput = { viewerId: "tito", since: "2026-11-20T10:00:00Z", people };
const texts = (input: Partial<NewsInput>) => buildNews({ ...base, ...input }).map((n) => n.text);

describe("news (AC41, plan §9)", () => {
  it("is empty on a first visit (the welcome card shows instead)", () => {
    expect(
      texts({
        since: null,
        decisionEvents: [
          {
            id: 1,
            at: "2026-11-21T10:00:00Z",
            kind: "chosen",
            actorId: "jola",
            decisionKey: "location",
          },
        ],
      }),
    ).toEqual([]);
  });

  it("maps decision events to sentences in the viewer's tone", () => {
    expect(
      texts({
        decisionEvents: [
          {
            id: 1,
            at: "2026-11-21T10:00:00Z",
            kind: "chosen",
            actorId: "jola",
            decisionKey: "location",
          },
          {
            id: 2,
            at: "2026-11-22T10:00:00Z",
            kind: "chosen",
            actorId: "jola",
            decisionKey: "date",
          },
          {
            id: 3,
            at: "2026-11-22T11:00:00Z",
            kind: "option_added",
            actorId: "jola",
            decisionKey: "location",
            optionTitle: "Villa Rossi",
          },
          {
            id: 4,
            at: "2026-11-22T12:00:00Z",
            kind: "note",
            actorId: "jola",
            decisionKey: "location",
          },
        ],
      }),
    ).toEqual([
      "Jolanda ha aggiunto un'opzione: Villa Rossi",
      "Jolanda ha scelto la data",
      "Jolanda ha scelto la location",
    ]);
  });

  it("uses only changes after `since` and leaves out the viewer's own actions", () => {
    expect(
      texts({
        decisionEvents: [
          {
            id: 1,
            at: "2026-11-19T10:00:00Z",
            kind: "chosen",
            actorId: "jola",
            decisionKey: "location",
          },
          {
            id: 2,
            at: "2026-11-20T10:00:00Z",
            kind: "chosen",
            actorId: "jola",
            decisionKey: "location",
          },
          {
            id: 3,
            at: "2026-11-21T10:00:00Z",
            kind: "chosen",
            actorId: "tito",
            decisionKey: "date",
          },
        ],
      }),
    ).toEqual([]);
  });

  it("whitelists audit changes: reference date, tasks, budget, payments", () => {
    const at = "2026-11-21T10:00:00Z";
    const audit = [
      {
        id: 1,
        at,
        actorId: "jola",
        tableName: "weddings",
        op: "UPDATE",
        oldData: { applied_reference_date: "2027-09-03" },
        newData: { applied_reference_date: "2027-03-12" },
      },
      {
        id: 2,
        at,
        actorId: "jola",
        tableName: "weddings",
        op: "UPDATE",
        oldData: { applied_reference_date: "2027-09-03", rite: "a" },
        newData: { applied_reference_date: "2027-09-03", rite: "b" },
      },
      {
        id: 3,
        at,
        actorId: "jola",
        tableName: "tasks",
        op: "UPDATE",
        oldData: { status: "todo", title: "Fotografo" },
        newData: { status: "done", title: "Fotografo" },
      },
      {
        id: 4,
        at,
        actorId: "jola",
        tableName: "tasks",
        op: "INSERT",
        newData: { title: "Fedi", source: "user" },
      },
      {
        id: 5,
        at,
        actorId: "jola",
        tableName: "tasks",
        op: "INSERT",
        newData: { title: "Template", source: "template" },
      },
      {
        id: 6,
        at,
        actorId: "jola",
        tableName: "budget_versions",
        op: "INSERT",
        newData: { total_cents: 3_000_000 },
      },
      {
        id: 7,
        at,
        actorId: "jola",
        tableName: "payments",
        op: "UPDATE",
        oldData: { paid: false },
        newData: { paid: true },
      },
      {
        id: 8,
        at,
        actorId: "jola",
        tableName: "invitations",
        op: "UPDATE",
        oldData: {},
        newData: { token_hash: "x" },
      },
      {
        id: 9,
        at,
        actorId: "jola",
        tableName: "weddings",
        op: "UPDATE",
        oldData: { applied_reference_date: "2027-09-03" },
        newData: { applied_reference_date: null },
      },
    ] as const;
    expect(texts({ audit })).toEqual([
      "Jolanda ha completato «Fotografo»",
      "Jolanda ha aggiunto il compito «Fedi»",
      "Jolanda ha impostato il budget a € 30.000",
      "Jolanda ha segnato un pagamento come pagato",
    ]);
  });

  it("shows a reference change once, from the decision event, with the date", () => {
    const at = "2026-11-21T10:00:00Z";
    const items = buildNews({
      ...base,
      audit: [
        {
          id: 1,
          at,
          actorId: "jola",
          tableName: "weddings",
          op: "UPDATE",
          oldData: { applied_reference_date: "2027-09-03" },
          newData: { applied_reference_date: "2027-03-12" },
        },
      ],
      decisionEvents: [
        {
          id: 1,
          at,
          kind: "reference_set",
          actorId: "jola",
          decisionKey: "date",
          referenceDate: "2027-03-12",
        },
      ],
    });
    expect(items.map((i) => i.text)).toEqual([
      "Jolanda ha impostato il 12 mar 2027 come riferimento per le scadenze",
    ]);
  });

  it("shows system events only with a neutral phrase, never attributed", () => {
    const at = "2026-11-21T10:00:00Z";
    expect(
      texts({
        audit: [
          {
            id: 1,
            at,
            actorId: null,
            tableName: "tasks",
            op: "INSERT",
            newData: { title: "X", source: "user" },
          },
        ],
        decisionEvents: [
          {
            id: 1,
            at,
            kind: "reference_auto",
            actorId: null,
            decisionKey: "date",
            referenceDate: "2027-03-12",
          },
          { id: 2, at, kind: "chosen", actorId: null, decisionKey: "date" },
        ],
      }),
    ).toEqual(["Il riferimento è tornato automatico: ora le scadenze seguono il 12 mar 2027"]);
  });

  it("maps account events, including transparency for a temporary code", () => {
    const at = "2026-11-21T10:00:00Z";
    expect(
      texts({
        accountEvents: [
          { id: 1, at, kind: "temp_code_set", actorId: "jola", targetUserId: "tito" },
          {
            id: 2,
            at: "2026-11-21T11:00:00Z",
            kind: "email_changed",
            actorId: "jola",
            targetUserId: null,
          },
          {
            id: 3,
            at: "2026-11-21T12:00:00Z",
            kind: "code_changed",
            actorId: "jola",
            targetUserId: null,
          },
          {
            id: 4,
            at: "2026-11-21T13:00:00Z",
            kind: "invite_revoked",
            actorId: "jola",
            targetUserId: null,
          },
          {
            id: 5,
            at: "2026-11-21T14:00:00Z",
            kind: "partner_account_created",
            actorId: "jola",
            targetUserId: "tito",
          },
          {
            id: 6,
            at: "2026-11-21T15:00:00Z",
            kind: "temp_code_set",
            actorId: "tito",
            targetUserId: "jola",
          },
        ],
      }),
    ).toEqual([
      "Jolanda ha creato il tuo accesso",
      "Jolanda ha annullato l'invito",
      "Jolanda ha cambiato il proprio codice d'accesso",
      "Jolanda ha cambiato la propria email di accesso",
      "Jolanda ha impostato un codice temporaneo per te",
    ]);
  });

  it("email service events: sentences without values, a link to the page, unknown kinds ignored", () => {
    const kinds = [
      "email_service_secret",
      "email_service_address",
      "email_service_on",
      "email_service_off",
      "email_service_removed",
    ] as const;
    const items = buildNews({
      ...base,
      accountEvents: [
        ...kinds.map((kind, index) => ({
          id: index + 1,
          at: `2026-11-21T1${index}:00:00Z`,
          kind,
          actorId: "jola",
          targetUserId: null,
        })),
        {
          id: 99,
          at: "2026-11-21T19:00:00Z",
          kind: "from_the_future" as never,
          actorId: "jola",
          targetUserId: null,
        },
      ],
    });
    expect(items.map((i) => i.text)).toEqual([
      "Jolanda ha tolto i dati del servizio email.",
      "Jolanda ha spento le email dell'app.",
      "Jolanda ha acceso le email dell'app.",
      "Jolanda ha cambiato l'indirizzo del servizio email.",
      "Jolanda ha cambiato la password del servizio email.",
    ]);
    expect(items.every((i) => i.href === "/altro/servizio-email")).toBe(true);
  });

  it("sorts newest first across sources and honours the limit", () => {
    const items = buildNews({
      ...base,
      limit: 2,
      accountEvents: [
        {
          id: 1,
          at: "2026-11-21T10:00:00Z",
          kind: "code_changed",
          actorId: "jola",
          targetUserId: null,
        },
      ],
      decisionEvents: [
        { id: 1, at: "2026-11-23T10:00:00Z", kind: "chosen", actorId: "jola", decisionKey: "date" },
        {
          id: 2,
          at: "2026-11-22T10:00:00Z",
          kind: "reopened",
          actorId: "jola",
          decisionKey: "location",
        },
      ],
    });
    expect(items.map((i) => i.id)).toEqual(["decision:1", "decision:2"]);
  });

  it("falls back to the label and then to a generic name when a name is missing", () => {
    expect(
      texts({
        people: [{ userId: "jola", label: "Sposa" }],
        decisionEvents: [
          {
            id: 1,
            at: "2026-11-21T10:00:00Z",
            kind: "chosen",
            actorId: "jola",
            decisionKey: "location",
          },
        ],
      }),
    ).toEqual(["Sposa ha scelto la location"]);
    expect(
      texts({
        people: [],
        decisionEvents: [
          { id: 1, at: "2026-11-21T10:00:00Z", kind: "chosen", actorId: "x", decisionKey: "other" },
        ],
      }),
    ).toEqual(["il tuo partner ha fatto una scelta"]);
  });

  it("formats short dates", () => {
    expect(formatShortDate("2027-03-12")).toBe("12 mar 2027");
    expect(formatShortDate("2027-09-03")).toBe("3 set 2027");
  });
});

describe("news of the guests' photos (BR21)", () => {
  const event = (kind: string, extra: Record<string, unknown> = {}) => ({
    id: kind,
    at: "2026-11-21T10:00:00Z",
    kind: kind as never,
    actorId: "jola",
    serviceKind: null,
    n: 1,
    ...extra,
  });

  it("says what the partner did, with numbers, and where it leads", () => {
    const news = buildNews({
      ...base,
      photoEvents: [
        event("service_connected", { serviceKind: "drive" }),
        event("photos_deleted", { n: 3, at: "2026-11-21T09:00:00Z" }),
      ],
    });
    expect(news.map((n) => [n.text, n.href])).toEqual([
      ["Jolanda ha collegato Google Drive per le foto.", "/altro/foto-ospiti"],
      ["Jolanda ha eliminato 3 file degli ospiti.", "/invitati/foto"],
    ]);
  });

  it("has a sentence for every change, and none for the viewer, the daily job or a new QR", () => {
    const kinds = [
      "switched_on",
      "switched_off",
      "stopped",
      "reopened",
      "limits_changed",
      "qr_changed",
      "trial_started",
      "service_paused",
      "service_disconnected",
      "all_deleted",
      "trial_deleted",
      "uploader_renamed",
      "uploader_blocked",
      "uploader_unblocked",
      "gallery_on",
      "gallery_off",
      "files_hidden",
      "files_shown",
    ];
    expect(texts({ photoEvents: kinds.map((k) => event(k)) })).toHaveLength(kinds.length);
    expect(
      texts({
        photoEvents: [
          event("qr_created"),
          event("photos_deleted", { actorId: null }),
          event("stopped", { actorId: "tito" }),
          event("something_new"),
        ],
      }),
    ).toEqual([]);
  });
});
