import { useRouter } from "next/navigation";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";

/**
 * A form action that always answers: without an answer from the server (network gone) the form says
 * what it does not know was saved, instead of leaving for the error page. `onLost` reads the page
 * again, so that the person can check.
 */
export function answered<State, Payload>(
  action: (previous: State, payload: Payload) => Promise<State>,
  lost: State,
  onLost: () => void,
): (previous: State, payload: Payload) => Promise<State> {
  return async (previous, payload) => {
    const result = await attempt(() => action(previous, payload));
    if (result !== "lost") return result;
    onLost();
    return lost;
  };
}

export const lostForm = (what: string) => ({
  status: "error" as const,
  message: lostMessage(what),
});

/** Reads the page again once the app answers. */
export function useReread(): () => void {
  const router = useRouter();
  return () => readAgain(() => router.refresh());
}
