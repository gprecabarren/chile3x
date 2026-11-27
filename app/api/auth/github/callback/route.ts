import { and, eq, or } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { adminGithubAccess, adminGithubIdentities, users } from "@/db/schema";
import {
  assertSameOrigin,
  createAdminSession,
  getGitHubOAuthConfig,
  setAdminSessionCookie,
  safeAdminReturnTo,
  getCurrentAdmin,
} from "@/lib/auth";
import { recordAdminAudit } from "@/lib/admin-audit";
import { hasPublicAccountEmail } from "@/lib/admin-email";
import { recordOperationalEvent } from "@/lib/operations";
import { readBoundedJson } from "@/lib/bounded-json";
import { ADMIN_OAUTH_STATE_COOKIE as OAUTH_STATE_COOKIE, ADMIN_OAUTH_RETURN_TO_COOKIE as OAUTH_RETURN_TO_COOKIE, ADMIN_OAUTH_COOKIE_PATH } from "@/lib/session-policy";

type GitHubUser = {
  id: number;
  email: string | null;
  login: string;
  name?: string | null;
};

type GitHubEmail = {
  email: string;
  primary: boolean;
  verified: boolean;
};

const callbackHeaders = {
  "cache-control": "private, no-store",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
};

function completionResponse(redirectTo: string) {
  return NextResponse.json({ redirectTo }, { headers: callbackHeaders });
}

function clearAttempt(response: NextResponse) {
  response.cookies.delete({ name: OAUTH_STATE_COOKIE, path: ADMIN_OAUTH_COOKIE_PATH });
  response.cookies.delete({ name: OAUTH_RETURN_TO_COOKIE, path: ADMIN_OAUTH_COOKIE_PATH });
}

type LoginDiagnostic = { cause: string; githubLogin?: string; providerStatus?: number; providerReason?: string };

async function accessDenied(request: Request, reason = "authorization", diagnostic?: LoginDiagnostic, clear = true) {
  if ((reason === "oauth_invalid" || reason === "oauth_provider" || reason === "oauth_session") && await getCurrentAdmin()) {
    const response = completionResponse("/admin");
    if (clear) clearAttempt(response);
    return response;
  }
  const url = new URL("/admin/acceso-denegado", request.url);
  if (reason) url.searchParams.set("reason", reason);
  await recordOperationalEvent({ category: "authentication", eventName: "admin.github_login", outcome: "failure", detail: "El inicio administrativo no se completó.", metadata: { reason, ...diagnostic } });
  const response = completionResponse(url.pathname + url.search);
  if (clear) clearAttempt(response);
  return response;
}

// Only a loaded, same-origin document completes the OAuth exchange. Redirect
// previews and concurrent navigations can both request this page.
export async function GET(request: NextRequest) {
  if (!request.nextUrl.searchParams.has("code") || !request.nextUrl.searchParams.has("state")) {
    return new Response(null, {
      status: 303, headers: { ...callbackHeaders, location: "/admin/acceso-denegado?reason=oauth_invalid" },
    });
  }
  return new Response(`<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Confirmando acceso · Chile3X</title>
<style>body{margin:0;background:#0a0f1a;color:#f4f7fc;font:16px/1.6 system-ui}main{max-width:34rem;margin:10vh auto;padding:24px}a{color:#ffa9b3}h1{line-height:1.15}</style>
<main><p>CHILE3X · ADMINISTRACIÓN</p><h1>Confirmando acceso administrativo</h1>
<p id="github-login-progress" role="status">Estamos completando el inicio de sesión con GitHub.</p>
<a href="/api/auth/github/start">Iniciar sesión nuevamente</a></main>
<script src="/assets/github-login-completion-v1.js" defer referrerpolicy="no-referrer"></script></html>`, {
    headers: { ...callbackHeaders, "content-type": "text/html; charset=utf-8" },
  });
}

const tokenErrors = new Set(["bad_verification_code", "incorrect_client_credentials", "redirect_uri_mismatch", "unverified_user_email"]);

