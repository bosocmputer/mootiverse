import liff from "@line/liff";
import { useCallback, useEffect, useState } from "react";

export type LiffOs = "ios" | "android" | "web" | "unknown";

export interface LiffEnvState {
  liffIdConfigured: boolean;
  ready: boolean;
  isInClient: boolean;
  isLoggedIn: boolean;
  idToken: string | null;
  os: LiffOs;
  isSecureContext: boolean;
  initError: string | null;
  initialTopic: string | null;
  login: () => void;
  refreshAuth: () => void;
  openExternalBrowser: () => void;
  closeWindow: () => void;
}

function isJwtExpired(token: string | null, skewSeconds = 60): boolean {
  if (!token) return true;
  try {
    const parts = token.split(".");
    if (parts.length < 2) return false;
    const base64 = (parts[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof payload.exp !== "number") return false;
    return payload.exp * 1000 <= Date.now() + skewSeconds * 1000;
  } catch {
    return false;
  }
}

function detectFallbackOs(): LiffOs {
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  if (/android/.test(ua)) return "android";
  return "web";
}

export function getEffectiveLiffSearchParams(
  rawSearch: string = typeof window !== "undefined" ? window.location.search : ""
): URLSearchParams {
  const direct = new URLSearchParams(rawSearch);
  const rawState = direct.get("liff.state");
  if (!rawState) return direct;

  let queryPart = rawState;
  const qIndex = rawState.indexOf("?");
  if (qIndex >= 0) {
    queryPart = rawState.slice(qIndex + 1);
  } else if (rawState.startsWith("/")) {
    queryPart = "";
  }

  if (queryPart) {
    const nested = new URLSearchParams(queryPart);
    nested.forEach((value, key) => {
      if (!direct.has(key)) {
        direct.set(key, value);
      }
    });
  }
  return direct;
}

export function useLiffEnv(): LiffEnvState {
  const liffId = (import.meta.env.VITE_LIFF_ID as string | undefined)?.trim() ?? "";
  const [ready, setReady] = useState(liffId.length === 0);
  const [isInClient, setIsInClient] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [os, setOs] = useState<LiffOs>(detectFallbackOs);
  const [initError, setInitError] = useState<string | null>(null);
  const [initialTopic] = useState<string | null>(() => {
    const val = getEffectiveLiffSearchParams().get("topic");
    return val && val.trim().length > 0 ? val.trim() : null;
  });

  useEffect(() => {
    if (!liffId) {
      setReady(true);
      setIsInClient(/line\//i.test(navigator.userAgent));
      return;
    }

    let cancelled = false;
    liff
      .init({ liffId })
      .then(() => {
        if (cancelled) return;
        const inClient = liff.isInClient();
        setIsInClient(inClient);
        const liffOs = liff.getOS();
        if (liffOs === "ios" || liffOs === "android" || liffOs === "web") {
          setOs(liffOs);
        }

        if (liff.isLoggedIn()) {
          const tok = liff.getIDToken();
          if (tok && !isJwtExpired(tok, 30)) {
            setIsLoggedIn(true);
            setIdToken(tok);
          } else {
            liff.login();
            return;
          }
        } else if (inClient) {
          liff.login();
          return;
        }
        setReady(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setInitError(err instanceof Error ? err.message : String(err));
        setIsInClient(/line\//i.test(navigator.userAgent));
        setReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [liffId]);

  const refreshAuth = useCallback(() => {
    if (!liffId || !ready) return;
    try {
      if (liff.isLoggedIn()) {
        const latest = liff.getIDToken();
        if (latest && !isJwtExpired(latest, 60)) {
          setIdToken(latest);
          return;
        }
      }
      liff.login();
    } catch {
      window.location.reload();
    }
  }, [liffId, ready]);

  useEffect(() => {
    if (!liffId || !ready) return;
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && idToken && isJwtExpired(idToken, 120)) {
        refreshAuth();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [idToken, liffId, ready, refreshAuth]);

  const login = useCallback(() => {
    if (liffId) {
      liff.login();
    }
  }, [liffId]);

  const openExternalBrowser = useCallback(() => {
    const currentUrl = window.location.href;
    if (liffId && ready && !initError && liff.isInClient()) {
      liff.openWindow({ url: currentUrl, external: true });
      return;
    }
    window.open(currentUrl, "_blank", "noopener,noreferrer");
  }, [initError, liffId, ready]);

  const closeWindow = useCallback(() => {
    if (liffId && ready && !initError && liff.isInClient()) {
      liff.closeWindow();
    }
  }, [initError, liffId, ready]);

  return {
    liffIdConfigured: liffId.length > 0,
    ready,
    isInClient,
    isLoggedIn,
    idToken,
    os,
    isSecureContext: window.isSecureContext,
    initError,
    initialTopic,
    login,
    refreshAuth,
    openExternalBrowser,
    closeWindow
  };
}
