import { getCurrentAdmin } from "@/lib/auth";
import { mobilePushLandingPath, mobilePushLinkPath, mobilePushRedirect, readMobilePushLink } from "@/lib/mobile-push-destination";
import { adminMobilePushDestination } from "@/lib/mobile-push-navigation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const link = readMobilePushLink(new URL(request.url).searchParams, "admin");
  const admin = await getCurrentAdmin();
  const path = admin ? mobilePushLandingPath(await adminMobilePushDestination(admin, link))
    : `/api/auth/github/start?return_to=${encodeURIComponent(mobilePushLinkPath(link, "admin"))}`;
  return mobilePushRedirect(request, path);
}
