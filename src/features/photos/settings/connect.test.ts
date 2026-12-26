import { beforeEach, describe, expect, it, vi } from "vitest";

/** The two forms and Google's way back: the access code, the sealed cookie, what gets stored and logged. */
const mocks = vi.hoisted(() => ({
  writer: {
    userId: "u",
    email: "tito@example.test",
    weddingId: "11111111-1111-4111-8111-111111111111",
    db: {},
  },
  outcome: { status: "ok" as string },
  setUpB2: vi.fn(),
  connectR2: vi.fn(),
  exchange: vi.fn(),
  cookie: null as string | null,
  saved: [] as { action: string; fields?: Record<string, unknown>; box?: Uint8Array | null }[],
  log: [] as string[],
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    set: (_name: string, value: string) => void (mocks.cookie = value),
    get: () => (mocks.cookie ? { value: mocks.cookie } : undefined),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/login", () => ({ verifyCurrentCode: async () => mocks.outcome }));
vi.mock("@/features/photos/settings/session", () => ({ getWriter: async () => mocks.writer }));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date() }));
vi.mock("@/lib/storage", async (original) => ({
  ...(await original<typeof import("@/lib/storage")>()),
  setUpB2: mocks.setUpB2,
  connectR2: mocks.connectR2,
  exchangeCode: mocks.exchange,
}));
vi.mock("@/features/photos/service-store", async (original) => {
  const actual = await original<typeof import("@/features/photos/service-store")>();
  return {
    ...actual,
    savePhotoService: async (input: (typeof mocks.saved)[number]) => {
      mocks.saved.push(input);
      return { id: "s", version: 1 };
    },
    readPhotoService: async () => ({
      pending_box: actual
        .sealStorageSecret(
          { clientId: "c.apps.googleusercontent.com", clientSecret: "s" },
          mocks.writer.weddingId,
          "drive",
        )
        .toString("base64"),
    }),
  };
});

vi.stubEnv("RSVP_LINK_SECRET", "local-fake-rsvp-secret-0123456789abcdef");
vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://r2y.example.test");
vi.spyOn(console, "warn").mockImplementation((line) => void mocks.log.push(String(line)));

const { connectB2, connectCloudflare, startDrive } = await import("./actions");
const { openStorageSecret } = await import("@/features/photos/service-store");
const { StorageError } = await import("@/lib/storage");
const { GET } = await import("@/app/(app)/altro/foto-ospiti/google/route");
const { NextRequest } = await import("next/server");

const DRIVE = {
  clientId: "42-a.apps.googleusercontent.com",
  clientSecret: "secret-client-1234",
  accessCode: "Code12345678",
};
const B2 = { keyId: "master-id-1234", key: "master-key-5678", accessCode: "Code12345678" };
const R2 = {
  address: "https://0123456789abcdef0123456789abcdef.eu.r2.cloudflarestorage.com",
  bucket: "foto",
  keyId: "r2-key-id-1234",
  key: "r2-secret-5678",
  accessCode: "Code12345678",
};

beforeEach(() => {
  mocks.outcome.status = "ok";
  mocks.saved = [];
  mocks.log = [];
  mocks.cookie = null;
  mocks.setUpB2.mockReset();
  mocks.connectR2.mockReset();
  mocks.exchange.mockReset();
});

const opened = (box: Uint8Array, kind: "drive" | "b2" | "r2") =>
  openStorageSecret(Buffer.from(box).toString("base64"), mocks.writer.weddingId, kind);

