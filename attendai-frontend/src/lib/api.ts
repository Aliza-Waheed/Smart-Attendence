/**
 * Typed API client. Two modes:
 *   - Real backend: NEXT_PUBLIC_MOCK=false (or unset) — hits /api/backend/*
 *   - Mock:         NEXT_PUBLIC_MOCK=true  — returns canned data from lib/mockData
 *
 * Real-mode flow:
 *   - Reads access token from localStorage (set by the auth store).
 *   - On 401, tries the refresh endpoint once and retries the original
 *     request; if refresh fails, dispatches an `attendai:logout` event so
 *     the auth store can clear and redirect to /login.
 */

import type {
  ApiResponse, LoginResponse, User, Announcement, NewAnnouncement,
} from "@/types/api";
import * as mock from "@/lib/mockData";
import {
  UOH_CAMPUS, type CampusInfo, haversineMeters, allowedDistance, OUTSIDE_CLASSROOM_MESSAGE,
} from "@/lib/campus";
import { useAuthStore } from "@/store/authStore";

const MOCK = process.env.NEXT_PUBLIC_MOCK === "true";
const BASE = "/api/backend";

export const isMock = MOCK;

/** Live counters payload — matches SessionEventPublisher.LiveCounters on the backend. */
export interface LiveCounters {
  present: number;
  absent: number;
  late: number;
  suspicious: number;
  pendingReview: number;
  total: number;
}

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

/** The current user's own profile, mirroring the backend MeDto. */
export interface MeProfile {
  id: number;
  fullName: string;
  email: string;
  role: "ADMIN" | "TEACHER" | "STUDENT";
  status: string;
  bio?: string | null;
  avatar?: string | null;
  // Role-specific; null when not applicable.
  registrationNumber?: string | null;
  employeeId?: string | null;
  department?: string | null;
  designation?: string | null;
  semester?: number | null;
  section?: string | null;
}

export interface ProfilePatch {
  fullName: string;
  bio?: string;
  avatar?: string;
}

/** A course+section pair the teacher is assigned to teach (from /teacher/courses). */
export interface TeacherCourseOption {
  assignmentId: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  sectionId: number;
  sectionName: string;
}

/** A teacher's attendance session (backend SessionDto). */
export interface TeacherSession {
  id: number;
  sessionCode: string;
  courseId: number;
  courseCode: string;
  courseName: string;
  sectionId: number;
  sectionName: string;
  sessionTitle?: string | null;
  status: string;
  startTime?: string | null;
  endTime?: string | null;
  requireLocation?: boolean;
  verificationMode?: VerificationMode;
  classroomName?: string | null;
  classroomLatitude?: number | null;
  classroomLongitude?: number | null;
  classroomRadiusMeters?: number | null;
}

/**
 * Which checks a session requires (backend VerificationMode). Face recognition
 * and QR are optional per session — the teacher picks when creating it.
 */
export type VerificationMode = "CODE_ONLY" | "QR_ONLY" | "CODE_FACE" | "QR_FACE" | "QR_FACE_DEVICE";
export const modeNeedsCode = (m?: VerificationMode) => m === "CODE_ONLY" || m === "CODE_FACE" || m === undefined;
export const modeNeedsQr = (m?: VerificationMode) => m === "QR_ONLY" || m === "QR_FACE" || m === "QR_FACE_DEVICE";
export const modeNeedsFace = (m?: VerificationMode) => m === "CODE_FACE" || m === "QR_FACE" || m === "QR_FACE_DEVICE" || m === undefined;

/** Fields a teacher sends to create a session (backend CreateSessionRequest). */
export interface CreateSessionBody {
  courseId: number;
  sectionId: number;
  sessionTitle?: string;
  requireLocation?: boolean;
  verificationMode?: VerificationMode;
  classroomName?: string;
  classroomLatitude?: number;
  classroomLongitude?: number;
  classroomRadiusMeters?: number;
}

/** A challenge as the teacher sees it — includes the visible code to display. */
export interface ChallengeInfo {
  challengeId: number;
  sessionId: number;
  challengeCode: string;
  qrToken?: string;
  challengeType: string;
  startTime?: string;
  expiryTime: string;
  durationSeconds: number;
}

export interface StartResult { session: TeacherSession; challenge: ChallengeInfo; }

/** A student in one of the teacher's classes (backend TeacherStudentRow). */
export interface TeacherStudentRow {
  studentId: number;
  fullName: string;
  email: string;
  registrationNumber?: string | null;
  courseCode: string;
  courseName: string;
  sectionName: string;
}

/** A proxy alert on one of the teacher's sessions (backend TeacherAlertRow). */
export interface TeacherAlertRow {
  id: number;
  studentId: number;
  sessionId?: number | null;
  alertType: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  description: string;
  riskScore: number;
  status: string;
  createdAt: string;
}

/** Per-class analytics row + the overall summary (backend Analytics). */
export interface TeacherCourseStat {
  courseCode: string;
  courseName: string;
  sectionName: string;
  students: number;
  sessions: number;
  present: number;
  total: number;
  attendancePct: number;
}
export interface TeacherAnalytics {
  totalCourses: number;
  totalStudents: number;
  totalSessions: number;
  activeSessions: number;
  overallAttendancePct: number;
  perClass: TeacherCourseStat[];
}

/** A class the student is enrolled in (backend CourseSummary). */
export interface StudentCourseSummary {
  enrollmentId: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  sectionId: number;
  sectionName: string;
}

/** A class the student can self-enroll in (backend AvailableClass). */
export interface AvailableClass {
  courseId: number;
  courseCode: string;
  courseName: string;
  sectionId: number;
  sectionName: string;
  teacherName: string;
  enrolled: boolean;
}

