"use client";

/** Dashboard card: University of Haripur campus map + geofence summary. */

import { MapPinned, Navigation, ShieldCheck } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { CampusMap } from "@/components/maps/CampusMap";
import { useCampus } from "@/lib/hooks";
import { UOH_CAMPUS, type Fence } from "@/lib/campus";

export function CampusMapCard({ fences = [], className, subtitle }: {
  fences?: Fence[];
  className?: string;
  subtitle?: string;
}) {
  const { data: campus } = useCampus();
  const c = campus ?? UOH_CAMPUS;
  return (
    <Card className={className}>
      <CardHeader
        title={<span className="inline-flex items-center gap-2"><MapPinned className="size-4 text-brand-600" /> {c.name} — Main Campus</span>}
        subtitle={subtitle ?? UOH_CAMPUS.address}
      />
      <CampusMap center={c} fences={fences} showCampusRadius zoom={fences.length ? 18 : 16} height={260} />
      <div className="grid grid-cols-3 gap-2 mt-3 text-left">
        <Info label="Centre" value={`${c.latitude.toFixed(4)}, ${c.longitude.toFixed(4)}`} />
        <Info label="Classroom fence" value={`${c.defaultClassroomRadiusMeters} m default`} />
        <Info label={fences.length ? "Live classrooms" : "Campus radius"} value={fences.length ? String(fences.length) : `${c.radiusMeters} m`} />
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[0.7rem] text-ink-400">
        <ShieldCheck className="size-3.5 text-brand-600" /> Attendance is accepted only inside the classroom geo-fence.
        <Navigation className="size-3 ml-auto" />
      </p>
    </Card>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-2 rounded-xl bg-brand-50/60 ring-1 ring-brand-100/60 min-w-0">
      <p className="text-[0.6rem] uppercase tracking-wider text-brand-600">{label}</p>
      <p className="font-medium text-xs text-ink-900 mt-0.5 numeral truncate">{value}</p>
    </div>
  );
}
