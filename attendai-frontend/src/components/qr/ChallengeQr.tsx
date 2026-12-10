"use client";

/** Renders the live challenge as a QR code for students to scan (teacher view). */

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { encodeQr } from "@/components/qr/QrScanner";

export function ChallengeQr({ sessionId, challengeId, token, size = 200 }: {
  sessionId: number; challengeId: number; token: string; size?: number;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(encodeQr(sessionId, challengeId, token), {
      width: size, margin: 1, errorCorrectionLevel: "M",
      color: { dark: "#032B17", light: "#FFFFFF" },
    }).then((u) => alive && setSrc(u)).catch(() => alive && setSrc(null));
    return () => { alive = false; };
  }, [sessionId, challengeId, token, size]);

  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} width={size} height={size} alt="Attendance QR code" className="rounded-xl bg-white p-1.5 shadow-glass mx-auto" />
  ) : (
    <div style={{ width: size, height: size }} className="rounded-xl bg-white/20 animate-pulse mx-auto" />
  );
}
