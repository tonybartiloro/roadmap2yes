import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { pageContext } from "@/features/onboarding/server";
import { loadProfiles } from "@/features/settings/data";
import { ProfilesView } from "@/features/settings/ProfilesView";

export const metadata: Metadata = { title: "Profili" };

/**
 * Opzioni > Profili (AC46, AC58): the data of both partners. Names and labels: either partner edits
 * both. Emails: your own is your login (change it in "Il tuo accesso"); the partner's only until
 * they have entered.
 */
export default async function ProfilesPage() {
  const { db, userId } = await pageContext();
  const view = await loadProfiles(db, userId);
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <PageHeader
        title="Profili"
        back={{ href: "/altro", label: "Opzioni" }}
        className="mb-0 md:mb-0"
      />
      <ProfilesView view={view} scope={`${userId}:${view.me.id}`} />
    </div>
  );
}
