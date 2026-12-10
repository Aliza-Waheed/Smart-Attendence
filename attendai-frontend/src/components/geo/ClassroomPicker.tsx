"use client";

/**
 * Teacher control for pinning a classroom geofence while creating a session.
 *
 * Fastest path: stand in the classroom and press "Use my current location".
 * Alternatives: click on the map (when a Google Maps key is configured) or type
 * the coordinates. The radius slider defaults to 15 m (10-20 m recommended).
 */

import { useState } from "react";
import { LocateFixed, Loader2, MapPin } from "lucide-react";
import { CampusMap, hasGoogleMapsKey } from "@/components/maps/CampusMap";
import { Button } from "@/components/ui/Button";
import { UOH_CAMPUS, haversineMeters, formatDistance } from "@/lib/campus";

export interface ClassroomValue {
  enabled: boolean;
  name: string;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
}

export const emptyClassroom = (): ClassroomValue => ({
  enabled: true, name: "", latitude: null, longitude: null, radiusMeters: UOH_CAMPUS.defaultClassroomRadiusMeters,
});

const field = "block w-full h-10 px-3 rounded-xl bg-white/70 border border-ink-200/60 text-sm text-ink-900 outline-none focus:bg-white focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500";

export function ClassroomPicker({ value, onChange }: { value: ClassroomValue; onChange: (v: ClassroomValue) => void }) {
  const [locating, setLocating] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const set = (patch: Partial<ClassroomValue>) => onChange({ ...value, ...patch });

  const useMyLocation = () => {
    if (!navigator.geolocation) { setErr("This browser has no GPS support."); return; }
    setLocating(true); setErr(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setAccuracy(p.coords.accuracy);
        set({ latitude: +p.coords.latitude.toFixed(7), longitude: +p.coords.longitude.toFixed(7) });
      },
      (e) => {
        setLocating(false);
        setErr(e.code === e.PERMISSION_DENIED ? "Location permission denied." : "Could not get your location.");
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };

  const hasPoint = value.latitude != null && value.longitude != null;
  const fromCampus = hasPoint ? haversineMeters({ latitude: value.latitude!, longitude: value.longitude! }, UOH_CAMPUS) : null;

  return (
    <div className="rounded-xl ring-1 ring-brand-100 bg-brand-50/40 p-3 space-y-3">
      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" className="size-4 accent-brand-600 mt-0.5" checked={value.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        <span className="text-sm">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink-900"><MapPin className="size-3.5 text-brand-600" /> Classroom geo-fence</span>
          <span className="block text-xs text-ink-500 mt-0.5">
            Students can mark attendance only while physically inside this radius — being elsewhere on campus is not enough.
          </span>
        </span>
      </label>

      {value.enabled ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
            <input className={field} placeholder="Classroom name, e.g. CS Block — Room 101" value={value.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} />
            <Button type="button" variant="secondary" onClick={useMyLocation} disabled={locating}>
              {locating ? <Loader2 className="size-4 animate-spin" /> : <LocateFixed className="size-4" />} Use my current location
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input className={field} inputMode="decimal" placeholder="Latitude" aria-label="Classroom latitude"
              value={value.latitude ?? ""} onChange={(e) => set({ latitude: e.target.value === "" ? null : Number(e.target.value) })} />
            <input className={field} inputMode="decimal" placeholder="Longitude" aria-label="Classroom longitude"
              value={value.longitude ?? ""} onChange={(e) => set({ longitude: e.target.value === "" ? null : Number(e.target.value) })} />
          </div>
          <div>
            <div className="flex items-center justify-between text-xs text-ink-600 mb-1">
              <span>Allowed radius</span><b className="numeral text-brand-800">{value.radiusMeters} m</b>
            </div>
            <input type="range" min={5} max={50} step={1} value={value.radiusMeters}
              onChange={(e) => set({ radiusMeters: Number(e.target.value) })}
              className="w-full accent-brand-600" aria-label="Classroom radius in metres" />
            <div className="flex justify-between text-[0.65rem] text-ink-400"><span>5 m</span><span>10–20 m recommended</span><span>50 m</span></div>
          </div>
          <CampusMap
            height={190}
            zoom={hasPoint ? 19 : 17}
            center={hasPoint ? { latitude: value.latitude!, longitude: value.longitude! } : undefined}
            fences={hasPoint ? [{ latitude: value.latitude!, longitude: value.longitude!, radiusMeters: value.radiusMeters, label: value.name || "Classroom" }] : []}
            onPick={(p) => set({ latitude: +p.latitude.toFixed(7), longitude: +p.longitude.toFixed(7) })}
          />
          <p className="text-[0.7rem] text-ink-500">
            {hasPoint
              ? <>Pinned {formatDistance(fromCampus!)} from the campus centre{accuracy ? ` · your GPS was ±${Math.round(accuracy)} m` : ""}.</>
              : hasGoogleMapsKey ? "Tip: stand in the classroom and use your location, or click the map." : "Tip: stand in the classroom and press “Use my current location”."}
            {fromCampus != null && fromCampus > UOH_CAMPUS.radiusMeters ? <b className="text-amber-700"> This point is outside the University of Haripur campus.</b> : null}
          </p>
          {err ? <p className="text-xs text-rose-700">{err}</p> : null}
        </>
      ) : null}
    </div>
  );
}
