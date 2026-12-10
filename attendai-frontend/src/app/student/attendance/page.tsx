"use client";

/**
 * Student · Mark Attendance
 *
 * Flow for a live session:
 *   1. Classroom range  – live GPS vs the classroom geofence the teacher set
 *                         (e.g. 15 m). Being on campus is not enough.
 *   2. Verify           – live code or QR scan (per session mode)
 *   3. Face (optional)  – only if the teacher enabled face recognition
 *   4. Mark Attendance  – enabled only when every required step passes
 *
 * The server re-checks everything (geofence, fake-GPS heuristics, code/QR,
 * face, duplicates), so the client checks are for instant feedback only.
 */

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Radio, CheckCircle2, ArrowRight, ArrowLeft, Sparkles, AlertCircle, Loader2, Clock,
  ShieldCheck, MapPin, RefreshCw, QrCode, KeyRound, ScanFace, XCircle,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { WebcamCapture } from "@/components/webcam/WebcamCapture";
import { GeofencePanel } from "@/components/geo/GeofencePanel";
import { QrScanner, decodeQr } from "@/components/qr/QrScanner";
import { useActiveSessions, useMarkAttendance } from "@/lib/hooks";
import { useGeofence } from "@/lib/useGeofence";
import { UOH_CAMPUS, OUTSIDE_CLASSROOM_MESSAGE, type Fence } from "@/lib/campus";
import {
  api, ApiError, modeNeedsCode, modeNeedsFace, modeNeedsQr,
  type StudentSession, type CurrentChallenge, type MarkResult,
} from "@/lib/api";
import { cn } from "@/lib/cn";

/** The circle a student must be inside for this session (classroom, else campus). */
function fenceFor(s: StudentSession | null): Fence | null {
  if (!s) return null;
  if (s.classroomLatitude != null && s.classroomLongitude != null) {
    return {
      latitude: s.classroomLatitude, longitude: s.classroomLongitude,
      radiusMeters: s.classroomRadiusMeters ?? UOH_CAMPUS.defaultClassroomRadiusMeters,
      label: s.classroomName ?? "Classroom",
    };
  }
  if (s.requireLocation) {
    return { latitude: UOH_CAMPUS.latitude, longitude: UOH_CAMPUS.longitude, radiusMeters: UOH_CAMPUS.radiusMeters, label: UOH_CAMPUS.name };
  }
  return null;
}

