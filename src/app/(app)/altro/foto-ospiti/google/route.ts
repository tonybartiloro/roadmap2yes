import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { saveCheckCode, savePending, type Actor } from "@/features/photos/settings/check";
import { checkPath, guidePath } from "@/features/photos/settings/codes";
import { OAUTH_COOKIE, RETURN_PATH } from "@/features/photos/settings/paths";
import { getWriter } from "@/features/photos/settings/session";
// By the full path: a source test reads "./service-store" as the email one.
import {
  openOauthCookie,
  readPhotoService,
  openStorageSecret,
} from "@/features/photos/service-store";
import { readSiteUrl } from "@/lib/app-config";
import { getNow } from "@/lib/clock";
import { errorCode, exchangeCode, storageCode } from "@/lib/storage";
import { logCode } from "../log";

export const maxDuration = 60;

/**
 * Google's way back (step 1 of the check): state and PKCE from the sealed cookie, the code exchanged for the
 * consent, which waits in the pending box. Then the check page, as a full document. The address carries only
 * our codes from here on.
 */
export async function GET(request: NextRequest) {
  const site = new URL(readSiteUrl()).origin;
  const go = (path: string) => {
    const response = NextResponse.redirect(new URL(path, site), 303);
    response.cookies.set(OAUTH_COOKIE, "", { path: RETURN_PATH, maxAge: 0 });
    return response;
  };
  const writer = await getWriter();
  if (!writer) return go("/altro/foto-ospiti");
  const actor: Actor = {
    userId: writer.userId,
    weddingId: writer.weddingId,
    origin: site,
    now: await getNow(),
  };
  const fail = async (code: string) => {
    logCode(code);
    await saveCheckCode(actor, "drive", code);
    return go(`${checkPath("drive")}&e=${code}`);
  };

  try {
    const query = request.nextUrl.searchParams;
    const sealed = (await cookies()).get(OAUTH_COOKIE)?.value;
    const kept = sealed ? openOauthCookie(sealed, writer.weddingId, actor.now) : null;
    // A return that we did not start (or started too long ago) changes nothing.
    if (!kept || query.get("state") !== kept.state) {
      return await fail(storageCode("drive", 1, "SESSIONE"));
    }
    if (query.get("error")) {
      return await fail(
        storageCode("drive", 1, query.get("error") === "access_denied" ? "NEGATO" : "RISPOSTA"),
      );
    }
    const row = await readPhotoService(
      { actorId: writer.userId, kind: "drive" },
      { withSecret: true },
    );
    if (!row?.pending_box) return go(guidePath("drive"));
    const { clientId, clientSecret } = openStorageSecret<{
      clientId: string;
      clientSecret: string;
    }>(row.pending_box, writer.weddingId, "drive");
    const secret = await exchangeCode({
      clientId,
      clientSecret,
      redirectUri: `${site}${RETURN_PATH}`,
      code: query.get("code") ?? "",
      verifier: kept.verifier,
    });
    await savePending(actor, "drive", secret);
    return go(checkPath("drive"));
  } catch (error) {
    return await fail(errorCode("drive", 1, error));
  }
}
