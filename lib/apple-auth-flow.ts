import { and, eq, gt, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { appleAuthAttempts } from "@/db/schema";
import { captureBrowserSessionProofs, createOpaqueToken, sha256 } from "@/lib/auth";

export const APPLE_AUTH_DURATION_SECONDS = 10 * 60;
const opaqueTokenPattern = /^[A-Za-z0-9_-]{43}$/;

export async function createAppleAuthAttempt(intent: "login" | "register", returnTo: string, request: Request) {
  const db = await getDb();
  const state = createOpaqueToken();
  const nonce = createOpaqueToken();
  const browserSecret = createOpaqueToken();
  const now = Date.now();
  await db.delete(appleAuthAttempts).where(lt(appleAuthAttempts.expiresAt, new Date(now).toISOString()));
  await db.insert(appleAuthAttempts).values({
    id: `apple_auth_${crypto.randomUUID()}`,
    stateHash: await sha256(`${state}.${browserSecret}`),
    nonce,
    intent,
    returnTo,
    previousSessions: await captureBrowserSessionProofs(request),
    expiresAt: new Date(now + APPLE_AUTH_DURATION_SECONDS * 1000).toISOString(),
  });
  return { state, nonce, browserSecret };
}

export async function consumeAppleAuthAttempt(state: string, browserSecret: string) {
  if (!opaqueTokenPattern.test(state) || !opaqueTokenPattern.test(browserSecret)) return null;
  const rows = await (await getDb()).delete(appleAuthAttempts).where(and(
    eq(appleAuthAttempts.stateHash, await sha256(`${state}.${browserSecret}`)),
    gt(appleAuthAttempts.expiresAt, new Date().toISOString()),
  )).returning({
    id: appleAuthAttempts.id,
    nonce: appleAuthAttempts.nonce,
    intent: appleAuthAttempts.intent,
    returnTo: appleAuthAttempts.returnTo,
    previousSessions: appleAuthAttempts.previousSessions,
  });
  return rows[0] ?? null;
}

