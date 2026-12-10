/**
 * University of Haripur campus constants + shared geofence maths.
 *
 * The backend is the source of truth (GET /api/campus and the per-session
 * classroom fence). These constants are the defaults used for the dashboard
 * map and in mock mode. Override with NEXT_PUBLIC_CAMPUS_LAT / _LNG if the
 * pin needs adjusting.
 */

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface Fence extends LatLng {
  radiusMeters: number;
  label?: string;
}

export interface CampusInfo extends LatLng {
  name: string;
  radiusMeters: number;
  defaultClassroomRadiusMeters: number;
  maxAccuracyMeters: number;
}

const envNum = (v: string | undefined, fallback: number) => {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
};

/** University of Haripur — main campus, Hattar Road (near Swat Chowk), Haripur, KPK. */
export const UOH_CAMPUS: CampusInfo & { address: string } = {
  name: "University of Haripur",
  address: "Hattar Road, near Swat Chowk, Haripur, Khyber Pakhtunkhwa",
  latitude: envNum(process.env.NEXT_PUBLIC_CAMPUS_LAT, 33.978167),
  longitude: envNum(process.env.NEXT_PUBLIC_CAMPUS_LNG, 72.912694),
  radiusMeters: 600,
  defaultClassroomRadiusMeters: 15,
  maxAccuracyMeters: 50,
};

/** Max GPS slack added to a classroom radius — must match app.geofence.classroom-accuracy-buffer-meters. */
export const CLASSROOM_ACCURACY_BUFFER_M = 10;

/** Exact error text required by the spec (also returned by the backend). */
export const OUTSIDE_CLASSROOM_MESSAGE = "You are outside classroom range. Attendance cannot be marked.";

/** Great-circle distance between two points, in metres. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Allowed distance = radius + min(accuracy, buffer) — mirrors GeoFenceVerifier on the backend. */
export function allowedDistance(fence: Fence, accuracy: number, buffer = CLASSROOM_ACCURACY_BUFFER_M) {
  return fence.radiusMeters + Math.min(Math.max(accuracy, 0), buffer);
}

/** True when both coordinates have ≤ 4 decimals — typical of hand-typed fake-GPS points. */
export function looksHandTyped(lat: number, lng: number) {
  const few = (v: number) => Math.abs(v * 1e4 - Math.round(v * 1e4)) < 1e-6;
  return few(lat) && few(lng);
}

export function formatDistance(m: number) {
  if (!Number.isFinite(m)) return "—";
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}
