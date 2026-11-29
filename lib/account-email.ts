import { and, eq, exists, gt, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { accountTokens, accountXIdentities, authSessions, users } from "@/db/schema";
import { createOpaqueToken, sha256 } from "@/lib/auth";
import { recordOperationalEvent } from "@/lib/operations";
import { getSiteSettings, siteBaseUrl } from "@/lib/site-settings";
import { isReservedTestEmail } from "@/lib/test-email";
import { emailVerificationState } from "@/lib/email-verification-policy";
import { isReservedPublicAccountIdentity } from "@/lib/admin-email";
import { beginEmailHistory, finishEmailHistory } from "@/lib/email-history";
import { emailErrorCode, type EmailAttempt } from "@/lib/email-history-policy";
import { readMailCredentials } from "@/lib/mail-credentials";
import { parseSessionToken } from "@/lib/session-policy";

export type AccountTokenPurpose = "verify_email" | "reset_password";

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character] ?? character);
}

export async function createAccountToken(userId: string, purpose: AccountTokenPurpose) {
  const db = await getDb();
  const [account] = await db.select({ role: users.role, email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  if (!account || account.role === "admin" || await isReservedPublicAccountIdentity(userId)) throw new Error("Esta identidad no admite recuperación de una cuenta pública.");
  const tokenId = crypto.randomUUID();
  const secret = createOpaqueToken();
  const hours = purpose === "verify_email" ? 24 : 1;
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  // A reminder must not invalidate a still-valid verification link in transit.
  await db.batch([
    db.delete(accountTokens).where(and(eq(accountTokens.userId, userId), eq(accountTokens.purpose, purpose), purpose === "verify_email" ? sql`datetime(${accountTokens.expiresAt}) <= datetime('now')` : isNull(accountTokens.usedAt))),
    db.insert(accountTokens).values({ id: tokenId, userId, purpose, tokenHash: await sha256(secret), expiresAt }),
  ]);
  return `${tokenId}.${secret}`;
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function accountLink(pathname: string, token: string, siteUrl: string) {
  const url = new URL(pathname, siteUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

type AccountEmailMessage = {
  email: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  senderName?: string;
};

export type PortalEmailNotification = {
  email: string;
  displayName?: string | null;
  subject: string;
  heading: string;
  message: string;
  action?: {
    label: string;
    href: string;
  };
  note?: string;
  kind?: "account_verification" | "password_reset" | "profile_approved" | "account_disabled" | "city_alert" | "portal_notification" | "moderation_alert";
};

async function sendWithAppsScript(message: AccountEmailMessage, relayUrl?: string, relaySecret?: string) {
  if (!relayUrl || !relaySecret) return { attempted: false, accepted: false, code: "NOT_CONFIGURED" };

  try {
    const response = await fetch(relayUrl, {
      method: "POST",
      // Apps Script accepts plain text reliably and still lets its handler read
      // the JSON payload. The shared secret blocks anonymous relay abuse.
      headers: { "content-type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        secret: relaySecret,
        to: message.email,
        subject: message.subject,
        text: message.text,
        html: message.html,
        replyTo: message.replyTo,
        senderName: message.senderName,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return { attempted: true, accepted: false, code: `HTTP_${response.status}` };
    }

    const result = await response.json().catch(() => null) as { ok?: unknown } | null;
    return { attempted: true, accepted: result?.ok === true, code: result?.ok === true ? "ACCEPTED" : "RELAY_REJECTED" };
  } catch (error) {
    return { attempted: true, accepted: false, code: emailErrorCode(error) };
  }
}

export async function sendPortalEmail({ email, displayName, subject, heading, message, action, note, kind = "portal_notification" }: PortalEmailNotification) {
  const startedAt = performance.now();
  const historyId = await beginEmailHistory({ email, subject, kind, startedAt: new Date().toISOString() });
  const attempts: EmailAttempt[] = [];
  const finish = async (accepted: boolean, provider: EmailAttempt["provider"] | null, detail: string, skipped = false) => {
    await finishEmailHistory(historyId, { status: skipped ? "skipped" : accepted ? "accepted" : "failed", provider, detail, durationMs: performance.now() - startedAt, attempts });
    await recordOperationalEvent({
      category: "email",
      eventName: "portal.email",
      outcome: accepted ? "success" : "failure",
      durationMs: performance.now() - startedAt,
      detail,
      metadata: { provider, kind },
    });
    return accepted;
  };
  if (!isEmail(email)) return finish(false, null, "El destinatario no tenía un formato válido.");
  if (isReservedTestEmail(email)) return finish(false, null, "Dirección reservada de pruebas: no se contactó a ningún servicio de correo.", true);

  try {
  const { env } = await import("cloudflare:workers");
  const settings = await getSiteSettings();
  if (settings.mail_delivery_mode === "disabled") return finish(false, null, "Los envíos están pausados por configuración administrativa.", true);
  const replyTo = (settings.mail_reply_to || settings.contact_email).trim().toLowerCase();
  const name = displayName?.trim().replace(/[\r\n]+/g, " ") || "";
  const safeName = escapeHtml(name);
  const safeHeading = escapeHtml(heading);
  const safeMessage = escapeHtml(message);
  const safeNote = note ? escapeHtml(note) : "";
  const safeActionLabel = action ? escapeHtml(action.label) : "";
  const safeActionHref = action ? escapeHtml(action.href) : "";
  const greeting = name ? `Hola ${name},\n\n` : "";
  const text = `${greeting}${message}${action ? `\n\n${action.label}: ${action.href}` : ""}${note ? `\n\n${note}` : ""}`;
  const html = `<main style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:32px;color:#171922"><p style="color:#d4151d;font-size:12px;font-weight:700;letter-spacing:.08em">CHILE3X</p><h1 style="font-family:Georgia,serif;font-weight:400">${safeHeading}</h1>${safeName ? `<p>Hola ${safeName},</p>` : ""}<p>${safeMessage}</p>${action ? `<p style="margin:28px 0"><a href="${safeActionHref}" style="display:inline-block;padding:13px 18px;background:#d4151d;color:#fff;text-decoration:none;font-weight:700">${safeActionLabel}</a></p>` : ""}${safeNote ? `<p style="font-size:13px;color:#5d6272">${safeNote}</p>` : ""}</main>`;
  const emailMessage: AccountEmailMessage = { email, subject, text, html, replyTo: isEmail(replyTo) ? replyTo : undefined, senderName: settings.mail_sender_name };

  // Preserve the configured primary relay. Its acknowledgement is acceptance,
  // not evidence that the recipient read the message or saw it in their inbox.
  const credentials = settings.mail_delivery_mode !== "cloudflare" ? await readMailCredentials() : null;
  const relay = credentials ? await sendWithAppsScript(emailMessage, settings.mail_google_relay_url || credentials.fallbackUrl, credentials.secret) : { attempted: false, accepted: false, code: "DISABLED" };
  if (relay.attempted) attempts.push({ provider: "google_relay", accepted: relay.accepted, code: relay.code });
  if (relay.accepted) {
    return finish(true, "google_relay", "El relay principal aceptó el envío; recepción y lectura no confirmadas.");
  }

  if (settings.mail_delivery_mode === "google" || !env.EMAIL) return finish(false, null, "El servicio seleccionado no pudo completar el envío; no se utilizó una alternativa deshabilitada.");
  try {
    const cloudflareMessage = {
      to: email,
      from: { email: settings.mail_sender_address, name: settings.mail_sender_name },
      replyTo: isEmail(replyTo) ? replyTo : undefined,
      subject,
      html,
      text,
    };
    const result = await env.EMAIL.send(cloudflareMessage);
    attempts.push({ provider: "cloudflare_email", accepted: true, code: "ACCEPTED", messageId: result?.messageId });
    return finish(true, "cloudflare_email", "El servicio alternativo aceptó el envío; recepción y lectura no confirmadas.");
  } catch (error) {
    attempts.push({ provider: "cloudflare_email", accepted: false, code: emailErrorCode(error) });
    return finish(false, "cloudflare_email", "Las alternativas de entrega no pudieron completar el envío.");
  }
  } catch {
    return finish(false, null, "No fue posible preparar el envío por un fallo interno de configuración o del servicio.");
  }
}

export async function sendAccountEmail({ email, displayName, purpose, token, blocked = false, exempt = false }: { email: string; displayName: string | null; purpose: AccountTokenPurpose; token: string; blocked?: boolean; exempt?: boolean }) {
  const settings = await getSiteSettings();
  const isVerification = purpose === "verify_email";
  const link = accountLink(isVerification ? "/api/auth/verificar-correo" : "/restablecer-clave", token, siteBaseUrl(settings.site_url));
  return sendPortalEmail({
    email,
    displayName,
    subject: isVerification ? blocked ? "Verifica tu correo para recuperar el acceso a Chile3X" : "Verifica tu correo en Chile3X" : "Restablece tu contraseña de Chile3X",
    heading: isVerification ? "Verifica tu correo" : "Restablece tu contraseña",
    message: isVerification ? blocked ? "El plazo de 7 días terminó y el acceso a tu cuenta está bloqueado hasta verificar el correo. Tus datos y fotos siguen guardados. Abre el botón Verificar correo y luego vuelve a Mi cuenta. Si el enlace venció, entra al sitio, inicia sesión y elige Reenviar enlace." : exempt ? "Tu cuenta tiene una excepción de acceso autorizada por administración. Verifica este correo para confirmar que te pertenece y proteger tus publicaciones." : "Ya puedes entrar a tu cuenta. Verifica este correo dentro de 7 días desde el registro para mantener el acceso y proteger tus publicaciones." : "Recibimos una solicitud para restablecer tu contraseña.",
    action: { label: isVerification ? "Verificar correo" : "Restablecer contraseña", href: link },
    note: isVerification ? blocked ? "El enlace vence en 24 horas. Tras 31 días de bloqueo continuo, los anuncios pasan a la papelera recuperable de administración; no se eliminan definitivamente." : "El enlace vence en 24 horas. Puedes reenviarlo desde Mi cuenta sin reiniciar el plazo de 7 días." : "El enlace vence en 1 hora. Si no solicitaste este cambio, puedes ignorar este correo.",
    kind: isVerification ? "account_verification" : "password_reset",
  });
}

export async function requestVerificationEmail(user: { id: string; email: string; displayName: string | null }) {
  const db = await getDb();
  const now = new Date().toISOString();
  // Atomic persistent throttle across requests/isolates, including failed sends.
  const claimed = await db.update(users).set({ emailVerificationLastSentAt: now }).where(and(
    eq(users.id, user.id), isNull(users.emailVerifiedAt),
    sql`(${users.emailVerificationLastSentAt} is null or datetime(${users.emailVerificationLastSentAt}) <= datetime(${now}, '-5 minutes'))`,
  )).returning({ id: users.id, role: users.role, createdAt: users.createdAt, emailVerifiedAt: users.emailVerifiedAt, emailVerificationDeadline: users.emailVerificationDeadline, emailVerificationExemptAt: users.emailVerificationExemptAt });
  if (!claimed.length) return false;
  const token = await createAccountToken(user.id, "verify_email");
  const state = emailVerificationState(claimed[0]);
  return sendAccountEmail({ email: user.email, displayName: user.displayName, purpose: "verify_email", token, blocked: state === "blocked", exempt: state === "exempt" });
}

export async function verifyEmailToken(token: string) {
  const [id, secret] = token.split(".");
  if (!id || !secret) return false;
  const db = await getDb();
  const [record] = await db.select({ id: accountTokens.id, userId: accountTokens.userId }).from(accountTokens).where(and(
    eq(accountTokens.id, id),
    eq(accountTokens.purpose, "verify_email"),
    eq(accountTokens.tokenHash, await sha256(secret)),
    isNull(accountTokens.usedAt),
    gt(accountTokens.expiresAt, new Date().toISOString()),
  )).limit(1);
  if (!record) return false;
  const now = new Date().toISOString();
  const consumed = await db.update(accountTokens).set({ usedAt: now }).where(and(eq(accountTokens.id, record.id), isNull(accountTokens.usedAt), gt(accountTokens.expiresAt, now))).returning({ id: accountTokens.id });
  if (!consumed.length) return false;
  await db.update(users).set({ emailVerifiedAt: now, emailVerificationBlockedAt: null }).where(eq(users.id, record.userId));
  return true;
}

export async function resetPasswordWithToken(token: string, passwordHash: string) {
  const parsed = parseSessionToken(token);
  if (!parsed) return false;
  const db = await getDb();
  const tokenHash = await sha256(parsed.secret);
  const validResetToken = (now: string) => and(
    eq(accountTokens.id, parsed.id),
    eq(accountTokens.purpose, "reset_password"),
    eq(accountTokens.tokenHash, tokenHash),
    isNull(accountTokens.usedAt),
    gt(accountTokens.expiresAt, now),
  );
  const [account] = await db.select({ id: users.id, email: users.email }).from(accountTokens)
    .innerJoin(users, eq(users.id, accountTokens.userId))
    .where(and(validResetToken(new Date().toISOString()), ne(users.role, "admin"))).limit(1);
  if (!account || await isReservedPublicAccountIdentity(account.id)) return false;

  const now = new Date().toISOString();
  const sameAccount = and(eq(users.id, account.id), eq(users.email, account.email), ne(users.role, "admin"));
  const liveToken = and(
    validResetToken(now), eq(accountTokens.userId, account.id),
    exists(db.select({ id: users.id }).from(users).where(sameAccount)),
  );
  const canReset = exists(db.select({ id: accountTokens.id }).from(accountTokens).where(liveToken));
  const provisional = exists(db.select({ id: users.id }).from(users).where(and(sameAccount, isNull(users.emailVerifiedAt))));
  // Only the transaction that still sees a live token can change credentials.
  // A provisional X identity could have been registered with someone else's email.
  const [, , , , consumed] = await db.batch([
    db.delete(accountXIdentities).where(and(eq(accountXIdentities.userId, account.id), canReset, provisional)),
    db.delete(accountTokens).where(and(eq(accountTokens.userId, account.id), eq(accountTokens.purpose, "reactivate_account"), canReset)),
    db.update(users).set({ passwordHash, emailVerifiedAt: now }).where(and(sameAccount, canReset)),
    db.delete(authSessions).where(and(eq(authSessions.userId, account.id), canReset)),
    db.update(accountTokens).set({ usedAt: now }).where(liveToken).returning({ id: accountTokens.id }),
  ]);
  return consumed.length > 0;
}
