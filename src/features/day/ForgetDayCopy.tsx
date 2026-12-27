"use client";

import { useEffect } from "react";
import { forgetAlerts } from "@/features/alerts/subscription";
import { forgetCopy } from "./device-copy";

/** On the pages of someone who is not (or no longer) in: the copy and the alerts of this phone go. */
export function ForgetDayCopy() {
  useEffect(() => {
    // the copy first: it does not wait for the push service
    void forgetCopy().then(forgetAlerts);
  }, []);
  return null;
}
