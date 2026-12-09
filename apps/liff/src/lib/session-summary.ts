const sentSummaryIds = new Set<string>();
const pendingPalmImageSyncs = new Map<string, Promise<void>>();

/**
 * Syncs the final post-Gemini annotated palm diagram JPEG to the backend so
 * LINE Flex summary and HistoryPanel match the LIFF / 9:16 Share Card identically.
 */
export function syncSessionPalmImage(
  sessionId: string | null | undefined,
  idToken: string | null | undefined,
  blob: Blob | null | undefined
): Promise<void> {
  const sid = sessionId?.trim();
  const token = idToken?.trim();
  if (!sid || !token || !blob || blob.size === 0) {
    return Promise.resolve();
  }

  const formData = new FormData();
  formData.append("annotatedImage", blob, `palm-final-${Date.now()}.jpg`);

  const task = fetch(`/api/sessions/${sid}/palm-image`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: formData
  })
    .then(() => undefined)
    .catch(() => undefined)
    .finally(() => {
      if (pendingPalmImageSyncs.get(sid) === task) {
        pendingPalmImageSyncs.delete(sid);
      }
    });

  pendingPalmImageSyncs.set(sid, task);
  return task;
}

/**
 * Triggers deferred LINE Flex summary delivery for a completed session at most once
 * per browser lifecycle (safe to call from exit buttons, tab switches, or pagehide).
 */
export async function flushLineSummary(
  sessionId: string | null | undefined,
  idToken: string | null | undefined,
  options?: { keepalive?: boolean }
): Promise<void> {
  const sid = sessionId?.trim();
  const token = idToken?.trim();
  if (!sid || !token || sentSummaryIds.has(sid)) {
    return;
  }

  const keepalive = Boolean(options?.keepalive);
  const pendingUpload = pendingPalmImageSyncs.get(sid);
  if (pendingUpload && !keepalive) {
    await Promise.race([
      pendingUpload,
      new Promise<void>((resolve) => setTimeout(resolve, 1200))
    ]);
  }

  sentSummaryIds.add(sid);
  try {
    const res = await fetch(`/api/sessions/${sid}/send-summary`, {
      method: "POST",
      keepalive,
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    if (!res.ok && !keepalive) {
      sentSummaryIds.delete(sid);
    }
  } catch {
    if (!keepalive) {
      sentSummaryIds.delete(sid);
    }
  }
}
