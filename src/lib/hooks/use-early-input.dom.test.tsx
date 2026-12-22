// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEarlyInput } from "./use-early-input";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  cleanup();
  document.body.innerHTML = "";
});

function Field({ as: Tag, server }: { as: "input" | "textarea"; server: string }) {
  const [value, setValue] = useState(server);
  const [, rerender] = useState(0);
  useEarlyInput("field", value, setValue);
  return (
    <>
      <Tag id="field" value={value} onChange={(event) => setValue(event.target.value)} />
      <output>{value}</output>
      <button onClick={() => rerender((n) => n + 1)}>altro</button>
    </>
  );
}

async function hydrate(as: "input" | "textarea", server: string, typed: string | null) {
  const container = document.body.appendChild(document.createElement("div"));
  const ui = <Field as={as} server={server} />;
  container.innerHTML = renderToString(ui);
  const el = document.getElementById("field") as HTMLInputElement | HTMLTextAreaElement;
  if (typed !== null) el.value = typed;
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  await act(async () => {
    root = hydrateRoot(container, ui);
  });
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
  act(() => screen.getByRole("button").click()); // any later render
  return { shown: el.value, state: screen.getByRole("status").textContent };
}

describe("useEarlyInput", () => {
  it.each([
    ["input", "", "presto"],
    ["input", "dal server", "presto"],
    ["input", "dal server", ""],
    ["textarea", "", "presto"],
    ["textarea", "dal server", "presto"], // React resets this one while hydrating
    ["textarea", "dal server", ""],
  ] as const)("%s with server value %j keeps the early %j", async (as, server, typed) => {
    expect(await hydrate(as, server, typed)).toEqual({ shown: typed, state: typed });
  });

  it("leaves an untouched field alone", async () => {
    expect(await hydrate("textarea", "dal server", null)).toEqual({
      shown: "dal server",
      state: "dal server",
    });
  });

  it("never reads a field mounted later, not even one with the same id (a form reset by key)", () => {
    const view = render(<Field key="a" as="input" server="" />);
    (document.getElementById("field") as HTMLInputElement).value = "vecchio";
    view.rerender(<Field key="b" as="input" server="" />);
    expect((document.getElementById("field") as HTMLInputElement).value).toBe("");
    expect(screen.getByRole("status").textContent).toBe("");
  });
});
