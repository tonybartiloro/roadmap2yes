import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The "+" of a section, in its header next to "Aiuto": a circle on phones, "+ Aggiungi" from 768 px.
 * It used to float over the page and covered amounts and buttons at the right edge (FEAT-2026-027),
 * so it is part of the header now.
 */
export function AddButton({
  label,
  onClick,
  testId,
}: {
  /** Accessible name: what it adds. Start it with "Aggiungi", the visible word. */
  label: string;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <Button
      type="button"
      size="icon"
      aria-label={label}
      onClick={onClick}
      className="shrink-0 md:w-auto md:px-[18px]"
      {...(testId ? { "data-testid": testId } : {})}
    >
      <Plus aria-hidden className="size-6! md:size-5!" />
      <span className="hidden md:inline">Aggiungi</span>
    </Button>
  );
}
