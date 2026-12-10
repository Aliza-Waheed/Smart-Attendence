"use client";

/**
 * Late / absent report for teachers. ABSENT rows are written automatically when
 * a session is closed; LATE when a student marks after the late threshold.
 * Includes a stacked bar chart of the students with the most late/absent marks.
 */

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { AlarmClock, UserX, Search, Download, Loader2 } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useLateAbsentReport } from "@/lib/hooks";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/cn";

export function LateAbsentReport() {
  const { data, isLoading, error } = useLateAbsentReport();
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const all = data?.rows ?? [];
    const t = q.trim().toLowerCase();
    return t ? all.filter((r) => `${r.fullName} ${r.registrationNumber ?? ""} ${r.courseCode}`.toLowerCase().includes(t)) : all;
  }, [data, q]);

  const chart = useMemo(() => (data?.rows ?? [])
    .filter((r) => r.late + r.absent > 0)
    .slice(0, 8)
    .map((r) => ({ name: r.fullName.split(" ")[0], Late: r.late, Absent: r.absent })), [data]);

  const exportCsv = () => {
    const head = ["Student", "Reg #", "Course", "Section", "Sessions", "Present", "Late", "Absent", "Flagged", "Attendance %"];
    const lines = rows.map((r) => [r.fullName, r.registrationNumber ?? "", r.courseCode, r.sectionName, r.sessions, r.present, r.late, r.absent, r.flagged, r.attendancePct]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
    const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "late-absent-report.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (isLoading) {
    return <Card className="mt-4 flex items-center gap-2 text-sm text-ink-500"><Loader2 className="size-4 animate-spin" /> Loading late / absent report…</Card>;
  }
  if (error || !data) {
    return <Card className="mt-4 text-sm text-rose-700">Couldn&apos;t load the late / absent report.</Card>;
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Tile icon={AlarmClock} label="Late marks" value={data.totalLate} tone="amber" />
        <Tile icon={UserX} label="Absences" value={data.totalAbsent} tone="rose" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.2fr_1fr] gap-4">
        <Card>
          <CardHeader title="Most late / absent" subtitle="Top students across your classes" />
          {chart.length === 0 ? (
            <p className="text-sm text-ink-400 py-8 text-center">No late or absent marks yet. 🎉</p>
          ) : (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(15,138,71,0.08)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6E7889" }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#A3ADBF" }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid rgba(15,138,71,0.15)", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Late" stackId="a" fill="#E0922A" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Absent" stackId="a" fill="#FF3B57" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Recent late / absent" subtitle="Newest first" />
          <ul className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
            {data.recent.length === 0 ? <li className="text-sm text-ink-400">Nothing yet.</li> : data.recent.map((e, i) => (
              <li key={i} className="flex items-center gap-3 p-2 rounded-xl bg-white/50">
                <Badge tone={e.status === "ABSENT" ? "danger" : "warning"}>{e.status}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink-900 truncate">{e.fullName}</p>
                  <p className="text-[0.7rem] text-ink-400 truncate">{e.courseCode} · {e.sectionName}{e.sessionTitle ? ` · ${e.sessionTitle}` : ""}</p>
                </div>
                <span className="text-[0.68rem] text-ink-400 numeral shrink-0">{timeAgo(e.markedAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Late / absent by student"
          subtitle="Sorted by absences (×2) + late marks"
          right={<Button size="sm" variant="secondary" onClick={exportCsv}><Download className="size-3.5" /> CSV</Button>}
        />
        <div className="relative mb-3">
          <Search className="size-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student, reg # or course"
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/70 border border-ink-200/60 text-sm outline-none focus:ring-2 focus:ring-brand-500/30" />
        </div>
        <div className="overflow-x-auto -mx-2">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-[0.68rem] uppercase tracking-wider text-ink-400">
                <th className="px-2 py-2">Student</th><th className="px-2">Course</th>
                <th className="px-2 text-right">Present</th><th className="px-2 text-right">Late</th>
                <th className="px-2 text-right">Absent</th><th className="px-2 text-right">Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100/70">
              {rows.map((r) => (
                <tr key={`${r.studentId}-${r.courseCode}-${r.sectionName}`} className="hover:bg-white/50">
                  <td className="px-2 py-2.5"><p className="text-ink-900">{r.fullName}</p><p className="text-[0.7rem] text-ink-400 numeral">{r.registrationNumber ?? "—"}</p></td>
                  <td className="px-2"><span className="numeral font-medium">{r.courseCode}</span> <span className="text-ink-400 text-xs">{r.sectionName}</span></td>
                  <td className="px-2 text-right numeral">{r.present}</td>
                  <td className="px-2 text-right numeral text-amber-700">{r.late}</td>
                  <td className="px-2 text-right numeral text-rose-700 font-medium">{r.absent}</td>
                  <td className="px-2 text-right">
                    <span className={cn("numeral font-medium", r.attendancePct < 75 ? "text-rose-700" : "text-brand-700")}>{r.attendancePct.toFixed(1)}%</span>
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? <tr><td colSpan={6} className="text-center text-ink-400 py-6">No students match.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Tile({ icon: Icon, label, value, tone }: { icon: typeof UserX; label: string; value: number; tone: "amber" | "rose" }) {
  return (
    <Card className="flex items-center gap-3">
      <div className={cn("size-11 rounded-xl grid place-items-center", tone === "amber" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-600")}>
        <Icon className="size-5" />
      </div>
      <div>
        <p className="text-[0.7rem] uppercase tracking-wider text-ink-400">{label}</p>
        <p className="font-display text-3xl text-ink-900 numeral leading-none mt-1">{value}</p>
      </div>
    </Card>
  );
}