/** Attendance percentages (backend PercentageResult). */
export interface PercentageResult {
  overall: number;
  perCourse: { courseCode: string; courseName: string; percentage: number; present: number; total: number }[];
}

/** An active attendance session a student is enrolled in (backend SessionDto). */
export interface StudentSession {
  id: number;
  sessionCode: string;
  courseId: number;
  courseCode: string;
  courseName: string;
  sectionId: number;
  sectionName: string;
  sessionTitle?: string | null;
  status: string;
  startTime?: string | null;
  requireLocation?: boolean;
  verificationMode?: VerificationMode;
  classroomName?: string | null;
  classroomLatitude?: number | null;
  classroomLongitude?: number | null;
  classroomRadiusMeters?: number | null;
}

/** An in-app notification (backend NotificationDto). */
export interface AppNotification {
  id: number;
  type: "ATTENDANCE_MARKED" | "LATE" | "ABSENT" | "LOW_ATTENDANCE" | "SESSION_LIVE" | "FLAGGED" | "INFO" | string;
  title: string;
  message: string;
  link?: string | null;
  read: boolean;
  createdAt: string;
}

/** Late / absent report (backend TeacherInsightsModule.LateAbsentReport). */
export interface LateAbsentRow {
  studentId: number;
  fullName: string;
  registrationNumber?: string | null;
  courseCode: string;
  courseName: string;
  sectionName: string;
  sessions: number;
  present: number;
  late: number;
  absent: number;
  flagged: number;
  attendancePct: number;
}
export interface LateAbsentEvent {
  studentId: number;
  fullName: string;
  courseCode: string;
  sectionName: string;
  sessionTitle?: string | null;
  status: "LATE" | "ABSENT" | string;
  markedAt: string;
}
export interface LateAbsentReport {
  totalLate: number;
  totalAbsent: number;
  rows: LateAbsentRow[];
  recent: LateAbsentEvent[];
}

/** The currently-open challenge for a session (code intentionally omitted). */
export interface CurrentChallenge {
  challengeId: number;
  sessionId: number;
  challengeType: string;
  expiryTime: string;
  durationSeconds: number;
}

/** Result of a mark-attendance attempt (backend MarkAttendanceResponse). */
export interface MarkResult {
  recordId: number;
  status: string;
  riskScore: number;
  riskLevel: string;
  faceConfidence?: number | null;
  factors?: string[];
  markedAt?: string;
  message?: string;
  /** Distance from the classroom centre (m) when the session is geo-fenced. */
  distanceMeters?: number | null;
}

/** A trusted device, mirroring the backend DeviceDto. */
export interface DeviceDto {
  id: number;
  studentId: number;
  studentName: string;
  deviceName: string;
  browserInfo: string;
  ipAddress: string;
  trusted: boolean;
  blocked: boolean;
  lastUsedAt?: string | null;
  createdAt?: string | null;
}

/** A proxy alert, mirroring the backend AlertDto. */
export interface ProxyAlertDto {
  id: number;
  studentId: number;
  sessionId?: number | null;
  challengeId?: number | null;
  alertType: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  description: string;
  riskScore: number;
  status: "OPEN" | "RESOLVED" | "DISMISSED" | string;
  createdAt: string;
}

/** A teacher↔course↔section assignment, mirroring the backend AssignmentDto. */
export interface AssignmentDto {
  id: number;
  teacherId: number;
  teacherName: string;
  courseId: number;
  courseCode: string;
  courseName: string;
  sectionId: number;
  sectionName: string;
}

/** A student on a section roster (backend SectionStudent). */
export interface SectionStudent {
  id: number;
  fullName: string;
  registrationNumber?: string | null;
  email: string;
  status?: string | null;
}

/** A subject taught in a section, with its teacher (backend SectionSubject). */
export interface SectionSubject {
  assignmentId: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  creditHours?: number | null;
  teacherId: number;
  teacherName: string;
}

/** Full section drill-down (backend SectionDetailDto). */
export interface SectionDetail {
  id: number;
  sectionName: string;
  semester?: number | null;
  department?: string | null;
  batchId?: number | null;
  batchName?: string | null;
  studentsCount: number;
  subjectsCount: number;
  students: SectionStudent[];
  subjects: SectionSubject[];
}

/** Fields the admin can change on a section. */
export interface SectionPatch {
  sectionName?: string;
  semester?: number;
  department?: string;
  batchId?: number | null;
}

/** A section inside a batch's semester breakdown (backend BatchSectionDto). */
export interface BatchSection {
  id: number;
  sectionName: string;
  semester?: number | null;
  department?: string | null;
  studentsCount: number;
}

/** One semester's worth of sections within a batch (backend SemesterGroup). */
export interface BatchSemesterGroup {
  semester: number;
  sections: BatchSection[];
}

/** Full batch drill-down (backend BatchDetailDto). */
export interface BatchDetail {
  id: number;
  name: string;
  program?: string | null;
  department?: string | null;
  startYear?: number | null;
  totalSemesters: number;
  advisor?: string | null;
  sectionsCount: number;
  studentsCount: number;
  semesters: BatchSemesterGroup[];
}

// ============================================================
// Request wrapper with 401 → refresh → retry
// ============================================================

function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("attendai.accessToken");
}

function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("attendai.auth");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.state?.refreshToken ?? null;
  } catch {
    return null;
  }
}

function setAccessToken(token: string) {
  if (typeof window !== "undefined") {
    localStorage.setItem("attendai.accessToken", token);
  }
}

function emitLogout() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("attendai:logout"));
  }
}