describe("connecting", () => {
  it("a wrong access code stores nothing and calls nobody", async () => {
    mocks.outcome.status = "invalid";
    await expect(connectB2(B2)).resolves.toMatchObject({ ok: false, field: "code" });
    await expect(startDrive(DRIVE)).resolves.toMatchObject({ ok: false, field: "code" });
    await expect(connectCloudflare(R2)).resolves.toMatchObject({ ok: false, field: "code" });
    expect(mocks.setUpB2).not.toHaveBeenCalled();
    expect(mocks.connectR2).not.toHaveBeenCalled();
    expect(mocks.saved).toEqual([]);
  });

  it("Google: the two codes are sealed, and the address asks for drive.file with our return", async () => {
    const result = await startDrive(DRIVE);
    if (!result.ok) throw new Error(result.message);
    const url = new URL(result.url);
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://r2y.example.test/altro/foto-ospiti/google",
    );
    expect(url.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
    expect(result.url).not.toContain(DRIVE.clientSecret);
    expect(mocks.cookie).not.toContain(url.searchParams.get("state"));
    expect(opened(mocks.saved[0]!.box!, "drive")).toEqual({
      clientId: DRIVE.clientId,
      clientSecret: DRIVE.clientSecret,
    });
  });

  it("Backblaze: the master key is used once and never stored", async () => {
    mocks.setUpB2.mockResolvedValue({
      config: { endpoint: "e", region: "eu-central-003", bucket: "b" },
      secret: { keyId: "bucket-key-id", key: "bucket-key" },
      account: "b2:acc:b",
    });
    await expect(connectB2(B2)).resolves.toEqual({ ok: true });
    const kept = JSON.stringify(opened(mocks.saved[0]!.box!, "b2"));
    expect(kept).toContain("bucket-key");
    expect(kept).not.toContain("master");
  });

  it("Backblaze refused: the code on the screen, in check_code and in the log, nothing else", async () => {
    mocks.setUpB2.mockRejectedValue(new StorageError("b2", "CHIAVE", 401, 1));
    await expect(connectB2(B2)).resolves.toEqual({ ok: false, code: "B1-CHIAVE" });
    expect(mocks.saved).toEqual([
      expect.objectContaining({ action: "check", fields: { check_code: "B1-CHIAVE" } }),
    ]);
    expect(mocks.log).toEqual(["foto: B1-CHIAVE"]);
  });
});

describe("connecting Cloudflare", () => {
  it("an empty or broken field is said on that field, before anything else", async () => {
    for (const [input, field] of [
      [{ ...R2, address: " " }, "address"],
      [{ ...R2, keyId: "a b" }, "first"],
      [{ ...R2, key: "" }, "second"],
    ] as const) {
      await expect(connectCloudflare(input)).resolves.toMatchObject({ ok: false, field });
    }
    expect(mocks.connectR2).not.toHaveBeenCalled();
    expect(mocks.saved).toEqual([]);
  });

  it("proved, then kept sealed for the check", async () => {
    mocks.connectR2.mockResolvedValue({
      config: { endpoint: R2.address, region: "auto", bucket: R2.bucket },
      secret: { keyId: R2.keyId, key: R2.key },
      account: "r2:acc:foto",
    });
    await expect(connectCloudflare(R2)).resolves.toEqual({ ok: true });
    expect(mocks.saved[0]).toMatchObject({ action: "pending" });
    expect(opened(mocks.saved[0]!.box!, "r2")).toMatchObject({
      key: R2.key,
      account: "r2:acc:foto",
    });
  });

  it("refused: only our code on the screen, in check_code and in the log", async () => {
    mocks.connectR2.mockRejectedValue(new StorageError("r2", "REGIONE", undefined, 1));
    const result = await connectCloudflare(R2);
    expect(result).toEqual({ ok: false, code: "R1-REGIONE" });
    expect(mocks.log).toEqual(["foto: R1-REGIONE"]);
    expect(JSON.stringify([result, mocks.log, mocks.saved])).not.toContain(R2.key);
  });
});

describe("Google's way back", () => {
  const back = async (query: string) => {
    const response = await GET(
      new NextRequest(`https://r2y.example.test/altro/foto-ospiti/google?${query}`),
    );
    return new URL(response.headers.get("location")!).search;
  };
  const started = async () => {
    const result = await startDrive(DRIVE);
    if (!result.ok) throw new Error(result.message);
    mocks.saved = [];
    return new URL(result.url).searchParams.get("state")!;
  };

  it("another state, or no cookie: nothing is exchanged", async () => {
    await started();
    await expect(back("state=other&code=x")).resolves.toBe("?s=drive&e=D1-SESSIONE");
    mocks.cookie = null;
    await expect(back("code=x")).resolves.toBe("?s=drive&e=D1-SESSIONE");
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it("consent refused", async () => {
    const state = await started();
    await expect(back(`state=${state}&error=access_denied`)).resolves.toBe("?s=drive&e=D1-NEGATO");
  });

  it("consent given: exchanged with the verifier, kept sealed, on to the check", async () => {
    const state = await started();
    mocks.exchange.mockResolvedValue({ clientId: "c", clientSecret: "s", refreshToken: "r" });
    await expect(back(`state=${state}&code=abc`)).resolves.toBe("?s=drive");
    expect(mocks.exchange.mock.calls[0]![0]).toMatchObject({
      code: "abc",
      verifier: expect.stringMatching(/^[\w-]{40,}$/),
    });
    expect(opened(mocks.saved[0]!.box!, "drive")).toMatchObject({ refreshToken: "r" });
  });
});
