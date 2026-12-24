// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, NO_TEXTS, type InvitesData } from "../data";
import { useInvitesDraft, type InvitesDraft } from "./use-invites-draft";

const actions = vi.hoisted(() => ({ saveSettings: vi.fn(), saveText: vi.fn(), reload: vi.fn() }));
vi.mock("../actions", () => ({
  saveSettingsAction: actions.saveSettings,
  saveTextAction: actions.saveText,
  reloadInvitesAction: actions.reload,
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const data = (phrase: string | null = null, version = 0): InvitesData => ({
  settings: DEFAULT_SETTINGS,
  texts: { ...NO_TEXTS, wedding: { ...NO_TEXTS.wedding, phrase: { value: phrase, version } } },
  date: "2027-09-03",
  datePeriod: false,
  place: "Fiesole",
  openLinkIds: [],
});
const open = (initial: InvitesData | null = data()) =>
  renderHook(({ page }: { page: InvitesData | null }) => useInvitesDraft(page, 2), { initialProps: { page: initial } });
const at = (result: { current: InvitesDraft | null }) => result.current!;
const phraseOf = (result: { current: InvitesDraft | null }) => at(result).save.saved.texts.wedding.phrase;
const fail = { ok: false, code: "error", message: "No" };

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("useInvitesDraft", () => {
  it("is null without data, and takes the page's data when it comes", () => {
    const { result, rerender } = open(null);
    expect(result.current).toBeNull();
    rerender({ page: data("Vi aspettiamo", 2) });
    expect(phraseOf(result)).toEqual({ value: "Vi aspettiamo", version: 2 });
  });

  it("keeps drafts and Per chi across the event and the channel", () => {
    const { result } = open();
    act(() => {
      at(result).setDraft("wedding.phrase", "Bozza");
      at(result).setChosen("group:g");
    });
    act(() => {
      at(result).setEvent("party");
      at(result).setChannel("email");
    });
    expect(at(result).drafts["wedding.phrase"]).toBe("Bozza");
    expect(at(result).chosen).toBe("group:g");
    expect([...at(result).dirty]).toEqual(["wedding.phrase"]);
  });

  it("asks before closing the page only while there is a draft", () => {
    const { result } = open();
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    act(() => at(result).setDraft("party.chat", "Ciao"));
    expect(leave()).toBe(true);
    act(() => at(result).setDraft("party.chat", undefined));
    expect(leave()).toBe(false);
  });

  it("a saved draft is gone; data read again enters, an older version does not", async () => {
    actions.saveText.mockResolvedValue({ ok: true, value: "Mia", version: 1 });
    const { result, rerender } = open();
    act(() => at(result).setDraft("wedding.phrase", "Mia"));
    act(() => at(result).save.changeText("wedding", "phrase", "Mia"));
    await waitFor(() => expect(at(result).drafts).toEqual({}));
    rerender({ page: data() });
    expect(phraseOf(result).value).toBe("Mia");
    rerender({ page: data("Del partner", 2) });
    expect(phraseOf(result)).toEqual({ value: "Del partner", version: 2 });
  });

  it("data read again keeps the version a draft started from: the conflict dialog is not skipped", async () => {
    actions.saveText.mockResolvedValue({ ok: false, code: "changed_elsewhere" });
    actions.reload.mockResolvedValue(data("Del partner", 1));
    const { result, rerender } = open();
    act(() => at(result).setDraft("wedding.phrase", "Mia"));
    rerender({ page: data("Del partner", 1) });
    expect(phraseOf(result).version).toBe(0);
    act(() => at(result).save.changeText("wedding", "phrase", "Mia"));
    await waitFor(() => expect(at(result).save.conflict?.kind).toBe("text"));
    expect(actions.saveText.mock.calls[0]![0].version).toBe(0);
    act(() => at(result).save.resolve(false));
    expect(at(result).drafts).toEqual({});
    expect(phraseOf(result).value).toBe("Del partner");
  });

  describe("the dialog is about one field only (REV-6)", () => {
    const theirs = (): InvitesData => {
      const read = data("Sua frase", 1);
      return { ...read, texts: { ...read.texts, wedding: { ...read.texts.wedding, chat: { value: "Suo messaggio", version: 1 } } } };
    };
    async function toDialog() {
      actions.saveText.mockResolvedValue({ ok: false, code: "changed_elsewhere" });
      actions.reload.mockResolvedValue(theirs());
      const { result } = open();
      act(() => {
        at(result).setDraft("wedding.phrase", "Mia frase");
        at(result).setDraft("wedding.chat", "Mio messaggio");
      });
      act(() => at(result).save.changeText("wedding", "phrase", "Mia frase"));
      await waitFor(() => expect(at(result).save.conflict).not.toBeNull());
      return result;
    }

    it("Salva comunque leaves the other draft on its own version: the partner's change there is asked too", async () => {
      const result = await toDialog();
      actions.saveText.mockResolvedValueOnce({ ok: true, value: "Mia frase", version: 2 });
      act(() => at(result).save.resolve(true));
      await waitFor(() => expect(at(result).drafts).toEqual({ "wedding.chat": "Mio messaggio" }));
      expect(at(result).save.saved.texts.wedding.chat.version).toBe(0);
      act(() => at(result).save.changeText("wedding", "chat", "Mio messaggio"));
      await waitFor(() => expect(at(result).save.conflict?.kind).toBe("text"));
      expect(actions.saveText.mock.calls.at(-1)![0]).toMatchObject({ field: "chat", version: 0 });
    });

    it("Annulla drops the draft of that field only", async () => {
      const result = await toDialog();
      act(() => at(result).save.resolve(false));
      expect(at(result).drafts).toEqual({ "wedding.chat": "Mio messaggio" });
      expect(phraseOf(result)).toEqual({ value: "Sua frase", version: 1 });
      expect(at(result).save.saved.texts.wedding.chat.version).toBe(0);
    });

    it("Annulla of a choice keeps every draft", async () => {
      actions.saveSettings.mockResolvedValue({ ok: false, code: "changed_elsewhere" });
      actions.reload.mockResolvedValue(theirs());
      const { result } = open();
      act(() => at(result).setDraft("wedding.chat", "Mio messaggio"));
      act(() => at(result).save.changeSettings({ wedding_palette: 2 }));
      await waitFor(() => expect(at(result).save.conflict?.kind).toBe("settings"));
      act(() => at(result).save.resolve(false));
      expect(at(result).drafts).toEqual({ "wedding.chat": "Mio messaggio" });
      expect(at(result).save.saved.texts.wedding.chat.version).toBe(0);
    });
  });

  it("Annulla of a saved text shows the previous one and leaves the other drafts", async () => {
    actions.saveText.mockImplementation(async ({ value, version }) => ({ ok: true, value, version: version + 1 }));
    const { result } = open(data("Prima", 1));
    act(() => at(result).setDraft("party.chat", "Bozza"));
    act(() => at(result).save.changeText("wedding", "phrase", "Dopo"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    act(() => toast.mock.calls[0]![1].action.onClick());
    await waitFor(() => expect(phraseOf(result)).toEqual({ value: "Prima", version: 3 }));
    expect(at(result).drafts).toEqual({ "party.chat": "Bozza" });
  });

  it("the error says where it happened", async () => {
    actions.saveSettings.mockResolvedValue(fail);
    actions.saveText.mockResolvedValue(fail);
    const { result } = open();
    for (const [patch, target] of [
      [{ wedding_palette: 2 }, "look"],
      [{ party_time: "18:00" }, "time"],
      [{ first_partner: 2 }, "first"],
    ] as const) {
      act(() => at(result).save.changeSettings(patch));
      await waitFor(() => expect(at(result).save.failed?.target).toBe(target));
    }
    act(() => at(result).save.changeText("party", "chat", "Ciao"));
    await waitFor(() => expect(at(result).save.failed?.target).toBe("party.chat"));
  });
});