export async function POST(request: NextRequest) {
  try { assertSameOrigin(request); } catch {
    return NextResponse.json({ error: "No se pudo confirmar el origen de este acceso." }, { status: 403, headers: callbackHeaders });
  }
  let body: unknown;
  try {
    body = await readBoundedJson(request, 2048);
  } catch {
    return NextResponse.json({ error: "No se pudo confirmar este intento de acceso." }, { status: 400, headers: callbackHeaders });
  }
  const { code, state } = (body && typeof body === "object" ? body : {}) as { code?: unknown; state?: unknown };
  const storedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  if (typeof code !== "string" || !code || code.length > 512 || typeof state !== "string" || !storedState || state !== storedState) {
    return accessDenied(request, "oauth_invalid", { cause: "missing_or_changed_attempt" }, false);
  }
  const config = await getGitHubOAuthConfig();
  if (!config) return accessDenied(request, "oauth_session", { cause: "configuration" });

  let phase = "exchange";
  try {
  const callbackUrl = new URL("/api/auth/github/callback", request.url).toString();
  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: callbackUrl,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!tokenResponse.ok) {
    return accessDenied(request, "oauth_provider", { cause: phase, providerStatus: tokenResponse.status });
  }

  const token = await tokenResponse.json() as { access_token?: string; error?: string };

  if (!token.access_token) {
    return accessDenied(request, token.error === "bad_verification_code" ? "oauth_invalid" : "oauth_provider", {
      cause: phase, providerReason: token.error && tokenErrors.has(token.error) ? token.error : "missing_access",
    });
  }

  phase = "identity";
  const githubUserResponse = await fetch("https://api.github.com/user", {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token.access_token}`,
      "user-agent": "Chile3X-Administration",
      "x-github-api-version": "2026-03-10",
    },
    signal: AbortSignal.timeout(10_000),
  });

  if (!githubUserResponse.ok) {
    return accessDenied(request, "oauth_provider", { cause: phase, providerStatus: githubUserResponse.status });
  }

  const githubUser = await githubUserResponse.json() as GitHubUser;
  phase = "verified_addresses";
  const githubEmailsResponse = await fetch("https://api.github.com/user/emails", {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token.access_token}`,
      "user-agent": "Chile3X-Administration",
      "x-github-api-version": "2026-03-10",
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!githubEmailsResponse.ok) return accessDenied(request, "oauth_provider", { cause: phase, providerStatus: githubEmailsResponse.status });
  const githubEmails = await githubEmailsResponse.json() as GitHubEmail[];
  const verifiedEmails = githubEmails
    .filter((item) => item.verified)
    .map((item) => item.email.trim().toLowerCase());
  // Only GitHub's authenticated /user/emails endpoint can reserve an email
  // for administration. A public profile email is not sufficient proof.
  const email = (githubEmails.find((item) => item.primary && item.verified)?.email
    ?? githubEmails.find((item) => item.verified)?.email)?.trim().toLowerCase();
  const githubLogin = githubUser.login.trim().toLowerCase();
  const githubUserId = String(githubUser.id);
  phase = "local_identity";
  const db = await getDb();
  let admin: { id: string; email: string; username: string | null; displayName: string | null; role: "admin" } | undefined;

  // Authentication comes from GitHub, but authorization always comes from an
  // active Chile3X grant. Existing OAuth identities cannot bypass a revocation.
  const [grant] = await db.select({
    id: adminGithubAccess.id,
    userId: adminGithubAccess.userId,
    githubUserId: adminGithubAccess.githubUserId,
    accessLevel: adminGithubAccess.accessLevel,
    protectedEmail: adminGithubAccess.protectedEmail,
    isProtectedOwner: adminGithubAccess.isProtectedOwner,
  }).from(adminGithubAccess).where(and(
    eq(adminGithubAccess.isActive, true),
    or(eq(adminGithubAccess.githubUserId, githubUserId), eq(adminGithubAccess.githubLogin, githubLogin)),
  )).limit(1);

  const administrativeEmail = grant?.protectedEmail && verifiedEmails.includes(grant.protectedEmail)
    ? grant.protectedEmail
    : email;

  if (
    !grant
    || (grant.githubUserId && grant.githubUserId !== githubUserId)
    || !administrativeEmail
    || (grant.protectedEmail && !verifiedEmails.includes(grant.protectedEmail))
  ) {
    return accessDenied(request, "authorization", { githubLogin, cause: !grant ? "no_active_grant" : grant.githubUserId && grant.githubUserId !== githubUserId ? "github_identity_mismatch" : "verified_email_mismatch" });
  }

  const publicAccountConflict = await hasPublicAccountEmail(administrativeEmail);
  if (publicAccountConflict) return accessDenied(request, "email_conflict", { githubLogin, cause: "public_account_email_conflict" });

  if (grant.userId) {
    const [grantedAdmin] = await db.select({ id: users.id, email: users.email, username: users.username, displayName: users.displayName, role: users.role })
      .from(users)
      .where(and(eq(users.id, grant.userId), eq(users.role, "admin"), eq(users.isActive, true)))
      .limit(1);
    if (grantedAdmin?.role === "admin") admin = { ...grantedAdmin, role: "admin" };
  }

  if (!admin) {
    const [identityAdmin] = await db
      .select({ id: users.id, email: users.email, username: users.username, displayName: users.displayName, role: users.role })
      .from(adminGithubIdentities)
      .innerJoin(users, eq(adminGithubIdentities.userId, users.id))
      .where(and(
        or(eq(adminGithubIdentities.githubUserId, githubUserId), eq(adminGithubIdentities.githubLogin, githubLogin)),
        eq(users.role, "admin"),
        eq(users.isActive, true),
      ))
      .limit(1);
    if (identityAdmin?.role === "admin") admin = { ...identityAdmin, role: "admin" };
  }

  if (!admin && !grant.userId) {
    const adminId = `usr_admin_${crypto.randomUUID()}`;
    const adminEmail = `github+${githubUserId}@users.noreply.chile3x.cl`;
    const displayName = githubUser.name?.trim().slice(0, 80) || githubUser.login;
    await db.insert(users).values({
      id: adminId,
      email: adminEmail,
      displayName,
      role: "admin",
      emailVerifiedAt: new Date().toISOString(),
    }).onConflictDoNothing({ target: users.email });
    const [createdAdmin] = await db.select({ id: users.id, email: users.email, username: users.username, displayName: users.displayName, role: users.role })
      .from(users)
      .where(and(eq(users.email, adminEmail), eq(users.role, "admin"), eq(users.isActive, true)))
      .limit(1);
    if (createdAdmin?.role === "admin") admin = { ...createdAdmin, role: "admin" };
  }

  if (!admin) return accessDenied(request, "authorization", { githubLogin, cause: "inactive_admin_account" });

  const now = new Date().toISOString();
  const [existingIdentity] = await db.select({ id: adminGithubIdentities.id })
    .from(adminGithubIdentities)
    .where(or(
      eq(adminGithubIdentities.githubUserId, githubUserId),
      eq(adminGithubIdentities.githubLogin, githubLogin),
      eq(adminGithubIdentities.userId, admin.id),
    ))
    .limit(1);
  try {
  if (existingIdentity) {
    await db.update(adminGithubIdentities).set({
      userId: admin.id,
      githubUserId,
      githubLogin,
      githubEmail: administrativeEmail,
      lastLoginAt: now,
    }).where(eq(adminGithubIdentities.id, existingIdentity.id));
  } else {
    await db.insert(adminGithubIdentities).values({
      id: `admin_identity_${crypto.randomUUID()}`,
      userId: admin.id,
      githubUserId,
      githubLogin,
      githubEmail: administrativeEmail,
      lastLoginAt: now,
    });
  }
  await db.update(adminGithubAccess).set({
    userId: admin.id,
    githubUserId,
    githubLogin,
    protectedEmail: administrativeEmail,
    revokedAt: null,
    revokedBy: null,
    updatedAt: now,
  }).where(eq(adminGithubAccess.id, grant.id));
  } catch {
    return accessDenied(request,"email_conflict");
  }
  phase = "local_session";
  const sessionToken = await createAdminSession(admin.id, request);
  await recordAdminAudit({
    ...admin,
    accessLevel: grant.accessLevel,
    githubLogin,
    isProtectedOwner: grant.isProtectedOwner,
  }, {
    category: "access",
    action: "admin.login",
    entityType: "admin",
    entityId: admin.id,
    entityLabel: `@${githubUser.login}`,
    summary: `${githubUser.login} inició sesión mediante GitHub.`,
    metadata: { provider: "github" },
  });

  const returnTo = safeAdminReturnTo(request.cookies.get(OAUTH_RETURN_TO_COOKIE)?.value ?? null);
  const response = completionResponse(returnTo);
  clearAttempt(response);
  setAdminSessionCookie(response, sessionToken);
  return response;
  } catch {
    return accessDenied(request, phase.startsWith("local_") ? "oauth_session" : "oauth_provider", { cause: phase });
  }
}
