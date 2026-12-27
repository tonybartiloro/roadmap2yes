"use client";

import {
  createElement,
  Suspense,
  use,
  useEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/components/use-hydrated";

/** Past this, an opening that is still waiting for its code says so. */
export const SLOW_MS = 400;
const WAITING_ID = "deferred-waiting";
const FAILED_ID = "deferred-failed";
const FAILED = "Non riesco ad aprire. Controlla la connessione.";

const registered: (() => Promise<unknown>)[] = [];
/** Every deferred part declared so far, downloaded: component tests call it once, so that openings are immediate. */
export const preloadAllDeferred = () => Promise.all(registered.map((load) => load()));

export type Deferred<P> = ComponentType<P> & {
  /** Downloads the code ahead of the opening; a failure is kept for the opening to say. */
  preload: () => void;
};

/**
 * A sheet, dialog or view whose code is not part of the page's first load. Once downloaded it renders at once, like
 * an ordinary component (no placeholder, so no flash, and focus moves as before). Until then it draws nothing; a slow
 * or failed download is told in a notice, with a retry. Where the screen is idle, `usePreload` downloads it first.
 *
 * `requestOf` says what the person asked for: after a failure the download is tried again only when that changes
 * (another tap), never because the screen drew itself again, so that nothing opens by itself later.
 */
export function deferred<P extends object>(
  load: () => Promise<ComponentType<P>>,
  requestOf: (props: P) => unknown = () => null,
): Deferred<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  let failures = 0;
  const fetchCode = () =>
    (pending ??= load().then(
      (component) => (loaded = component),
      (error: unknown) => {
        pending = null;
        failures += 1;
        throw error;
      },
    ));

  function DeferredComponent(props: P) {
    const [, setArrived] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const request = requestOf(props);
    const told = useRef(false);
    // the notice of a failure goes with whoever asked: its "Riprova" could do nothing after
    useEffect(
      () => () => {
        if (told.current) toast.dismiss(FAILED_ID);
      },
      [],
    );
    useEffect(() => {
      if (loaded) return;
      let gone = false;
      let waiting = false;
      const slow = setTimeout(() => {
        waiting = true;
        toast.loading("Apro…", { id: WAITING_ID });
      }, SLOW_MS);
      const done = () => {
        clearTimeout(slow);
        if (waiting) toast.dismiss(WAITING_ID);
      };
      fetchCode().then(
        () => {
          done();
          if (failures > 0) toast.dismiss(FAILED_ID);
          if (!gone) setArrived(true);
        },
        () => {
          done();
          if (gone) return;
          told.current = true;
          // A browser may remember that a file failed: the second time only a reload helps.
          const again = failures < 2;
          toast.error(FAILED, {
            id: FAILED_ID,
            duration: Infinity,
            action: {
              label: again ? "Riprova" : "Ricarica",
              onClick: () => (again ? setAttempt((n) => n + 1) : window.location.reload()),
            },
          });
        },
      );
      return () => {
        gone = true;
        done();
      };
    }, [attempt, request]);
    const Loaded = loaded;
    return Loaded ? <Loaded {...props} /> : null;
  }

  registered.push(fetchCode);
  return Object.assign(DeferredComponent, {
    preload: () => void fetchCode().catch(() => undefined),
  });
}

/** In place of a view whose code did not arrive: the reason and a way to try again. */
function ViewFailed() {
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p>{FAILED}</p>
      <Button type="button" variant="outline" onClick={() => window.location.reload()}>
        Ricarica
      </Button>
    </div>
  );
}

/**
 * Like `deferred`, for a part of the page the server draws too (a tab the address can ask for). While the page is
 * still the server's HTML, the whole of it waits for this code: no boundary of its own, which React would empty at
 * the first update. Opened later, only its own place waits.
 */
export function deferredView<P extends object>(load: () => Promise<ComponentType<P>>): Deferred<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  let asked = false;
  /** A failure stays only for the view waiting for it: once that one goes, the next opening asks again. */
  const forget = () => {
    pending = null;
    asked = false;
  };
  function Failed() {
    useEffect(() => forget, []);
    return <ViewFailed />;
  }
  const keep = () =>
    (pending ??= load().then(
      (component) => (loaded = component),
      () => {
        // nobody waiting (a download ahead): nothing to say, and nothing to keep
        if (!asked) pending = null;
        return Failed as ComponentType<P>;
      },
    ));

  function Waiting(props: P) {
    if (!loaded) asked = true;
    // `createElement`: the component is not made here, only read once it has arrived
    return createElement(loaded ?? use(keep()), props);
  }

  function DeferredView(props: P) {
    // chosen once per mount: false while the server's HTML is being taken over
    const hydrated = useHydrated();
    const [own] = useState(hydrated);
    return own ? (
      <Suspense fallback={null}>
        <Waiting {...props} />
      </Suspense>
    ) : (
      <Waiting {...props} />
    );
  }

  registered.push(keep);
  return Object.assign(DeferredView, { preload: () => void keep() });
}

/** Once the page is on screen and the browser has nothing better to do, the code of what may be opened. */
export function usePreload(...all: readonly { preload: () => void }[]): void {
  useEffect(() => {
    const run = () => all.forEach((one) => one.preload());
    if (typeof window.requestIdleCallback !== "function") {
      const timer = setTimeout(run, 1500);
      return () => clearTimeout(timer);
    }
    const id = window.requestIdleCallback(run, { timeout: 4000 });
    return () => window.cancelIdleCallback(id);
    // the list is made of module constants: once per screen is enough
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** True from the first time `wanted` is: a sheet that animates or returns the focus on closing stays mounted. */
export function useLatch(wanted: boolean): boolean {
  const [seen, setSeen] = useState(wanted);
  if (wanted && !seen) setSeen(true);
  return seen || wanted;
}
