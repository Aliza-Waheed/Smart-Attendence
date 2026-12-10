"use client";

/**
 * Live classroom-range indicator for the student "Mark Attendance" screen.
 * Shows a radar (distance ring, always accurate even without a map key), the
 * Google map with the classroom circle and the student's dot, and a status
 * banner. The parent enables/disables the Mark button from `state.status`.
 */

import { MapPin, Navigation, ShieldAlert, ShieldCheck, Loader2, LocateFixed, SignalLow } from "lucide-react";
import { CampusMap } from "@/components/maps/CampusMap";
import { type Fence, formatDistance } from "@/lib/campus";
import type { GeofenceState } from "@/lib/useGeofence";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

const statusMeta: Record<GeofenceState["status"], { label: string; tone: string; Icon: typeof MapPin }> = {
  idle:        { label: "Location not started", tone: "bg-ink-50 text-ink-600 ring-ink-200", Icon: MapPin },
  locating:    { label: "Getting your GPS location…", tone: "bg-brand-50 text-brand-800 ring-brand-200", Icon: Loader2 },
  inside:      { label: "You are inside the classroom range", tone: "bg-brand-50 text-brand-800 ring-brand-300", Icon: ShieldCheck },
  outside:     { label: "Outside classroom range", tone: "bg-rose-50 text-rose-800 ring-rose-200", Icon: ShieldAlert },
  weak:        { label: "GPS signal too weak", tone: "bg-amber-50 text-amber-900 ring-amber-200", Icon: SignalLow },
  spoofed:     { label: "Fake GPS suspected", tone: "bg-rose-50 text-rose-800 ring-rose-200", Icon: ShieldAlert },
  denied:      { label: "Location permission denied", tone: "bg-rose-50 text-rose-800 ring-rose-200", Icon: ShieldAlert },
  error:       { label: "Location unavailable", tone: "bg-amber-50 text-amber-900 ring-amber-200", Icon: ShieldAlert },
  unsupported: { label: "GPS not supported", tone: "bg-amber-50 text-amber-900 ring-amber-200", Icon: ShieldAlert },
};

export function GeofencePanel({ fence, state, onRetry }: {
  fence: Fence;
  state: GeofenceState & { restart?: () => void };
  onRetry: () => void;
}) {
  const meta = statusMeta[state.status];
  const r = state.reading;
  return (
    <div className="space-y-3">
      <div className={cn("flex items-start gap-2.5 rounded-xl px-3 py-2.5 ring-1 text-sm transition-colors", meta.tone)} role="status" aria-live="polite">
        <meta.Icon className={cn("size-4 mt-0.5 shrink-0", state.status === "locating" && "animate-spin")} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{meta.label}</p>
          {state.message ? <p className="text-xs mt-0.5 opacity-90">{state.message}</p> : null}
        </div>
        {["denied", "error", "spoofed", "weak", "outside"].includes(state.status) ? (
          <Button size="sm" variant="secondary" onClick={onRetry}><LocateFixed className="size-3.5" /> Re-check</Button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-3 items-stretch">
        <Radar fence={fence} distance={state.distance} accuracy={r?.accuracy ?? null} inside={state.status === "inside"} />
        <CampusMap
          fences={[fence]}
          user={r ? { latitude: r.latitude, longitude: r.longitude, accuracy: r.accuracy } : null}
          center={fence}
          zoom={19}
          height={180}
        />
      </div>

      <div className="grid grid-cols-3 gap-2 text-left">
        <Stat label="Distance" value={state.distance != null ? formatDistance(state.distance) : "—"} />
        <Stat label="Allowed" value={state.allowed != null ? `≤ ${Math.round(state.allowed)} m` : `${fence.radiusMeters} m`} />
        <Stat label="GPS accuracy" value={r ? `±${Math.round(r.accuracy)} m` : "—"} />
      </div>
      <p className="flex items-center gap-1.5 text-[0.7rem] text-ink-400">
        <Navigation className="size-3" /> {fence.label ?? "Classroom"} · radius {fence.radiusMeters} m · live GPS, re-verified by the server
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-2 rounded-xl bg-white/60 ring-1 ring-ink-100">
      <p className="text-[0.6rem] uppercase tracking-wider text-ink-400">{label}</p>
      <p className="font-medium text-sm text-ink-900 numeral">{value}</p>
    </div>
  );
}

/**
 * Distance ring: the inner green disc is the classroom radius; the dot is the
 * student, placed proportionally (scale = 2.5x radius, clamped at the edge).
 */
function Radar({ fence, distance, accuracy, inside }: { fence: Fence; distance: number | null; accuracy: number | null; inside: boolean }) {
  const size = 150, c = size / 2, maxR = c - 8;
  const scale = maxR / (fence.radiusMeters * 2.5);
  const fenceR = fence.radiusMeters * scale;
  const d = distance == null ? null : Math.min(distance * scale, maxR);
  const accR = accuracy == null ? 0 : Math.min(accuracy * scale, maxR);
  return (
    <div className="rounded-2xl bg-gradient-to-br from-brand-800 to-brand-900 grid place-items-center p-2" aria-label="Classroom range radar">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[150px]">
        {[1, 0.66, 0.33].map((k) => (
          <circle key={k} cx={c} cy={c} r={maxR * k} fill="none" stroke="rgba(255,255,255,0.12)" />
        ))}
        <circle cx={c} cy={c} r={fenceR} fill="rgba(47,164,99,0.35)" stroke="#66BE88" strokeWidth="1.5" />
        <circle cx={c} cy={c} r="3" fill="#fff" />
        {d != null ? (
          <g style={{ transition: "transform .6s cubic-bezier(.22,1,.36,1)" }} transform={`translate(${c} ${c - d})`}>
            {accR > 0 ? <circle r={accR} fill="rgba(96,165,250,0.18)" /> : null}
            <circle r="5.5" fill={inside ? "#60A5FA" : "#FB7185"} stroke="#fff" strokeWidth="2" />
          </g>
        ) : (
          <circle cx={c} cy={c} r={maxR * 0.5} fill="none" stroke="rgba(255,255,255,0.35)" strokeDasharray="3 5" className="animate-spin" style={{ transformOrigin: "center", animationDuration: "6s" }} />
        )}
        <text x={c} y={size - 4} textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.6)">
          {fence.radiusMeters} m classroom
        </text>
      </svg>
    </div>
  );
}
