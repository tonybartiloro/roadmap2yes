import { attempt, lostMessage } from "@/components/lost-write";

/**
 * A form action that always answers: without an answer from the server (network gone) the form says
 * what it does not know was saved, instead of leaving for the error page.
 */
export function answered<State, Payload>(
  action: (previous: State, payload: Payload) => Promise<State>,
  lost: State,
): (previous: State, payload: Payload) => Promise<State> {
  return async (previous, payload) => {
    const result = await attempt(() => action(previous, payload));
    return result === "lost" ? lost : result;
  };
}

export const lostForm = (what: string) => ({
  status: "error" as const,
  message: lostMessage(what),
});
