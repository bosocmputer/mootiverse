import type { Context, Next } from "hono";
import { env } from "../env.js";

export interface LiffTokenClaims {
  lineUserId: string;
  name?: string;
}

export async function verifyLiffIdToken(
  idToken: string
): Promise<LiffTokenClaims> {
  const channelId = env.LINE_LOGIN_CHANNEL_ID.trim();
  if (!channelId) {
    throw new Error("LINE_LOGIN_CHANNEL_ID_NOT_CONFIGURED");
  }

  const body = new URLSearchParams({
    id_token: idToken,
    client_id: channelId
  });

  const res = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: body.toString(),
    signal: AbortSignal.timeout(8_000)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LINE_VERIFY_FAILED:${res.status}:${errText.slice(0, 120)}`);
  }

  const data = (await res.json()) as {
    sub?: string;
    name?: string;
  };

  if (!data.sub || data.sub.trim().length === 0) {
    throw new Error("LINE_VERIFY_MISSING_SUB");
  }

  return {
    lineUserId: data.sub.trim(),
    name: data.name?.trim()
  };
}

export async function requireLiffAuth(c: Context, next: Next): Promise<Response | void> {
  if (!env.LINE_LOGIN_CHANNEL_ID.trim()) {
    return c.json(
      { error: "LINE_LOGIN_CHANNEL_ID is not configured on the server." },
      503
    );
  }

  const authHeader = c.req.header("authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim() ?? "";

  if (!idToken) {
    return c.json({ error: "Missing Authorization Bearer LIFF ID token." }, 401);
  }

  try {
    const claims = await verifyLiffIdToken(idToken);
    c.set("lineUserId", claims.lineUserId);
    c.set("lineUserName", claims.name ?? "");
    await next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === "LINE_LOGIN_CHANNEL_ID_NOT_CONFIGURED") {
      return c.json(
        { error: "LINE_LOGIN_CHANNEL_ID is not configured on the server." },
        503
      );
    }
    return c.json({ error: "Invalid or expired LIFF ID token." }, 401);
  }
}
