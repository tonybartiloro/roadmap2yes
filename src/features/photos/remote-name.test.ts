// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  STAND_IN,
  startStandIn,
  type StandIn,
} from "../../../tests/support/storage-stand-in/server";
import { setUpB2 } from "@/lib/storage/b2-setup";
import { s3Storage } from "@/lib/storage/s3";
import type { StoredPhoto } from "./public-rpc";

vi.mock("server-only", () => ({}));

import { remoteName } from "./uploads";

/** On Backblaze the name is part of the object key, and `play` hands a signed address of it to any guest. */
let standIn: StandIn;
beforeAll(async () => {
  standIn = await startStandIn();
});
afterAll(() => standIn.close());

const stored = {
  createdAt: "2031-06-12T16:00:00Z",
  name: "Marta Rossi",
  person: true,
  seq: 7,
  mime: "video/quicktime",
} as StoredPhoto;

describe("the name on the service (SEC2-4)", () => {
  it("a person of a personal link is 'Ospite', never a surname", async () => {
    const deps = { fetch: standIn.fetch };
    const setup = await setUpB2(STAND_IN.b2.master, "https://sito.example.test", deps);
    const { ref } = await s3Storage("b2", setup, deps).open({
      name: remoteName(stored),
      mime: stored.mime,
      bytes: 10,
      origin: "https://sito.example.test",
      way: "direct",
    });
    expect(ref).toMatch(/^foto\/[0-9a-f-]+\/2031-06-12_18-00_Ospite_0007\.mov$/);
  });

  it("a typed name stays", () => {
    expect(remoteName({ ...stored, name: "Anna", person: false })).toContain("_Anna_");
  });
});
