"use client";

import { useActionState, type ComponentProps } from "react";
import { RsvpClosed } from "./RsvpClosed";
import type { RsvpAction } from "./RsvpForm";
import { IDLE } from "./state";

/**
 * The closed page on load. It holds a `useActionState` on the SAME bound action as the open form, in
 * the same tree position, so that the server can hand it the result of a form posted WITHOUT
 * JavaScript: the POST re-renders this page, and when the DB refused the late submit the state is
 * `closed` and the banner becomes the refusal alert (AC11). A plain load has the idle state.
 */
export function RsvpClosedGate({
  action,
  people,
  deadlineOn,
  ...rest
}: Omit<ComponentProps<typeof RsvpClosed>, "refused"> & { action: RsvpAction }) {
  const [state] = useActionState(action, IDLE);
  const refused = state.status === "closed";
  return (
    <RsvpClosed
      {...rest}
      people={refused ? state.people : people}
      deadlineOn={refused ? state.deadlineOn : deadlineOn}
      refused={refused}
    />
  );
}