export default function MarkAttendancePage() {
  const { data: sessions = [], isLoading, error, refetch, isFetching } = useActiveSessions();
  const markMut = useMarkAttendance();

  const [selected, setSelected] = useState<StudentSession | null>(null);
  const [challenge, setChallenge] = useState<CurrentChallenge | null>(null);
  const [challengeError, setChallengeError] = useState<string | null>(null);
  const [loadingChallenge, setLoadingChallenge] = useState(false);

  const [code, setCode] = useState("");
  const [qrToken, setQrToken] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [face, setFace] = useState<string | null>(null);
  const [result, setResult] = useState<MarkResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const mode = selected?.verificationMode;
  const needCode = modeNeedsCode(mode);
  const needQr = modeNeedsQr(mode);
  const needFace = modeNeedsFace(mode);

  // ---- Live geofence (only while the mark flow is open) ----
  const fence = useMemo(() => fenceFor(selected), [selected]);
  const geo = useGeofence(fence, !!selected && !!challenge && !!fence && !result);
  const geoOk = !fence || geo.status === "inside";

  // Countdown to the challenge expiry.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!challenge) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [challenge]);
  const secondsLeft = useMemo(() => {
    if (!challenge) return 0;
    return Math.max(0, Math.round((new Date(challenge.expiryTime).getTime() - now) / 1000));
  }, [challenge, now]);

  const join = async (s: StudentSession) => {
    setSelected(s);
    setChallenge(null); setChallengeError(null); setLoadingChallenge(true);
    setCode(""); setQrToken(null); setQrError(null); setFace(null); setResult(null); setSubmitError(null);
    try {
      setChallenge(await api.student.currentChallenge(s.id));
    } catch (e) {
      setChallengeError(e instanceof ApiError ? e.message : "No active challenge right now.");
    } finally {
      setLoadingChallenge(false);
    }
  };

  const back = () => { setSelected(null); setChallenge(null); setResult(null); };

  const onQr = useCallback((payload: string) => {
    const q = decodeQr(payload);
    if (!q || !selected || q.sessionId !== selected.id) {
      setQrError("This QR code is not for this session.");
      return;
    }
    if (challenge && q.challengeId !== challenge.challengeId) {
      setQrError("This QR code has expired — scan the latest one on the screen.");
      return;
    }
    setQrError(null);
    setQrToken(q.token);
  }, [selected, challenge]);

  // What still blocks the Mark button (shown as a checklist).
  const steps = [
    ...(fence ? [{ key: "geo", label: fence.radiusMeters < 200 ? "Inside classroom range" : "On campus", ok: geoOk, Icon: MapPin }] : []),
    ...(needCode ? [{ key: "code", label: "Live code entered", ok: code.trim().length >= 4, Icon: KeyRound }] : []),
    ...(needQr ? [{ key: "qr", label: "QR code scanned", ok: !!qrToken, Icon: QrCode }] : []),
    ...(needFace ? [{ key: "face", label: "Face captured", ok: !!face, Icon: ScanFace }] : []),
  ];
  const ready = steps.every((s) => s.ok) && secondsLeft > 0 && !markMut.isPending;

  const submit = () => {
    if (!selected || !challenge || !ready) return;
    setSubmitError(null);
    const r = geo.reading;
    markMut.mutate(
      {
        sessionId: selected.id,
        challengeId: challenge.challengeId,
        submittedCode: needCode ? code.trim() : undefined,
        qrToken: needQr ? qrToken ?? undefined : undefined,
        faceImage: needFace ? face ?? undefined : undefined,
        ...(fence && r ? { latitude: r.latitude, longitude: r.longitude, locationAccuracy: r.accuracy } : {}),
      },
      {
        onSuccess: (res) => setResult(res as MarkResult),
        onError: (e) => setSubmitError(e instanceof ApiError ? e.message : "Could not mark attendance."),
      }
    );
  };

  const buttonLabel =
    markMut.isPending ? "Verifying…"
    : secondsLeft === 0 ? "Challenge expired"
    : fence && geo.status === "outside" ? "Outside classroom range"
    : fence && geo.status !== "inside" ? "Waiting for location…"
    : "Mark Attendance";

  return (
    <>
      <PageHeader
        title="Mark Attendance"
        subtitle="Be inside your classroom, verify, and mark — it only works within the classroom range."
        icon={Radio}
        crumbs={[{ label: "Student", href: "/student" }, { label: "Mark Attendance" }]}
        action={!selected && !result ? (
          <Button variant="secondary" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Refresh
          </Button>
        ) : undefined}
      />

      {/* RESULT */}
      {result ? (
        <Card className="max-w-xl animate-scale-in">
          <div className="text-center py-6">
            <div className={cn("size-16 mx-auto rounded-full grid place-items-center mb-4 ring-4",
              result.status === "PRESENT" || result.status === "VERIFIED"
                ? "bg-brand-50 ring-brand-100/60"
                : "bg-amber-50 ring-amber-100/60")}>
              <CheckCircle2 className={cn("size-8",
                result.status === "PRESENT" || result.status === "VERIFIED" ? "text-brand-600" : "text-amber-600")} />
            </div>
            <Badge tone={result.status === "PRESENT" || result.status === "VERIFIED" ? "success" : "warning"} dot>
              {result.status}
            </Badge>
            <p className="font-display text-[1.8rem] leading-tight text-ink-900 mt-3">
              {result.message || "Attendance recorded."}
            </p>
            <div className="grid grid-cols-3 gap-2 mt-6 max-w-md mx-auto text-left">
              <ResultStat label="Distance" value={result.distanceMeters != null ? `${Math.round(result.distanceMeters)} m` : "—"} />
              <ResultStat label="Face match" value={result.faceConfidence != null ? `${Math.round(result.faceConfidence * 100)}%` : "—"} />
              <ResultStat label="Risk" value={`${result.riskScore} · ${result.riskLevel ?? "—"}`} />
            </div>
            <Button variant="secondary" className="mt-6" onClick={back}>Mark another session</Button>
          </div>
        </Card>
      ) : !selected ? (
        /* SESSION PICKER */
        error ? (
          <ErrorBox error={error as Error} onRetry={() => refetch()} />
        ) : isLoading ? (
          <LoadingBox />
        ) : sessions.length === 0 ? (
          <div className="glass rounded-2xl p-12 text-center">
            <Radio className="size-8 text-ink-300 mx-auto mb-2" />
            <p className="font-display text-xl text-ink-700">No live sessions</p>
            <p className="text-sm text-ink-400 mt-1">
              When a teacher starts a session for one of your enrolled courses, it&apos;ll show up here.
            </p>
            <Button variant="secondary" className="mt-4" onClick={() => refetch()}>Refresh</Button>
          </div>
        ) : (
          <div className="grid gap-3 max-w-2xl">
            {sessions.map((s, i) => (
              <Card key={s.id} className="flex flex-col sm:flex-row sm:items-center gap-4 animate-fade-up" style={{ animationDelay: `${i * 60}ms` }}>
                <div className="flex items-center gap-4 flex-1 min-w-0">
                  <div className="size-11 rounded-xl bg-brand-50 text-brand-700 grid place-items-center shrink-0">
                    <Radio className="size-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge tone="live" dot>Live</Badge>
                      <span className="text-[0.7rem] text-ink-400 numeral">{s.sessionCode}</span>
                    </div>
                    <p className="text-[0.95rem] text-ink-900 mt-0.5 truncate">
                      <span className="numeral font-medium">{s.courseCode}</span> — {s.courseName}
                    </p>
                    <p className="text-xs text-ink-400">{s.sectionName}{s.sessionTitle ? ` · ${s.sessionTitle}` : ""}</p>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {s.classroomLatitude != null ? (
                        <Chip icon={MapPin}>{s.classroomName ?? "Classroom"} · {s.classroomRadiusMeters ?? 15} m</Chip>
                      ) : s.requireLocation ? <Chip icon={MapPin}>On campus</Chip> : null}
                      {modeNeedsQr(s.verificationMode) ? <Chip icon={QrCode}>QR</Chip> : <Chip icon={KeyRound}>Code</Chip>}
                      {modeNeedsFace(s.verificationMode) ? <Chip icon={ScanFace}>Face</Chip> : null}
                    </div>
                  </div>
                </div>
                <Button onClick={() => join(s)} className="w-full sm:w-auto">Join <ArrowRight className="size-4" /></Button>
              </Card>
            ))}
          </div>
        )
      ) : (
        /* MARK FLOW */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start max-w-5xl">
          <div className="space-y-4">
            <Card>
              <button onClick={back} className="inline-flex items-center gap-1.5 text-xs text-ink-500 hover:text-ink-800 mb-3">
                <ArrowLeft className="size-3" /> Back to sessions
              </button>
              <CardHeader
                title={`${selected.courseCode} — ${selected.courseName}`}
                subtitle={`${selected.sectionName} · ${selected.sessionCode}`}
                right={challenge ? (
                  <span className={cn("inline-flex items-center gap-1 font-display text-xl numeral", secondsLeft <= 10 ? "text-rose-600 animate-pulse-soft" : "text-ink-900")}>
                    <Clock className="size-4 text-ink-400" />
                    {Math.floor(secondsLeft / 60)}:{(secondsLeft % 60).toString().padStart(2, "0")}
                  </span>
                ) : null}
              />

              {loadingChallenge ? (
                <div className="flex items-center gap-2 text-sm text-ink-400 py-6"><Loader2 className="size-4 animate-spin" /> Checking for an open challenge…</div>
              ) : challengeError ? (
                <div className="p-4 rounded-xl bg-amber-50/70 ring-1 ring-amber-200/60 text-sm text-amber-900">
                  <AlertCircle className="inline size-4 mr-1" /> {challengeError}
                  <div className="mt-3"><Button variant="secondary" size="sm" onClick={() => join(selected)}>Retry</Button></div>
                </div>
              ) : challenge && fence ? (
                <>
                  <p className="text-[0.7rem] uppercase tracking-wider text-brand-700 font-medium mb-2">Step 1 · Classroom range</p>
                  <GeofencePanel fence={fence} state={geo} onRetry={geo.restart} />
                </>
              ) : challenge ? (
                <p className="text-sm text-ink-500">This session does not check location.</p>
              ) : null}
            </Card>

            {challenge && (needCode || needQr) ? (
              <Card>
                <p className="text-[0.7rem] uppercase tracking-wider text-brand-700 font-medium mb-2">
                  Step 2 · {needQr ? "Scan QR code" : "Enter live code"}
                </p>
                {needQr ? (
                  <>
                    <QrScanner onResult={onQr} done={!!qrToken} />
                    {qrError ? <p className="mt-2 text-xs text-rose-700"><XCircle className="inline size-3.5 mr-1" />{qrError}</p> : null}
                  </>
                ) : (
                  <>
                    <Input
                      label="Live Code"
                      placeholder="ABCDEF"
                      value={code}
                      onChange={(e) => setCode(e.target.value.toUpperCase())}
                      maxLength={12}
                      className="font-mono text-lg tracking-[0.25em] text-center"
                    />
                    <p className="text-xs text-ink-400 mt-2">Type the code your teacher is displaying.</p>
                  </>
                )}
              </Card>
            ) : null}
          </div>

          {challenge ? (
            <Card className="lg:sticky lg:top-6">
              {needFace ? (
                <>
                  <p className="text-[0.7rem] uppercase tracking-wider text-brand-700 font-medium mb-2">Step 3 · Face verification</p>
                  <WebcamCapture onCapture={setFace} onClear={() => setFace(null)} captureLabel="Capture face" />
                </>
              ) : (
                <CardHeader title="Ready to mark" subtitle="Face verification is not required for this session." />
              )}

              {/* Checklist */}
              <ul className="mt-4 space-y-1.5">
                {steps.map((s) => (
                  <li key={s.key} className={cn("flex items-center gap-2 text-sm", s.ok ? "text-brand-700" : "text-ink-400")}>
                    {s.ok ? <CheckCircle2 className="size-4" /> : <s.Icon className="size-4" />} {s.label}
                  </li>
                ))}
              </ul>

              {fence && geo.status === "outside" ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-rose-50 ring-1 ring-rose-200 px-3 py-2.5 text-sm text-rose-800 animate-fade-up" role="alert">
                  <XCircle className="size-4 mt-0.5 shrink-0" /> {OUTSIDE_CLASSROOM_MESSAGE}
                </div>
              ) : null}
              {submitError ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-rose-50 ring-1 ring-rose-200 px-3 py-2.5 text-sm text-rose-800" role="alert">
                  <AlertCircle className="size-4 mt-0.5 shrink-0" /> {submitError}
                </div>
              ) : null}

              <Button size="lg" className="w-full mt-4" disabled={!ready} onClick={submit}>
                {markMut.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                {buttonLabel}
              </Button>
              <div className="mt-3 flex items-center gap-2 text-[0.7rem] text-ink-400">
                <ShieldCheck className="size-3.5" /> Location, code/QR{needFace ? " and face" : ""} are re-verified on the server.
                {needFace ? <a href="/student/face" className="text-brand-700 hover:underline ml-auto">Face profile</a> : null}
              </div>
            </Card>
          ) : null}
        </div>
      )}
    </>
  );
}

