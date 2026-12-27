"use client";

import { useEffect } from "react";
import { forgetCopy } from "./device-copy";

/** On the pages of someone who is not (or no longer) in: the copy of this phone goes. */
export function ForgetDayCopy() {
  useEffect(() => {
    void forgetCopy();
  }, []);
  return null;
}
