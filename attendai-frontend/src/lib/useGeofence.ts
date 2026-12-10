"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type Fence, UOH_CAMPUS, allowedDistance, haversineMeters, looksHandTyped,
  OUTSIDE_CLASSROOM_MESSAGE, formatDistance,
} from "@/lib/campus";

/**
 * Live GPS tracking against a classroom fence.
 *
 * Watches the device position (high accuracy, no cached fixes) and derives:
 *   inside   – within radius + min(accuracy, 10 m)  → "Mark Attendance" enabled
 *   outside  – farther away (even if on campus)      → exact spec error
 *   weak     – accuracy worse than maxAccuracy       → can't prove presence
 *   spoofed  – fake-GPS heuristics tripped           → blocked for this page visit
 *
 * Client checks are only for instant feedback — the backend re-verifies every
 * submission (GeoFenceVerifier) so a modified client gains nothing.
 */
export type GeoStatus =
  | "idle" | "unsupported" | "locating" | "denied" | "error"
  | "weak" | "inside" | "outside" | "spoofed";

export interface GeoReading {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export interface GeofenceState {
  status: GeoStatus;
  reading: GeoReading | null;
  distance: number | null;
  allowed: number | null;
  message: string | null;
  samples: number;
}

const MAX_SPEED_MPS = 50; // faster = teleport (matches backend default)

export function useGeofence(fence: Fence | null, enabled: boolean, maxAccuracy = UOH_CAMPUS.maxAccuracyMeters) {
  const [state, setState] = useState<GeofenceState>({
    status: "idle", reading: null, distance: null, allowed: null, message: null, samples: 0,
  });
  const prev = useRef<GeoReading | null>(null);
  const spoofed = useRef<string | null>(null);
  const watchId = useRef<number | null>(null);
  // Fence lives in a ref so a new object identity doesn't restart the GPS watch.
  const fenceRef = useRef<Fence | null>(fence);
  fenceRef.current = fence;

  const evaluate = useCallback((r: GeoReading, samples: number): GeofenceState => {
    const base = { reading: r, samples };
    // --- anti fake-GPS heuristics ---
    if (!(r.accuracy > 0)) {
      spoofed.current = "Your device did not report GPS accuracy. Turn off any fake-GPS / mock-location app.";
    } else if (looksHandTyped(r.latitude, r.longitude)) {
      spoofed.current = "Your location looks manually set (fake GPS). Attendance cannot be marked.";
    } else if (prev.current && r.accuracy <= maxAccuracy && prev.current.accuracy <= maxAccuracy) {
      // Only compare two *good* fixes: a coarse first fix (cell/Wi-Fi, ±km)
      // followed by a real GPS fix is a normal "jump", not spoofing.
      const dt = (r.timestamp - prev.current.timestamp) / 1000;
      const moved = haversineMeters(prev.current, r);
      if (dt > 0 && moved > 100 && moved / dt > MAX_SPEED_MPS) {
        spoofed.current = `Location jumped ${formatDistance(moved)} in ${Math.max(1, Math.round(dt))}s — fake GPS suspected.`;
      }
    }
    prev.current = r;
    if (spoofed.current) {
      return { ...base, status: "spoofed", distance: null, allowed: null, message: spoofed.current };
    }

    const fence = fenceRef.current;
    if (!fence) return { ...base, status: "inside", distance: null, allowed: null, message: null };

    const distance = haversineMeters(r, fence);
    if (r.accuracy > maxAccuracy) {
      return {
        ...base, status: "weak", distance, allowed: null,
        message: `GPS signal too weak (±${Math.round(r.accuracy)} m). Turn on high-accuracy location and move near a window.`,
      };
    }
    const allowed = allowedDistance(fence, r.accuracy);
    return distance <= allowed
      ? { ...base, status: "inside", distance, allowed, message: null }
      : { ...base, status: "outside", distance, allowed, message: OUTSIDE_CLASSROOM_MESSAGE };
  }, [maxAccuracy]);

  const stop = useCallback(() => {
    if (watchId.current != null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
    }
    watchId.current = null;
  }, []);

  const start = useCallback(() => {
    stop();
    // Fresh start (also used by "Re-check"): forget previous fixes/flags.
    // The server independently re-checks impossible travel on submission.
    prev.current = null;
    spoofed.current = null;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setState((s) => ({ ...s, status: "unsupported", message: "This browser does not support GPS location." }));
      return;
    }
    setState((s) => ({ ...s, status: "locating", message: null }));
    let samples = 0;
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        samples += 1;
        const r: GeoReading = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: pos.timestamp || Date.now(),
        };
        setState(evaluate(r, samples));
      },
      (err) => {
        setState((s) => ({
          ...s,
          status: err.code === err.PERMISSION_DENIED ? "denied" : "error",
          message: err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Allow location access for this site to mark attendance."
            : "Could not get your location. Make sure GPS is on and try again.",
        }));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  }, [evaluate, stop]);

  useEffect(() => {
    if (!enabled) { stop(); return; }
    start();
    return stop;
  }, [enabled, start, stop]);

  // Re-evaluate the last fix when the fence itself changes (e.g. another session).
  const fenceKey = fence ? `${fence.latitude},${fence.longitude},${fence.radiusMeters}` : "none";
  useEffect(() => {
    const last = prev.current;
    if (last) setState((s) => evaluate(last, s.samples));
  }, [fenceKey, evaluate]);

  return { ...state, restart: start };
}