function Chip({ icon: Icon, children }: { icon: typeof MapPin; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-brand-50/80 px-1.5 py-0.5 text-[0.65rem] text-brand-800 ring-1 ring-brand-100">
      <Icon className="size-3" /> {children}
    </span>
  );
}

function ResultStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-2.5 rounded-xl bg-brand-50/60 ring-1 ring-brand-100/60">
      <p className="text-[0.6rem] uppercase tracking-wider text-brand-600">{label}</p>
      <p className="font-medium text-sm text-ink-900 mt-0.5 numeral">{value}</p>
    </div>
  );
}

function LoadingBox() {
  return (
    <div className="glass rounded-2xl p-12 text-center">
      <Loader2 className="size-6 text-brand-600 animate-spin mx-auto mb-2" />
      <p className="text-sm text-ink-500">Loading sessions…</p>
    </div>
  );
}

function ErrorBox({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="glass rounded-2xl p-12 text-center">
      <AlertCircle className="size-7 text-accent-rose mx-auto mb-2" />
      <p className="font-display text-xl text-ink-900">Couldn&apos;t load sessions</p>
      <p className="text-sm text-ink-500 mt-1 mb-4">{error.message}</p>
      <Button variant="secondary" onClick={onRetry}>Try again</Button>
    </div>
  );
}
