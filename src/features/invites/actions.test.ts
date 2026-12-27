import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getClaims: vi.fn(),
  saveSettings: vi.fn(),
  saveText: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getClaims: mocks.getClaims } }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("./data", () => ({
  loadInvites: vi.fn(),
  saveSettings: mocks.saveSettings,
  saveText: mocks.saveText,
  SAVE_ERROR: "errore",
}));

import { saveSettingsAction, saveTextAction } from "./actions";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "u" } } });
});

/** The pages the router keeps for 30 s must not show what was there before a save. */
describe.each([
  [
    "settings",
    () => saveSettingsAction({ version: 1, patch: { first_partner: 2 } }),
    mocks.saveSettings,
  ],
  [
    "text",
    () => saveTextAction({ event: "wedding", field: "phrase", version: 1, value: "Ciao" }),
    mocks.saveText,
  ],
])("saving the %s", (_name, save, write) => {
  it("forgets the kept pages once it is written", async () => {
    write.mockResolvedValue({ ok: true });
    await save();
    expect(write).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/invitati");
  });

  it("leaves them when nothing was written", async () => {
    write.mockResolvedValue({ ok: false, code: "error", message: "errore" });
    await save();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
