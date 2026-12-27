"use client";

import { useEffect, useState } from "react";
import { currentSubscription } from "./subscription";

/** The address of this browser's alerts, if it has them: it travels with the forms that end sessions. */
export function PushAddressField() {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    void currentSubscription().then((subscription) => setAddress(subscription?.endpoint ?? null));
  }, []);
  return address ? <input type="hidden" name="push" value={address} /> : null;
}
