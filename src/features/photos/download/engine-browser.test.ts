import { describe, expect, it } from "vitest";
import { folderFromHandle } from "./engine-browser";

const named = (name: string) => Object.assign(new Error(name), { name });

/** A directory handle in memory, with or without `move`. */
function directory(move: "works" | "refused" | "absent", initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const handle = (name: string) => ({
    kind: "file" as const,
    get name() {
      return name;
    },
    getFile: async () => new File([files.get(name) ?? ""], name),
    async createWritable() {
      let text = "";
      return {
        write: async (chunk: Uint8Array) => void (text += new TextDecoder().decode(chunk)),
        close: async () => void files.set(name, text),
        abort: async () => {},
      };
    },
    ...(move === "absent"
      ? {}
      : {
          async move(to: string) {
            if (move === "refused") throw named("NotSupportedError");
            files.set(to, files.get(name)!);
            files.delete(name);
          },
        }),
  });
  const fake = {
    async getFileHandle(name: string, options?: { create?: boolean }) {
      if (!files.has(name)) {
        if (!options?.create) throw named("NotFoundError");
        files.set(name, "");
      }
      return handle(name);
    },
    removeEntry: async (name: string) => void files.delete(name),
    async *values() {
      for (const name of files.keys()) yield handle(name);
    },
  };
  return { folder: folderFromHandle(fake as unknown as FileSystemDirectoryHandle), files };
}

const bytes = (text: string) => new TextEncoder().encode(text);

describe("the chosen folder (AC14)", () => {
  it("shows the name only when the file is complete", async () => {
    const { folder, files } = directory("works");
    const writer = await folder.create("a.jpg");
    await writer.write(bytes("abc"));
    expect([...files.keys()]).toEqual(["a.jpg.parziale"]);
    await writer.commit();
    expect([...files]).toEqual([["a.jpg", "abc"]]);
    expect(await folder.list()).toEqual([{ name: "a.jpg", bytes: 3 }]);
    expect(await folder.read("a.jpg")).toBe("abc");
    expect(await folder.read("b.jpg")).toBeNull();
  });

  it.each(["works", "refused", "absent"] as const)(
    "leaves nothing of its own after an abort, move %s",
    async (move) => {
      const { folder, files } = directory(move, { "mio.jpg": "x" });
      const writer = await folder.create("a.jpg");
      await writer.write(bytes("ab"));
      await writer.abort();
      expect([...files]).toEqual([["mio.jpg", "x"]]);
    },
  );

  it.each(["refused", "absent"] as const)("saves also when move is %s", async (move) => {
    const { folder, files } = directory(move);
    for (const name of ["a.jpg", "b.jpg"]) {
      const writer = await folder.create(name);
      await writer.write(bytes(name));
      await writer.commit();
    }
    expect([...files]).toEqual([
      ["a.jpg", "a.jpg"],
      ["b.jpg", "b.jpg"],
    ]);
  });

  it("does not remove on abort a file that was already there", async () => {
    const { folder, files } = directory("absent", { "a.jpg": "vecchio" });
    const writer = await folder.create("a.jpg");
    await writer.abort();
    expect(files.get("a.jpg")).toBe("vecchio");
  });
});
