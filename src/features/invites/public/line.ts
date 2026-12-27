import type { InviteContent } from "@/domain/invites";

/** The one line under the themed loading: "vi" when the invitation is for more than one person. */
export const loadingLine = (content: InviteContent) =>
  content.names.length > 1 ? "Il vostro invito sta arrivando" : "Il tuo invito sta arrivando";
