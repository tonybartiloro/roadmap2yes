import Link from "next/link";
import { ArrowLeft, Info, MailX } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EmailPreview } from "./EmailPreview";
import { EMAIL_OFF_COPY, LIST_COPY, SECURITY_COPY, entryOfKind } from "./copy";

export type SecurityEmailViewProps = {
  kind: "temp_code" | "email_changed";
  /** `false` = the app sends no email: the same short notice as the form page. */
  emailEnabled: boolean;
};

/**
 * A security notice (design 1.8): preview only, no tabs and no form. Back link, title, the reason it cannot be
 * rewritten, then the sample email. Nothing here edits anything, so there is no "Modifica" link.
 */
export function SecurityEmailView({ kind, emailEnabled }: SecurityEmailViewProps) {
  const { name } = entryOfKind(kind);
  const copy = SECURITY_COPY[kind];
  return (
    <div className="flex max-w-xl min-w-0 flex-col gap-6">
      <Link
        href="/altro/testi-email"
        className="text-primary focus-visible:ring-ring inline-flex min-h-11 items-center gap-1 self-start underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {LIST_COPY.backToList}
      </Link>
      <h1 className="font-heading text-[28px] leading-9">{name}</h1>
      {emailEnabled ? null : (
        <Alert role="status" data-testid="email-off-notice">
          <MailX aria-hidden className="size-5" />
          <AlertDescription>{EMAIL_OFF_COPY.short}</AlertDescription>
        </Alert>
      )}
      <Alert role="status" data-testid="security-reason">
        <Info aria-hidden className="size-5" />
        <AlertDescription className="flex flex-col gap-2">
          <p>{copy.reason}</p>
          {copy.example ? <p>{copy.example}</p> : null}
        </AlertDescription>
      </Alert>
      <EmailPreview kind={kind} />
    </div>
  );
}
