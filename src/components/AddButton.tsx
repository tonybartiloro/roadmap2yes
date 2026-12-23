import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The round "+" of a section, in its header next to "Aiuto". It used to float over the page and covered amounts and
 * buttons at the right edge (FEAT-2026-027), so it is part of the header now.
 */
export function AddButton({
  label,
  onClick,
  testId,
}: {
  /** Accessible name: what it adds. */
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
      className="shrink-0 rounded-full"
      {...(testId ? { "data-testid": testId } : {})}
    >
      <Plus aria-hidden className="size-6!" />
    </Button>
  );
}
