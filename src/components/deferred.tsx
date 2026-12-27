"use client";

import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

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
 */
export function deferred<P extends object>(load: () => Promise<ComponentType<P>>): Deferred<P> {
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
    useEffect(() => {
      if (loaded) return;
      let gone = false;
      let told = false;
      const slow = setTimeout(() => {
        told = true;
        toast.loading("Apro…", { id: WAITING_ID });
      }, SLOW_MS);
      const done = () => {
        clearTimeout(slow);
        if (told) toast.dismiss(WAITING_ID);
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
      // `props`: asked again by the screen (another tap) means trying again.
    }, [attempt, props]);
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
 * Like `deferred`, for a part of the page the server draws too (a tab the address can ask for): the server's
 * HTML stays on screen while the code arrives, so there is no gap on a full load.
 */
export function deferredView<P extends object>(load: () => Promise<ComponentType<P>>): Deferred<P> {
  let loaded: ComponentType<P> | null = null;
  const keep = () => load().then((component) => (loaded = component));
  const Lazy = lazy(() =>
    keep().then(
      (component) => ({ default: component }),
      () => ({ default: ViewFailed as ComponentType<P> }),
    ),
  );

  function DeferredView(props: P) {
    // chosen once per mount: changing kind later would mount the view again and lose what it holds
    const [View] = useState<ComponentType<P>>(() => loaded ?? Lazy);
    return (
      <Suspense fallback={null}>
        <View {...props} />
      </Suspense>
    );
  }

  registered.push(keep);
  return Object.assign(DeferredView, { preload: () => void keep().catch(() => undefined) });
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
