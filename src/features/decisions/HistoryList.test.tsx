// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { HistoryList } from "./HistoryList";

it("says it has something unsaved only while a note is written (the return to the app waits for it)", async () => {
  const onAddNote = vi.fn(async () => ({ ok: true as const }));
  render(<HistoryList events={[]} onAddNote={onAddNote as never} />);
  const field = screen.getByLabelText("Aggiungi nota");
  const form = field.closest("form")!;
  expect(form.hasAttribute("data-saved")).toBe(true);
  fireEvent.input(field, { target: { value: "Chiedere del parcheggio" } });
  expect(form.hasAttribute("data-saved")).toBe(false);
  fireEvent.submit(form);
  await waitFor(() => expect(form.hasAttribute("data-saved")).toBe(true));
  expect(onAddNote).toHaveBeenCalledWith("Chiedere del parcheggio");
});
