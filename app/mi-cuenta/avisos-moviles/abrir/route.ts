import { getCurrentUser } from "@/lib/auth";
import { mobilePushLandingPath, mobilePushLinkPath, mobilePushRedirect, readMobilePushLink } from "@/lib/mobile-push-destination";
import { accountMobilePushDestination } from "@/lib/mobile-push-navigation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const link = readMobilePushLink(new URL(request.url).searchParams, "account");
  const user = await getCurrentUser();
  const path = user ? mobilePushLandingPath(await accountMobilePushDestination(user, link))
    : `/ingresar?return_to=${encodeURIComponent(mobilePushLinkPath(link, "account"))}`;
  return mobilePushRedirect(request, path);
}
