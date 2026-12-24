"use client";

import type { InviteEvent } from "@/domain/invites";
import type { TestScreen } from "../test/contract";
import type { EmailService } from "./EmailOffer";
import type { PreviewOption } from "./summary";

export type TestInviteSheetProps = Readonly<{
  /** `optionId` "sample" = the sample names. */
  start: { event: InviteEvent; optionId: string };
  optionsOf: (event: InviteEvent) => readonly PreviewOption[];
  screenOf: (event: InviteEvent, optionId: string) => TestScreen;
  unsaved: (event: InviteEvent) => boolean;
  /** null = the emails are not available. */
  service: EmailService | null;
  onOpenChange: (open: boolean) => void;
}>;

/** "Manda una prova": the sheet comes with T6. */
export function TestInviteSheet(props: TestInviteSheetProps): null {
  void props;
  return null;
}
