"use client";

/**
 * University of Haripur campus map.
 *
 * Two rendering modes:
 *  1. Google Maps JavaScript API (when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is set):
 *     interactive map with the campus marker, classroom geofence circles, the
 *     student's live position + accuracy halo, and click-to-pick for teachers.
 *  2. Fallback (no key): the keyless Google Maps embed centred on the campus,
 *     so the map always shows something useful in development / demos.
 */

import { useEffect, useRef, useState } from "react";
import { MapPin, ExternalLink } from "lucide-react";
import { UOH_CAMPUS, type Fence, type LatLng } from "@/lib/campus";
import { cn } from "@/lib/cn";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { google?: any; __uohMapsPromise?: Promise<any>; }
}

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";
export const hasGoogleMapsKey = API_KEY.length > 0;

/** Loads the Maps JS API once per page, shared by every map instance. */
function loadGoogleMaps(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (window.google?.maps) return Promise.resolve(window.google);
  if (!window.__uohMapsPromise) {
    window.__uohMapsPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(API_KEY)}&v=weekly`;
      s.async = true;
      s.onload = () => (window.google?.maps ? resolve(window.google) : reject(new Error("Maps failed to load")));
      s.onerror = () => reject(new Error("Could not load Google Maps"));
      document.head.appendChild(s);
    });
  }
  return window.__uohMapsPromise;
}

export interface UserPosition extends LatLng { accuracy?: number }

interface Props {
  /** Map centre; defaults to the University of Haripur main campus. */
  center?: LatLng;
  zoom?: number;
  /** Classroom geofences to draw as circles. */
  fences?: Fence[];
  /** Live device position (student) - drawn as a blue dot with accuracy halo. */
  user?: UserPosition | null;
  /** Show the campus-wide boundary circle. */
  showCampusRadius?: boolean;
  /** Teacher picker: called with the clicked point. */
  onPick?: (p: LatLng) => void;
  className?: string;
  height?: number;
}

export function CampusMap({
  center, zoom = 17, fences = [], user, showCampusRadius = false, onPick, className, height = 280,
}: Props) {
  const c = center ?? UOH_CAMPUS;
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const overlays = useRef<any[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  // Create the map once.
  useEffect(() => {
    if (!hasGoogleMapsKey || !el.current) return;
    let cancelled = false;
    loadGoogleMaps()
      .then((g) => {
        if (cancelled || !el.current) return;
        map.current = new g.maps.Map(el.current, {
          center: { lat: c.latitude, lng: c.longitude },
          zoom,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          clickableIcons: false,
        });
        map.current.addListener("click", (e: any) => {
          if (pickRef.current && e.latLng) pickRef.current({ latitude: e.latLng.lat(), longitude: e.latLng.lng() });
        });
        setFailed(null);
      })
      .catch((e: Error) => setFailed(e.message));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redraw overlays whenever inputs change.
  const fenceKey = JSON.stringify(fences);
  const userKey = user ? `${user.latitude},${user.longitude},${user.accuracy}` : "";
  useEffect(() => {
    const g = window.google;
    if (!hasGoogleMapsKey || !map.current || !g?.maps) return;
    overlays.current.forEach((o) => o.setMap(null));
    overlays.current = [];
    const add = (o: any) => overlays.current.push(o);

    add(new g.maps.Marker({
      map: map.current, position: { lat: UOH_CAMPUS.latitude, lng: UOH_CAMPUS.longitude },
      title: UOH_CAMPUS.name,
    }));
    if (showCampusRadius) {
      add(new g.maps.Circle({
        map: map.current, center: { lat: UOH_CAMPUS.latitude, lng: UOH_CAMPUS.longitude },
        radius: UOH_CAMPUS.radiusMeters, strokeColor: "#0B703A", strokeOpacity: 0.5, strokeWeight: 1,
        fillColor: "#0F8A47", fillOpacity: 0.04, clickable: false,
      }));
    }
    fences.forEach((f) => {
      add(new g.maps.Circle({
        map: map.current, center: { lat: f.latitude, lng: f.longitude }, radius: f.radiusMeters,
        strokeColor: "#0B703A", strokeOpacity: 0.9, strokeWeight: 2, fillColor: "#0F8A47", fillOpacity: 0.22,
        clickable: false,
      }));
      add(new g.maps.Marker({
        map: map.current, position: { lat: f.latitude, lng: f.longitude }, title: f.label ?? "Classroom",
        label: { text: "C", color: "white", fontWeight: "700" },
      }));
    });
    if (user) {
      if (user.accuracy) {
        add(new g.maps.Circle({
          map: map.current, center: { lat: user.latitude, lng: user.longitude }, radius: user.accuracy,
          strokeOpacity: 0, fillColor: "#2563EB", fillOpacity: 0.12, clickable: false,
        }));
      }
      add(new g.maps.Marker({
        map: map.current, position: { lat: user.latitude, lng: user.longitude }, title: "You",
        icon: { path: g.maps.SymbolPath.CIRCLE, scale: 7, fillColor: "#2563EB", fillOpacity: 1, strokeColor: "white", strokeWeight: 2 },
      }));
    }
    // Keep the classroom (or user) in view.
    const focus = fences[0] ?? (user ? user : null);
    if (focus) map.current.panTo({ lat: focus.latitude, lng: focus.longitude });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fenceKey, userKey, showCampusRadius, failed]);

  const directions = `https://www.google.com/maps/search/?api=1&query=${c.latitude},${c.longitude}`;

  return (
    <div className={cn("relative overflow-hidden rounded-2xl ring-1 ring-brand-100 bg-brand-50/40", className)} style={{ height }}>
      {hasGoogleMapsKey && !failed ? (
        <div ref={el} className="absolute inset-0" aria-label={`Map of ${UOH_CAMPUS.name}`} />
      ) : (
        <iframe
          title={`Map of ${UOH_CAMPUS.name}`}
          className="absolute inset-0 w-full h-full border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          src={`https://maps.google.com/maps?q=${c.latitude},${c.longitude}&z=${zoom}&output=embed`}
        />
      )}
      <a
        href={directions} target="_blank" rel="noreferrer"
        className="absolute left-2 bottom-2 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-2.5 py-1.5 text-[0.7rem] font-medium text-brand-800 shadow-glass hover:bg-white"
      >
        <MapPin className="size-3.5 text-brand-600" /> {UOH_CAMPUS.name} <ExternalLink className="size-3 opacity-60" />
      </a>
      {failed ? (
        <span className="absolute right-2 top-2 rounded-md bg-amber-50 px-2 py-1 text-[0.65rem] text-amber-800 ring-1 ring-amber-200">
          {failed} — showing basic map
        </span>
      ) : null}
    </div>
  );
}