async function rawRequest<T>(
  path: string,
  init: RequestInit = {},
  accessToken?: string | null,
): Promise<T> {
  const token = accessToken ?? getAccessToken();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  let json: ApiResponse<T>;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError("PARSE", "Server returned non-JSON response", res.status);
  }
  if (!res.ok || !json.success) {
    throw new ApiError(
      json.error?.code ?? "UNKNOWN",
      json.error?.message ?? `Request failed (${res.status})`,
      res.status,
    );
  }
  return json.data as T;
}

let refreshInFlight: Promise<string | null> | null = null;

async function tryRefresh(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;          // collapse concurrent refreshes
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  refreshInFlight = (async () => {
    try {
      const data = await rawRequest<{ accessToken: string; refreshToken: string }>(
        "/auth/refresh-token",
        { method: "POST", body: JSON.stringify({ refreshToken }) },
        null,                                              // don't attach the (expired) access token
      );
      setAccessToken(data.accessToken);
      // The backend rotates refresh tokens (old one is revoked), so we MUST
      // persist the new pair — otherwise the next refresh reuses a revoked
      // token and fails.
      try {
        useAuthStore.setState({ accessToken: data.accessToken, refreshToken: data.refreshToken });
      } catch { /* store not ready (SSR) — localStorage access token is enough for this tab */ }
      return data.accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  try {
    return await rawRequest<T>(path, init);
  } catch (err) {
    // An expired access token surfaces as 401 normally, but because Spring
    // falls back to an anonymous principal it often comes back as 403
    // ("Access denied"). Try a token refresh + one retry for both, so an
    // expired session self-heals instead of stranding the user.
    if (err instanceof ApiError && (err.status === 401 || err.status === 403) && !path.startsWith("/auth/")) {
      const newToken = await tryRefresh();
      if (newToken) {
        return rawRequest<T>(path, init, newToken);
      }
      // Refresh failed: a 401 means the session is truly gone — log out.
      // A 403 with no refresh available is a genuine authorization error.
      if (err.status === 401) emitLogout();
    }
    throw err;
  }
}

// Spring Data's Page<T> wraps results as { content, totalElements, ... }.
// Components consume plain arrays, so unwrap transparently — and tolerate
// either shape so endpoints that return List<T> still work.
export async function requestList<T>(path: string, init: RequestInit = {}): Promise<T[]> {
  const raw = await request<unknown>(path, init);
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === "object" && Array.isArray((raw as { content?: unknown }).content)) {
    return (raw as { content: T[] }).content;
  }
  return [];
}

// ============================================================
// File download helper (used by the report endpoints)
// ============================================================

export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(`${BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    let msg = `Server returned ${res.status}`;
    try { msg = (await res.json())?.error?.message || msg; } catch {}
    throw new ApiError("DOWNLOAD", msg, res.status);
  }
  const blob = await res.blob();
  const dispo = res.headers.get("Content-Disposition") || "";
  const filename = /filename="([^"]+)"/.exec(dispo)?.[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ============================================================
// MOCK helpers
// ============================================================

/** Demo classroom used by mock sessions (≈ 40 m from the campus pin). */
const MOCK_CLASSROOM = {
  classroomName: "CS Block — Room 101",
  classroomLatitude: UOH_CAMPUS.latitude + 0.00028,
  classroomLongitude: UOH_CAMPUS.longitude + 0.00031,
  classroomRadiusMeters: 15,
};
const withMockClassroom = <T extends { id: number; status?: string }>(s: T) => ({
  ...s,
  sectionName: (s as unknown as { section?: string }).section ?? "BCS-7A",
  courseId: 1, sectionId: 1,
  // Scheduled demo sessions use QR + face so the QR flow can be tried in mock mode.
  verificationMode: (s.status === "SCHEDULED" ? "QR_FACE" : "CODE_FACE") as VerificationMode,
  requireLocation: true,
  ...MOCK_CLASSROOM,
});

const MOCK_NOTIFICATIONS: AppNotification[] = [
  { id: 1, type: "SESSION_LIVE", title: "CS201 is live — mark your attendance", message: "Artificial Intelligence in CS Block — Room 101: attendance is open now. You must be inside the classroom to mark it.", link: "/student/attendance", read: false, createdAt: new Date(Date.now() - 4 * 60_000).toISOString() },
  { id: 2, type: "ABSENT", title: "Marked ABSENT: CS205", message: "You did not mark attendance for CS205 — Data Structures, so you have been marked ABSENT.", link: "/student/history", read: false, createdAt: new Date(Date.now() - 26 * 3600_000).toISOString() },
  { id: 3, type: "LATE", title: "Marked LATE: CS101", message: "You marked attendance more than 10 minutes after CS101 — Programming Basics started, so it was recorded as LATE.", link: "/student/history", read: true, createdAt: new Date(Date.now() - 3 * 86400_000).toISOString() },
  { id: 4, type: "ATTENDANCE_MARKED", title: "Attendance marked: CS301", message: "You were marked PRESENT in CS301 — Database Systems.", link: "/student/history", read: true, createdAt: new Date(Date.now() - 4 * 86400_000).toISOString() },
];

const MOCK_LATE_ABSENT: LateAbsentReport = {
  totalLate: 9, totalAbsent: 14,
  rows: [
    { studentId: 11, fullName: "Ayesha Khan", registrationNumber: "UOH-CS-21-014", courseCode: "CS201", courseName: "Artificial Intelligence", sectionName: "BCS-7A", sessions: 12, present: 6, late: 2, absent: 4, flagged: 0, attendancePct: 66.7 },
    { studentId: 12, fullName: "Hamza Ali", registrationNumber: "UOH-CS-21-022", courseCode: "CS201", courseName: "Artificial Intelligence", sectionName: "BCS-7A", sessions: 12, present: 7, late: 3, absent: 2, flagged: 0, attendancePct: 83.3 },
    { studentId: 13, fullName: "Fatima Noor", registrationNumber: "UOH-CS-21-031", courseCode: "CS205", courseName: "Data Structures", sectionName: "BCS-7A", sessions: 10, present: 6, late: 1, absent: 3, flagged: 0, attendancePct: 70.0 },
    { studentId: 14, fullName: "Usman Tariq", registrationNumber: "UOH-CS-21-040", courseCode: "CS205", courseName: "Data Structures", sectionName: "BCS-7A", sessions: 10, present: 7, late: 2, absent: 1, flagged: 0, attendancePct: 90.0 },
    { studentId: 15, fullName: "Zainab Riaz", registrationNumber: "UOH-CS-21-047", courseCode: "CS201", courseName: "Artificial Intelligence", sectionName: "BCS-7A", sessions: 12, present: 9, late: 1, absent: 2, flagged: 0, attendancePct: 83.3 },
  ],
  recent: [
    { studentId: 11, fullName: "Ayesha Khan", courseCode: "CS201", sectionName: "BCS-7A", sessionTitle: "Week 12 Lecture", status: "ABSENT", markedAt: new Date(Date.now() - 2 * 3600_000).toISOString() },
    { studentId: 12, fullName: "Hamza Ali", courseCode: "CS201", sectionName: "BCS-7A", sessionTitle: "Week 12 Lecture", status: "LATE", markedAt: new Date(Date.now() - 2.2 * 3600_000).toISOString() },
    { studentId: 13, fullName: "Fatima Noor", courseCode: "CS205", sectionName: "BCS-7A", sessionTitle: "Lab 6", status: "ABSENT", markedAt: new Date(Date.now() - 26 * 3600_000).toISOString() },
  ],
};

/**
 * Mock-mode mark: applies the same classroom geofence rule as the backend so
 * the demo behaves realistically (outside the 15 m room -> exact spec error).
 */
async function mockMark(body: { latitude?: number; longitude?: number; locationAccuracy?: number }): Promise<MarkResult> {
  let distanceMeters: number | null = null;
  if (body.latitude != null && body.longitude != null) {
    const fence = {
      latitude: MOCK_CLASSROOM.classroomLatitude,
      longitude: MOCK_CLASSROOM.classroomLongitude,
      radiusMeters: MOCK_CLASSROOM.classroomRadiusMeters,
    };
    distanceMeters = haversineMeters({ latitude: body.latitude, longitude: body.longitude }, fence);
    if (distanceMeters > allowedDistance(fence, body.locationAccuracy ?? 0)) {
      await delay(null);
      throw new ApiError("ATT_OUTSIDE_CLASSROOM", OUTSIDE_CLASSROOM_MESSAGE, 422);
    }
  }
  return delay({
    recordId: Math.floor(Math.random() * 10000),
    status: "PRESENT",
    riskScore: 12,
    riskLevel: "LOW",
    faceConfidence: 0.94,
    factors: [],
    message: "Attendance marked.",
    distanceMeters: distanceMeters != null ? Math.round(distanceMeters * 10) / 10 : null,
  });
}

const delay = <T>(value: T, ms = 250): Promise<T> =>
  new Promise(r => setTimeout(() => r(value), ms));

const MOCK_USERS: Record<string, { user: User; password: string }> = {
  "admin@attendai.local": {
    user: { id: 1, fullName: "System Administrator", email: "admin@attendai.local", role: "ADMIN", status: "ACTIVE" },
    password: "Admin@12345",
  },
  "sarah.johnson@inst.edu": {
    user: { id: 2, fullName: "Dr. Sarah Johnson", email: "sarah.johnson@inst.edu", role: "TEACHER", status: "ACTIVE" },
    password: "Teacher@123",
  },
  "aarav.sharma@inst.edu": {
    user: { id: 3, fullName: "Aarav Sharma", email: "aarav.sharma@inst.edu", role: "STUDENT", status: "ACTIVE" },
    password: "Student@123",
  },
};

/** Demo credential hints surfaced on the login screen when in mock mode. */
export const MOCK_HINTS = [
  { role: "Admin",   email: "admin@attendai.local",     password: "Admin@12345" },
  { role: "Teacher", email: "sarah.johnson@inst.edu",   password: "Teacher@123" },
  { role: "Student", email: "aarav.sharma@inst.edu",    password: "Student@123" },
];

const MOCK_ANNOUNCEMENTS: Announcement[] = [
  { id: 1, title: "Mid-term attendance audit this Friday", body: "All students must ensure their face profile is registered before Friday. Sessions flagged with low confidence will require an in-person review.", audience: "ALL", pinned: true, authorId: 1, authorName: "Tayyab Admin", authorRole: "ADMIN", createdAt: new Date(Date.now() - 3600_000).toISOString() },
  { id: 2, title: "AI lab rescheduled to 2 PM", body: "Tomorrow's Artificial Intelligence lab (CS201) is moved to 2 PM in Lab B. The attendance session will open 5 minutes before class.", audience: "STUDENTS", pinned: false, authorId: 21, authorName: "Dr. Sarah Johnson", authorRole: "TEACHER", createdAt: new Date(Date.now() - 26 * 3600_000).toISOString() },
  { id: 3, title: "Faculty: new geofence radius live", body: "The campus geofence is now active for location-required sessions. Toggle 'Require location' when starting a session to enable it.", audience: "TEACHERS", pinned: false, authorId: 1, authorName: "Tayyab Admin", authorRole: "ADMIN", createdAt: new Date(Date.now() - 3 * 24 * 3600_000).toISOString() },
];

/** Build a plausible section drill-down from the static mock tables. */
function mockSectionDetail(id: number): SectionDetail {
  const sec = mock.SECTIONS.find(s => s.id === id) ?? mock.SECTIONS[0];
  const students: SectionStudent[] = mock.STUDENTS
    .filter(s => s.section === sec.sectionName)
    .map(s => ({ id: s.id, fullName: s.fullName, registrationNumber: s.registrationNumber, email: s.email, status: s.status }));
  const subjects: SectionSubject[] = mock.COURSES
    .filter(c => c.department === sec.department)
    .slice(0, sec.subjectsCount ?? 4)
    .map((c, i) => ({
      assignmentId: i + 1, courseId: c.id, courseCode: c.courseCode, courseName: c.courseName,
      creditHours: c.creditHours, teacherId: 21 + (i % 3),
      teacherName: mock.TEACHERS[i % mock.TEACHERS.length].fullName,
    }));
  return {
    id: sec.id, sectionName: sec.sectionName, semester: sec.semester, department: sec.department,
    batchId: sec.batchId ?? null, batchName: sec.batchName ?? null,
    studentsCount: students.length, subjectsCount: subjects.length, students, subjects,
  };
}

/** Build a plausible batch drill-down (sections grouped by semester). */
function mockBatchDetail(id: number): BatchDetail {
  const b = mock.BATCHES.find(x => x.id === id) ?? mock.BATCHES[0];
  const sections = mock.SECTIONS.filter(s => s.batchId === b.id);
  const semesters: BatchSemesterGroup[] = [];
  for (let sem = 1; sem <= b.totalSemesters; sem++) {
    semesters.push({
      semester: sem,
      sections: sections.filter(s => s.semester === sem).map(s => ({
        id: s.id, sectionName: s.sectionName, semester: s.semester, department: s.department, studentsCount: s.studentsCount,
      })),
    });
  }
  return {
    id: b.id, name: b.name, program: b.program, department: b.department, startYear: b.startYear,
    totalSemesters: b.totalSemesters, advisor: b.advisor,
    sectionsCount: sections.length,
    studentsCount: sections.reduce((sum, s) => sum + s.studentsCount, 0),
    semesters,
  };
}

// ============================================================
// Public API namespaces
// ============================================================

export const api = {
  // ----- AUTH -----
  auth: {
    async login(email: string, password: string): Promise<LoginResponse> {
      if (MOCK) {
        await delay(null, 350);
        const found = MOCK_USERS[email.toLowerCase()];
        if (!found || found.password !== password) {
          throw new ApiError("AUTH_001", "Invalid email or password", 401);
        }
        return {
          accessToken: "mock-access-" + Date.now(),
          refreshToken: "mock-refresh-" + Date.now(),
          expiresInSeconds: 900,
          user: found.user,
        };
      }
      return request<LoginResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
    },

    async logout(refreshToken: string): Promise<void> {
      if (MOCK) return;
      await request("/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
      });
    },

    async register(body: {
      fullName: string; email: string; password: string;
      registrationNumber: string; department?: string; semester?: number;
    }): Promise<void> {
      if (MOCK) { await delay(null, 400); return; }
      await request<void>("/auth/register", { method: "POST", body: JSON.stringify(body) });
    },

    async forgotPassword(email: string): Promise<void> {
      if (MOCK) { await delay(null, 350); return; }
      await request("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
    },

    async resetPassword(token: string, newPassword: string): Promise<void> {
      if (MOCK) { await delay(null, 350); return; }
      await request("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, newPassword }),
      });
    },
  },

  // ----- CURRENT USER (self-service) -----
  me: {
    profile: () => MOCK
      ? delay({ id: 1, fullName: "Demo User", email: "demo@attendai.local", role: "ADMIN", status: "ACTIVE" } as MeProfile)
      : request<MeProfile>("/me"),

    updateProfile: (patch: ProfilePatch) => MOCK
      ? delay({ id: 1, email: "demo@attendai.local", role: "ADMIN", status: "ACTIVE", ...patch } as MeProfile)
      : request<MeProfile>("/me", { method: "PUT", body: JSON.stringify(patch) }),

    changePassword: (currentPassword: string, newPassword: string) => MOCK
      ? delay(undefined)
      : request<void>("/me/change-password", {
          method: "POST",
          body: JSON.stringify({ currentPassword, newPassword }),
        }),
  },

  // ----- ADMIN -----
  admin: {
    dashboard: () => MOCK
      ? delay({
          totalStudents: 1242, totalTeachers: 86, totalCourses: 64,
          activeSessionsNow: 7, totalSessionsToday: 24,
          overallAttendance: 92.9, openProxyAlerts: 5,
        })
      : request<unknown>("/admin/dashboard"),

    listStudents: () => MOCK
      ? delay(mock.STUDENTS)
      : requestList<mock.StudentRow>("/admin/students"),

    listPendingStudents: () => MOCK
      ? delay([] as mock.StudentRow[])
      : requestList<mock.StudentRow>("/admin/students/pending"),

    createStudent: (body: Partial<mock.StudentRow> & { password?: string }) => MOCK
      ? delay({ ...body, id: Math.floor(Math.random() * 10000), status: "ACTIVE" } as mock.StudentRow)
      : request<mock.StudentRow>("/admin/students", { method: "POST", body: JSON.stringify(body) }),

    updateStudent: (id: number, body: Partial<mock.StudentRow>) => MOCK
      ? delay({ ...body, id } as mock.StudentRow)
      : request<mock.StudentRow>(`/admin/students/${id}`, { method: "PUT", body: JSON.stringify(body) }),

    deactivateStudent: (id: number) => MOCK
      ? delay({ id, status: "INACTIVE" } as Partial<mock.StudentRow>)
      : request<void>(`/admin/students/${id}`, { method: "DELETE" }),

    listTeachers: () => MOCK
      ? delay(mock.TEACHERS)
      : requestList<mock.TeacherRow>("/admin/teachers"),

    createTeacher: (body: Partial<mock.TeacherRow> & { password?: string }) => MOCK
      ? delay({ ...body, id: Math.floor(Math.random() * 10000), status: "ACTIVE" } as mock.TeacherRow)
      : request<mock.TeacherRow>("/admin/teachers", { method: "POST", body: JSON.stringify(body) }),

    updateTeacher: (id: number, body: Partial<mock.TeacherRow>) => MOCK
      ? delay({ ...body, id } as mock.TeacherRow)
      : request<mock.TeacherRow>(`/admin/teachers/${id}`, { method: "PUT", body: JSON.stringify(body) }),

    deactivateTeacher: (id: number) => MOCK
      ? delay({ id, status: "INACTIVE" } as Partial<mock.TeacherRow>)
      : request<void>(`/admin/teachers/${id}`, { method: "DELETE" }),

    listCourses: () => MOCK
      ? delay(mock.COURSES)
      : requestList<mock.CourseRow>("/admin/courses"),

    createCourse: (body: Partial<mock.CourseRow>) => MOCK
      ? delay({ ...body, id: Math.floor(Math.random() * 10000) } as mock.CourseRow)
      : request<mock.CourseRow>("/admin/courses", { method: "POST", body: JSON.stringify(body) }),

    updateCourse: (id: number, body: Partial<mock.CourseRow>) => MOCK
      ? delay({ ...body, id } as mock.CourseRow)
      : request<mock.CourseRow>(`/admin/courses/${id}`, { method: "PUT", body: JSON.stringify(body) }),

    deleteCourse: (id: number) => MOCK
      ? delay({ id })
      : request<void>(`/admin/courses/${id}`, { method: "DELETE" }),

    listSections: () => MOCK
      ? delay(mock.SECTIONS)
      : requestList<mock.SectionRow>("/admin/sections"),

    createSection: (body: Partial<mock.SectionRow>) => MOCK
      ? delay({ ...body, id: Math.floor(Math.random() * 10000) } as mock.SectionRow)
      : request<mock.SectionRow>("/admin/sections", { method: "POST", body: JSON.stringify(body) }),

    updateSection: (id: number, body: SectionPatch) => MOCK
      ? delay({ ...body, id } as unknown as mock.SectionRow)
      : request<mock.SectionRow>(`/admin/sections/${id}`, { method: "PUT", body: JSON.stringify(body) }),

    deleteSection: (id: number) => MOCK
      ? delay({ id })
      : request<void>(`/admin/sections/${id}`, { method: "DELETE" }),

    sectionDetail: (id: number): Promise<SectionDetail> => MOCK
      ? delay(mockSectionDetail(id))
      : request<SectionDetail>(`/admin/sections/${id}/detail`),

    // ----- Batches (cohorts spanning semesters 1..8) -----
    listBatches: () => MOCK
      ? delay(mock.BATCHES)
      : requestList<mock.BatchRow>("/admin/batches"),

    batchDetail: (id: number): Promise<BatchDetail> => MOCK
      ? delay(mockBatchDetail(id))
      : request<BatchDetail>(`/admin/batches/${id}`),

    createBatch: (body: Partial<mock.BatchRow>) => MOCK
      ? delay({ ...body, id: Math.floor(Math.random() * 10000), sectionsCount: 0, studentsCount: 0 } as mock.BatchRow)
      : request<mock.BatchRow>("/admin/batches", { method: "POST", body: JSON.stringify(body) }),

    updateBatch: (id: number, body: Partial<mock.BatchRow>) => MOCK
      ? delay({ ...body, id } as mock.BatchRow)
      : request<mock.BatchRow>(`/admin/batches/${id}`, { method: "PUT", body: JSON.stringify(body) }),

    deleteBatch: (id: number) => MOCK
      ? delay({ id })
      : request<void>(`/admin/batches/${id}`, { method: "DELETE" }),

    attachSectionToBatch: (batchId: number, sectionId: number) => MOCK
      ? delay(undefined)
      : request<void>(`/admin/batches/${batchId}/sections/${sectionId}`, { method: "POST" }),

    detachSectionFromBatch: (batchId: number, sectionId: number) => MOCK
      ? delay(undefined)
      : request<void>(`/admin/batches/${batchId}/sections/${sectionId}`, { method: "DELETE" }),

    // ----- Teacher ↔ course ↔ section assignments -----
    listAssignments: () => MOCK
      ? delay([] as AssignmentDto[])
      : requestList<AssignmentDto>("/admin/teacher-assignments"),

    createAssignment: (body: { teacherId: number; courseId: number; sectionId: number }) => MOCK
      ? delay({ id: Math.floor(Math.random() * 10000), ...body } as unknown as AssignmentDto)
      : request<AssignmentDto>("/admin/teacher-assignments", { method: "POST", body: JSON.stringify(body) }),

    deleteAssignment: (id: number) => MOCK
      ? delay({ id })
      : request<void>(`/admin/teacher-assignments/${id}`, { method: "DELETE" }),

    listAlerts: () => MOCK
      ? delay(mock.ALERTS as unknown as ProxyAlertDto[])
      : requestList<ProxyAlertDto>("/admin/proxy-alerts"),

    resolveAlert: (id: number, status: "RESOLVED" | "DISMISSED", note?: string) => MOCK
      ? delay({ id, status })
      : request<ProxyAlertDto>(`/admin/proxy-alerts/${id}`, {
          method: "PUT",
          body: JSON.stringify({ status, resolutionNote: note }),
        }),

    listDevices: () => MOCK
      ? delay(mock.DEVICES as unknown as DeviceDto[])
      : requestList<DeviceDto>("/admin/devices"),

    updateDevice: (id: number, action: "APPROVE" | "BLOCK" | "REMOVE") => MOCK
      ? delay({ id } as unknown as DeviceDto)
      : request<DeviceDto>(`/admin/devices/${id}`, { method: "PUT", body: JSON.stringify({ action }) }),

    // ----- Student enrollment in a course/section -----
    enroll: (body: { courseId: number; sectionId: number; studentIds: number[] }) => MOCK
      ? delay({ enrolled: body.studentIds.length, skipped: 0 })
      : request<{ enrolled: number; skipped: number }>("/admin/enrollments", { method: "POST", body: JSON.stringify(body) }),

    enrolledStudentIds: (courseId: number, sectionId: number) => MOCK
      ? delay([] as number[])
      : request<number[]>(`/admin/enrollments?courseId=${courseId}&sectionId=${sectionId}`),
  },

  // ----- TEACHER -----
  teacher: {
    // The teacher's assigned course+section pairs (each can host a session).
    myAssignments: () => MOCK
      ? delay([] as TeacherCourseOption[])
      : requestList<TeacherCourseOption>("/teacher/courses"),

    listSessions: () => MOCK
      ? delay(mock.SESSIONS.map(withMockClassroom) as unknown as TeacherSession[])
      : requestList<TeacherSession>("/teacher/attendance-sessions"),

    sessionLive: (sessionId: number): Promise<LiveCounters> => MOCK
      ? delay({ present: 38, absent: 7, late: 2, suspicious: 0, pendingReview: 0, total: 45 })
      : request<LiveCounters>(`/teacher/attendance-sessions/${sessionId}/live`),

    // Default mode CODE_FACE = live code + face. Teachers can pick QR and/or
    // turn face recognition off (optional verification) per session.
    createSession: (body: CreateSessionBody) => MOCK
      ? delay({ id: 999, sessionCode: "AS-NEW", status: "SCHEDULED", ...body } as unknown as TeacherSession)
      : request<TeacherSession>("/teacher/attendance-sessions", {
          method: "POST",
          body: JSON.stringify({ verificationMode: "CODE_FACE", ...body }),
        }),

    startSession: (id: number, body: { durationSeconds?: number; challengeType?: string }) => MOCK
      ? delay({ session: { id, status: "ACTIVE" } as TeacherSession, challenge: { challengeId: 1, sessionId: id, challengeCode: "G7Q4M2", qrToken: "mock-qr-token-1", challengeType: "CODE_QR", expiryTime: new Date(Date.now() + 60000).toISOString(), durationSeconds: 60 } } as StartResult)
      : request<StartResult>(`/teacher/attendance-sessions/${id}/start`, { method: "POST", body: JSON.stringify(body) }),

    nextChallenge: (id: number, body: { durationSeconds?: number; challengeType?: string }) => MOCK
      ? delay({ challengeId: Math.floor(Math.random() * 1000), sessionId: id, challengeCode: "ABC123", qrToken: "mock-qr-token-" + Date.now(), challengeType: "CODE_QR", expiryTime: new Date(Date.now() + 60000).toISOString(), durationSeconds: 60 } as ChallengeInfo)
      : request<ChallengeInfo>(`/teacher/attendance-sessions/${id}/challenges`, { method: "POST", body: JSON.stringify(body) }),

    closeSession: (id: number) => MOCK
      ? delay({ id, status: "CLOSED" } as TeacherSession)
      : request<TeacherSession>(`/teacher/attendance-sessions/${id}/close`, { method: "POST" }),

    deleteSession: (id: number) => MOCK
      ? delay(undefined)
      : request<void>(`/teacher/attendance-sessions/${id}`, { method: "DELETE" }),

    students: () => MOCK
      ? delay([] as TeacherStudentRow[])
      : requestList<TeacherStudentRow>("/teacher/students"),

    alerts: () => MOCK
      ? delay([] as TeacherAlertRow[])
      : requestList<TeacherAlertRow>("/teacher/alerts"),

    analytics: () => MOCK
      ? delay({ totalCourses: 0, totalStudents: 0, totalSessions: 0, activeSessions: 0, overallAttendancePct: 0, perClass: [] } as TeacherAnalytics)
      : request<TeacherAnalytics>("/teacher/analytics"),

    /** Late / absent tallies per student across the teacher's classes. */
    lateAbsentReport: () => MOCK
      ? delay(MOCK_LATE_ABSENT)
      : request<LateAbsentReport>("/teacher/reports/late-absent"),
  },

  // ----- STUDENT -----
  student: {
    myCourses: () => MOCK
      ? delay(mock.COURSES.slice(0, 5).map((c, i) => ({
          enrollmentId: i + 1,
          courseId: c.id,
          courseCode: c.courseCode,
          courseName: c.courseName,
          sectionId: 1,
          sectionName: "BCS-7A",
        })) as StudentCourseSummary[])
      : requestList<StudentCourseSummary>("/student/courses"),

    availableClasses: () => MOCK
      ? delay([] as AvailableClass[])
      : requestList<AvailableClass>("/student/available-classes"),

    enrollSelf: (courseId: number, sectionId: number) => MOCK
      ? delay({ enrollmentId: Date.now(), courseId, courseCode: "", courseName: "", sectionId, sectionName: "" } as StudentCourseSummary)
      : request<StudentCourseSummary>("/student/enroll", { method: "POST", body: JSON.stringify({ courseId, sectionId }) }),

    unenrollSelf: (enrollmentId: number) => MOCK
      ? delay(undefined)
      : request<void>(`/student/enroll/${enrollmentId}`, { method: "DELETE" }),

    activeSessions: () => MOCK
      ? delay(mock.SESSIONS.filter(s => s.status === "ACTIVE").map(withMockClassroom) as unknown as StudentSession[])
      : requestList<StudentSession>("/student/active-sessions"),

    currentChallenge: (sessionId: number) => MOCK
      ? delay({ challengeId: 1, sessionId, challengeType: "CODE_QR", expiryTime: new Date(Date.now() + 60000).toISOString(), durationSeconds: 60 } as CurrentChallenge)
      : request<CurrentChallenge>(`/student/active-sessions/${sessionId}/current-challenge`),

    history: () => MOCK
      ? delay({ content: mock.STUDENT_HISTORY, totalElements: mock.STUDENT_HISTORY.length })
      : request<{ content: unknown[]; totalElements: number }>("/student/attendance/history"),

    percentage: () => MOCK
      ? delay({ overall: 87.5, perCourse: [] } as PercentageResult)
      : request<PercentageResult>("/student/attendance/percentage"),

    markAttendance: (body: {
      sessionId: number; challengeId: number;
      submittedCode?: string; qrToken?: string;
      faceImage?: string; deviceToken?: string;
      latitude?: number; longitude?: number; locationAccuracy?: number;
      mockedLocation?: boolean;
    }) => MOCK
      ? mockMark(body)
      : request<MarkResult>("/student/attendance/mark", { method: "POST", body: JSON.stringify(body) }),

    registerFace: (images: string[]) => MOCK
      ? delay({ profileId: "fp_mock_" + Date.now(), samplesUsed: images.length, qualityScore: 0.9 })
      : request("/student/face/register", { method: "POST", body: JSON.stringify({ images }) }),

    verifyFace: (image: string) => MOCK
      ? delay({ verified: true, confidence: 0.94, status: "VERIFIED" })
      : request("/student/face/verify", { method: "POST", body: JSON.stringify({ image }) }),

    registerDevice: (body: { deviceName: string; browserInfo: string }) => MOCK
      ? delay({ deviceId: 1, deviceToken: "mock-device-" + Date.now(), trusted: true })
      : request("/student/device/register", { method: "POST", body: JSON.stringify(body) }),
  },

  // ----- REPORTS -----
  reports: {
    downloadStudent: (studentId: number, format: "pdf" | "xlsx" | "csv") =>
      downloadFile(`/reports/student/${studentId}/export?format=${format}`,
                   `student-${studentId}.${format}`),

    downloadCourse: (courseId: number, format: "pdf" | "xlsx" | "csv", sectionId?: number) =>
      downloadFile(
        `/reports/course/${courseId}/export?format=${format}${sectionId ? `&sectionId=${sectionId}` : ""}`,
        `course-${courseId}.${format}`),

    downloadDefaulters: (format: "pdf" | "xlsx" | "csv", threshold?: number) =>
      downloadFile(
        `/reports/defaulters/export?format=${format}${threshold ? `&threshold=${threshold}` : ""}`,
        `defaulters.${format}`),

    downloadProxyAlerts: (format: "pdf" | "xlsx" | "csv") =>
      downloadFile(`/reports/proxy-alerts/export?format=${format}`, `proxy-alerts.${format}`),

    downloadRange: (from: string, to: string, format: "pdf" | "xlsx" | "csv", courseId?: number) =>
      downloadFile(
        `/reports/range/export?from=${from}&to=${to}&format=${format}${courseId ? `&courseId=${courseId}` : ""}`,
        `range-${from}-${to}.${format}`),
  },

  // ----- NOTIFICATIONS (signed-in user's own; any role) -----
  notifications: {
    list: (): Promise<AppNotification[]> => MOCK
      ? delay(MOCK_NOTIFICATIONS)
      : request<AppNotification[]>("/notifications?limit=50"),

    unreadCount: (): Promise<{ count: number }> => MOCK
      ? delay({ count: MOCK_NOTIFICATIONS.filter((n) => !n.read).length })
      : request<{ count: number }>("/notifications/unread-count"),

    markRead: (id: number): Promise<AppNotification> => MOCK
      ? delay({ ...MOCK_NOTIFICATIONS.find((n) => n.id === id)!, read: true })
      : request<AppNotification>(`/notifications/${id}/read`, { method: "POST" }),

    markAllRead: (): Promise<{ updated: number }> => MOCK
      ? delay({ updated: MOCK_NOTIFICATIONS.filter((n) => !n.read).length })
      : request<{ updated: number }>("/notifications/read-all", { method: "POST" }),
  },

  // ----- CAMPUS (map centre + geofence defaults) -----
  campus: {
    info: (): Promise<CampusInfo> => MOCK
      ? delay(UOH_CAMPUS)
      : request<CampusInfo>("/campus"),
  },

  // ----- ANNOUNCEMENTS (read by all, posted by admin/teacher) -----
  announcements: {
    list: (): Promise<Announcement[]> => MOCK
      ? delay(MOCK_ANNOUNCEMENTS)
      : requestList<Announcement>("/announcements?size=50"),

    create: (body: NewAnnouncement): Promise<Announcement> => MOCK
      ? delay({ ...body, id: Math.floor(Math.random() * 100000), authorId: 1, authorName: "You", authorRole: "ADMIN", createdAt: new Date().toISOString() } as Announcement)
      : request<Announcement>("/announcements", { method: "POST", body: JSON.stringify(body) }),

    remove: (id: number): Promise<void> => MOCK
      ? delay(undefined)
      : request<void>(`/announcements/${id}`, { method: "DELETE" }),
  },
};
