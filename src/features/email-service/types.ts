/** Shapes shared by the server and the page of "Servizio email". Nothing here can hold a secret. */
export type ServiceName = "gmail" | "resend";
export const SERVICES: readonly ServiceName[] = ["gmail", "resend"];

/** One stored service as the page sees it: the columns the browser may read, never the secret. */
export type ServiceRow = {
  service: ServiceName;
  version: number;
  address: string | null;
  senderName: string | null;
  replyTo: string | null;
  guestDailyCap: number | null;
  secretSavedAt: string | null;
  /** A test accepted less than 24 hours ago, no refused access since: switching on is possible. */
  readyToSwitchOn: boolean;
  failedCode: string | null;
  isActive: boolean;
};

export type LiveProblem = "refused" | "unreadable" | null;

export type ServicePageSnapshot =
  | { kind: "no_access" }
  | { kind: "managed" }
  | { kind: "unknown" }
  | {
      kind: "app";
      canWrite: boolean;
      /** Whoever is signed in: the test goes here. */
      partnerEmail: string;
      rows: Record<ServiceName, ServiceRow | null>;
      active: ServiceName | null;
      /** The address the emails leave from, when on. */
      fromAddress: string | null;
      problem: LiveProblem;
    };

/** Result of every action. Carries messages only: never the password, the key or the code. */
export type ServiceActionState =
  | { status: "idle" }
  | { status: "ok"; kind: "tested" | "saved" | "on" | "off" | "cleared"; message: string }
  | {
      status: "error";
      kind: "test_failed" | "conflict" | "other";
      message: string;
      field?: {
        name: "address" | "secret" | "replyTo" | "senderName" | "guestCap" | "code";
        message: string;
      };
    };

export const IDLE: ServiceActionState = { status: "idle" };
