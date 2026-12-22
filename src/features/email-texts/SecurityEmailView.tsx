import { Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EmailPreview } from "./EmailPreview";
import { SECURITY_COPY } from "./copy";

/**
 * The body of a security notice's page (design 1.8): the reason it cannot be rewritten, then the sample email.
 * No tabs and no form. The page owns the back link, the title and the "emails off" notice.
 */
export function SecurityEmailView({
  kind,
  emailEnabled = false,
}: {
  kind: "temp_code" | "email_changed";
  emailEnabled?: boolean;
}) {
  const copy = SECURITY_COPY[kind];
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Alert role="status" data-testid="security-reason">
        <Info aria-hidden className="size-5" />
        <AlertDescription className="flex flex-col gap-2">
          <p>{copy.reason}</p>
          {copy.example ? <p>{copy.example}</p> : null}
        </AlertDescription>
      </Alert>
      <EmailPreview kind={kind} emailEnabled={emailEnabled} />
    </div>
  );
}
