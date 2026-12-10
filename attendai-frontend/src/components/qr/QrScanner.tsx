"use client";

/**
 * Camera QR scanner (optional verification). Decodes frames with jsQR so it
 * works in every modern browser (no native BarcodeDetector needed). Emits the
 * raw payload; the caller validates it. Releases the camera on unmount.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { QrCode, VideoOff, Loader2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function QrScanner({ onResult, done }: { onResult: (payload: string) => void; done?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const raf = useRef<number | null>(null);
  const [status, setStatus] = useState<"idle" | "starting" | "scanning" | "denied" | "error">("idle");

  const stop = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const tick = useCallback(() => {
    const v = video.current, cv = canvas.current;
    if (v && cv && v.readyState === v.HAVE_ENOUGH_DATA) {
      cv.width = v.videoWidth; cv.height = v.videoHeight;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(v, 0, 0, cv.width, cv.height);
        const img = ctx.getImageData(0, 0, cv.width, cv.height);
        const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
        if (code?.data) {
          stop();
          setStatus("idle");
          onResult(code.data);
          return;
        }
      }
    }
    raf.current = requestAnimationFrame(tick);
  }, [onResult, stop]);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) { setStatus("error"); return; }
    setStatus("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      if (video.current) {
        video.current.srcObject = stream.current;
        await video.current.play();
      }
      setStatus("scanning");
      raf.current = requestAnimationFrame(tick);
    } catch (e) {
      setStatus((e as DOMException)?.name === "NotAllowedError" ? "denied" : "error");
    }
  }, [tick]);

  useEffect(() => stop, [stop]);

  if (done) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-brand-50 ring-1 ring-brand-200 px-3 py-3 text-sm text-brand-800">
        <CheckCircle2 className="size-4" /> QR code scanned
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative aspect-square max-w-[260px] mx-auto overflow-hidden rounded-2xl bg-ink-900">
        <video ref={video} className="w-full h-full object-cover" muted playsInline />
        <canvas ref={canvas} className="hidden" />
        {status === "scanning" ? (
          <div className="absolute inset-6 rounded-xl border-2 border-brand-300/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]">
            <div className="absolute inset-x-0 top-0 h-0.5 bg-brand-300 animate-[scan_2s_ease-in-out_infinite]" />
          </div>
        ) : (
          <div className="absolute inset-0 grid place-items-center text-white/70 text-xs text-center p-4">
            {status === "starting" ? <Loader2 className="size-6 animate-spin" /> :
             status === "denied" ? <span><VideoOff className="size-6 mx-auto mb-1" />Camera permission denied</span> :
             status === "error" ? <span><VideoOff className="size-6 mx-auto mb-1" />Camera unavailable</span> :
             <span><QrCode className="size-7 mx-auto mb-1" />Scan the QR code shown by your teacher</span>}
          </div>
        )}
      </div>
      {status !== "scanning" ? (
        <Button variant="secondary" className="w-full" onClick={start}><QrCode className="size-4" /> {status === "idle" ? "Start QR scanner" : "Try again"}</Button>
      ) : (
        <Button variant="ghost" className="w-full" onClick={() => { stop(); setStatus("idle"); }}>Stop scanning</Button>
      )}
    </div>
  );
}

/** QR payload format shared by teacher display and student scanner. */
export const QR_PREFIX = "UOH-ATT";
export function encodeQr(sessionId: number, challengeId: number, token: string) {
  return `${QR_PREFIX}:${sessionId}:${challengeId}:${token}`;
}
export function decodeQr(payload: string): { sessionId: number; challengeId: number; token: string } | null {
  const parts = payload.trim().split(":");
  if (parts.length < 4 || parts[0] !== QR_PREFIX) return null;
  const sessionId = Number(parts[1]), challengeId = Number(parts[2]);
  const token = parts.slice(3).join(":");
  if (!Number.isFinite(sessionId) || !Number.isFinite(challengeId) || !token) return null;
  return { sessionId, challengeId, token };
}
