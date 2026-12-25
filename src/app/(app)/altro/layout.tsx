import { Suspense, type ReactNode } from "react";
import { OptionsFrame } from "./OptionsFrame";

/** No reads here: the frame cannot fail, and each page brings its own loading and error. */
export default function AltroLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <OptionsFrame>{children}</OptionsFrame>
    </Suspense>
  );
}
