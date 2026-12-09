import { Download, Loader2, Share2, X, ZoomIn } from "lucide-react";
import { useEffect, useState } from "react";
import { renderShareCardPng, type ShareCardData } from "../lib/share-card-canvas";

interface ShareCardModalProps {
  data: ShareCardData | null;
  onClose: () => void;
}

export function ShareCardModal({ data, onClose }: ShareCardModalProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!data) {
      setImageUrl(null);
      setImageBlob(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setGenerating(true);
    setError(null);
    renderShareCardPng(data)
      .then((res) => {
        if (cancelled) return;
        setImageUrl(res.dataUrl);
        setImageBlob(res.blob);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setGenerating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [data]);

  if (!data) return null;

  const triggerDownload = () => {
    if (!imageUrl) return;
    const link = document.createElement("a");
    link.href = imageUrl;
    link.download = `mootiverse-${data.kind}-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleNativeShare = async () => {
    if (!imageBlob || sharing) return;
    setSharing(true);
    try {
      const file = new File([imageBlob], `mootiverse-${data.kind}.png`, {
        type: "image/png"
      });
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
      };
      if (nav.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          files: [file],
          title: `${data.tellerName || "หมอดูคำออย"} · Mootiverse (@277latva)`
        });
      } else {
        triggerDownload();
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        triggerDownload();
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0712]/90 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92dvh] w-full max-w-sm flex-col rounded-2xl border border-[#433263] bg-[#140E20] p-4 text-left shadow-2xl">
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div>
            <h3 className="font-display text-base font-semibold text-[#F5F0FA]">
              ภาพคำทำนายสำหรับแชร์
            </h3>
            <p className="text-[11px] text-[#B0A2C6]">บันทึกหรือส่งต่อได้ทุกช่องทาง · @277latva</p>
          </div>
          <button
            type="button"
            aria-label="ปิดหน้าต่างแชร์"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#B0A2C6] transition hover:bg-[#1E1530] hover:text-[#F5F0FA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-xl border border-[#2E2245] bg-[#0B0712] p-2">
          {generating ? (
            <div className="flex flex-col items-center gap-2 py-12 text-xs text-[#B0A2C6]">
              <Loader2 className="h-6 w-6 animate-spin text-[#ECD29E]" />
              <span>กำลังวาดการ์ดสวยๆ ให้สักครู่นะคะ...</span>
            </div>
          ) : error ? (
            <p className="px-4 text-center text-xs text-[#E07A85]">{error}</p>
          ) : imageUrl ? (
            <img
              src={imageUrl}
              alt={`การ์ดคำทำนาย ${data.tellerName || "Mootiverse"}`}
              className="max-h-[54dvh] w-auto rounded-lg object-contain"
            />
          ) : null}
        </div>

        {imageUrl && !generating && (
          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={sharing}
                onClick={() => void handleNativeShare()}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF6A] py-2.5 text-xs font-semibold text-[#0B0712] transition hover:bg-[#ECD29E] disabled:opacity-50"
              >
                <Share2 className="h-3.5 w-3.5" />
                {sharing ? "กำลังเปิด..." : "แชร์ / ส่งต่อ"}
              </button>
              <button
                type="button"
                onClick={triggerDownload}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#433263] bg-[#1E1530] py-2.5 text-xs font-semibold text-[#ECD29E] transition hover:border-[#D4AF6A]"
              >
                <Download className="h-3.5 w-3.5" /> บันทึกรูปภาพ
              </button>
            </div>
            <p className="text-center text-[10px] leading-relaxed text-[#B0A2C6]">
              หากเปิดในแอป LINE (iPhone / Android) สามารถกดค้างที่รูปด้านบนเพื่อบันทึกลงคลังภาพได้ทันทีค่ะ
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

interface InlineShareCardProps {
  data: ShareCardData;
  title?: string;
  onDismiss?: () => void;
}

export function InlineShareCard({ data, title, onDismiss }: InlineShareCardProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [generating, setGenerating] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const dataKey =
    data.kind === "palm"
      ? [
          data.kind,
          data.formattedDateTh,
          data.handSideLabel,
          data.headline,
          data.overview,
          data.caution ?? "",
          data.advice ?? "",
          data.annotatedPalmDataUrl ? `img:${data.annotatedPalmDataUrl.length}` : "noimg"
        ].join("|")
      : JSON.stringify(data);

  useEffect(() => {
    let cancelled = false;
    setGenerating(true);
    setError(null);
    renderShareCardPng(data)
      .then((res) => {
        if (cancelled) return;
        setImageUrl(res.dataUrl);
        setImageBlob(res.blob);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setGenerating(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey]);

  const triggerDownload = () => {
    if (!imageUrl) return;
    const link = document.createElement("a");
    link.href = imageUrl;
    link.download = `mootiverse-${data.kind}-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleNativeShare = async () => {
    if (!imageBlob || sharing) return;
    setSharing(true);
    try {
      const file = new File([imageBlob], `mootiverse-${data.kind}.png`, {
        type: "image/png"
      });
      const nav = navigator as Navigator & {
        canShare?: (d: { files?: File[] }) => boolean;
      };
      if (nav.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          files: [file],
          title: `${data.tellerName || "หมอดูคำออย"} · Mootiverse (@277latva)`
        });
      } else {
        triggerDownload();
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        triggerDownload();
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#433263] bg-[#140E20] p-4 text-left">
      <div className="flex items-start justify-between gap-2 pb-2.5">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#F5F0FA]">
            {title || "ภาพคำทำนายสำหรับแชร์"}
          </h3>
          <p className="text-[11px] text-[#B0A2C6]">
            บันทึกหรือส่งต่อได้ทุกช่องทาง · @277latva
          </p>
        </div>
        {onDismiss && (
          <button
            type="button"
            aria-label="ปิดการ์ดแชร์"
            onClick={onDismiss}
            className="shrink-0 rounded-lg p-1 text-[#B0A2C6] transition hover:bg-[#1E1530] hover:text-[#F5F0FA]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-[#2E2245] bg-[#0B0712] p-2">
        {generating ? (
          <div className="flex flex-col items-center gap-2 py-10 text-xs text-[#B0A2C6]">
            <Loader2 className="h-6 w-6 animate-spin text-[#ECD29E]" />
            <span>กำลังวาดการ์ดสวยๆ ให้สักครู่นะคะ...</span>
          </div>
        ) : error ? (
          <p className="px-4 text-center text-xs text-[#E07A85]">{error}</p>
        ) : imageUrl ? (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label="แตะเพื่อขยายดูภาพคำทำนายเต็มจอ"
            className="group relative flex w-full items-center justify-center rounded-lg focus:outline-none"
          >
            <img
              src={imageUrl}
              alt={`การ์ดคำทำนาย ${data.tellerName || "Mootiverse"}`}
              className="max-h-[460px] w-full max-w-[300px] rounded-lg object-contain shadow-lg transition group-active:scale-[0.99]"
            />
            <span className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full border border-[#D4AF6A]/45 bg-[#0B0712]/80 px-2.5 py-1 text-[10px] font-medium text-[#ECD29E] backdrop-blur-sm">
              <ZoomIn className="h-3 w-3" /> แตะเพื่อดูเต็มจอ
            </span>
          </button>
        ) : null}
      </div>

      {imageUrl && !generating && (
        <div className="mt-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={sharing}
              onClick={() => void handleNativeShare()}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF6A] py-2.5 text-xs font-semibold text-[#0B0712] transition hover:bg-[#ECD29E] disabled:opacity-50"
            >
              <Share2 className="h-3.5 w-3.5" />
              {sharing ? "กำลังเปิด..." : "แชร์ / ส่งต่อ"}
            </button>
            <button
              type="button"
              onClick={triggerDownload}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[#433263] bg-[#1E1530] py-2.5 text-xs font-semibold text-[#ECD29E] transition hover:border-[#D4AF6A]"
            >
              <Download className="h-3.5 w-3.5" /> บันทึกรูปภาพ
            </button>
          </div>
          <p className="text-center text-[10px] leading-relaxed text-[#B0A2C6]">
            แตะที่ภาพเพื่อดูตัวหนังสือแบบเต็มจอ หรือกดค้างที่รูปเพื่อบันทึกลงคลังภาพค่ะ
          </p>
        </div>
      )}

      {lightboxOpen && imageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ภาพคำทำนายขนาดเต็มจอ"
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B0712]/95 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[94dvh] w-full max-w-md flex-col items-center gap-3"
          >
            <div className="flex w-full items-center justify-between">
              <span className="text-xs font-medium text-[#ECD29E]">
                {title || "ภาพคำทำนายสำหรับแชร์"}
              </span>
              <button
                type="button"
                aria-label="ปิดภาพเต็มจอ"
                onClick={() => setLightboxOpen(false)}
                className="rounded-full border border-[#433263] bg-[#140E20] p-2 text-[#F5F0FA] transition hover:border-[#D4AF6A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
              <img
                src={imageUrl}
                alt={`การ์ดคำทำนาย ${data.tellerName || "Mootiverse"}`}
                className="max-h-[74dvh] w-auto max-w-full rounded-xl object-contain shadow-2xl"
              />
            </div>

            <div className="w-full space-y-1.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={sharing}
                  onClick={() => void handleNativeShare()}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF6A] py-2.5 text-xs font-semibold text-[#0B0712] transition hover:bg-[#ECD29E] disabled:opacity-50"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  {sharing ? "กำลังเปิด..." : "แชร์ / ส่งต่อ"}
                </button>
                <button
                  type="button"
                  onClick={triggerDownload}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#433263] bg-[#1E1530] py-2.5 text-xs font-semibold text-[#ECD29E] transition hover:border-[#D4AF6A]"
                >
                  <Download className="h-3.5 w-3.5" /> บันทึกรูปภาพ
                </button>
              </div>
              <p className="text-center text-[10px] text-[#B0A2C6]">
                ในแอป LINE กดค้างที่ภาพเพื่อบันทึกลงคลังภาพได้ทันทีค่ะ
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
