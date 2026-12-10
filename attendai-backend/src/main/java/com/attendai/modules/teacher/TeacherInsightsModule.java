package com.attendai.modules.teacher;

import com.attendai.common.response.ApiResponse;
import com.attendai.common.util.SecurityUtils;
import com.attendai.domain.attendance.AttendanceRecord;
import com.attendai.domain.attendance.AttendanceRecordRepository;
import com.attendai.domain.attendance.AttendanceSession;
import com.attendai.domain.attendance.AttendanceSessionRepository;
import com.attendai.domain.attendance.AttendanceStatus;
import com.attendai.domain.attendance.SessionStatus;
import com.attendai.domain.course.StudentCourse;
import com.attendai.domain.course.StudentCourseRepository;
import com.attendai.domain.course.TeacherCourse;
import com.attendai.domain.course.TeacherCourseRepository;
import com.attendai.domain.security.ProxyAlert;
import com.attendai.domain.security.ProxyAlertRepository;
import com.attendai.domain.user.TeacherRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Read-only insights for the teacher panel: the students they teach, proxy
 * alerts on their sessions, and a small analytics summary. All scoped to the
 * authenticated teacher.
 */
public class TeacherInsightsModule {

    public record TeacherStudentRow(
            Long studentId, String fullName, String email, String registrationNumber,
            String courseCode, String courseName, String sectionName
    ) {}

    public record TeacherAlertRow(
            Long id, Long studentId, Long sessionId, String alertType,
            String severity, String description, Integer riskScore, String status, Instant createdAt
    ) {}

    public record CourseStat(
            String courseCode, String courseName, String sectionName,
            int students, int sessions, int present, int total, double attendancePct
    ) {}

    public record Analytics(
            int totalCourses, int totalStudents, int totalSessions, int activeSessions,
            double overallAttendancePct, List<CourseStat> perClass
    ) {}

    /** One student's late/absent tally in one class. */
    public record LateAbsentRow(
            Long studentId, String fullName, String registrationNumber,
            String courseCode, String courseName, String sectionName,
            int sessions, int present, int late, int absent, int flagged, double attendancePct
    ) {}

    /** A single LATE / ABSENT occurrence (for the "recent" list). */
    public record LateAbsentEvent(
            Long studentId, String fullName, String courseCode, String sectionName,
            String sessionTitle, String status, Instant markedAt
    ) {}

    public record LateAbsentReport(
            int totalLate, int totalAbsent, List<LateAbsentRow> rows, List<LateAbsentEvent> recent
    ) {}

    @Service
    @RequiredArgsConstructor
    public static class TeacherInsightsService {

        private final TeacherRepository teacherRepository;
        private final TeacherCourseRepository teacherCourseRepository;
        private final StudentCourseRepository studentCourseRepository;
        private final AttendanceSessionRepository sessionRepository;
        private final AttendanceRecordRepository attendanceRecordRepository;
        private final ProxyAlertRepository proxyAlertRepository;

        private Long teacherId() {
            Long userId = SecurityUtils.currentUserId();
            return teacherRepository.findByUserId(userId).orElseThrow().getId();
        }

        @Transactional(readOnly = true)
        public List<TeacherStudentRow> students() {
            List<TeacherStudentRow> rows = new ArrayList<>();
            for (TeacherCourse tc : teacherCourseRepository.findByTeacherId(teacherId())) {
                for (StudentCourse sc : studentCourseRepository.findByCourseIdAndSectionId(
                        tc.getCourse().getId(), tc.getSection().getId())) {
                    rows.add(new TeacherStudentRow(
                            sc.getStudent().getId(),
                            sc.getStudent().getUser().getFullName(),
                            sc.getStudent().getUser().getEmail(),
                            sc.getStudent().getRegistrationNumber(),
                            tc.getCourse().getCourseCode(),
                            tc.getCourse().getCourseName(),
                            tc.getSection().getSectionName()));
                }
            }
            return rows;
        }

        @Transactional(readOnly = true)
        public List<TeacherAlertRow> alerts() {
            Set<Long> sessionIds = mySessions().stream().map(AttendanceSession::getId).collect(Collectors.toSet());
            if (sessionIds.isEmpty()) return List.of();
            return proxyAlertRepository.findAll().stream()
                    .filter(a -> a.getSessionId() != null && sessionIds.contains(a.getSessionId()))
                    .map(a -> new TeacherAlertRow(
                            a.getId(), a.getStudent().getId(), a.getSessionId(), a.getAlertType(),
                            a.getSeverity().name(), a.getDescription(), a.getRiskScore(),
                            a.getStatus().name(), a.getCreatedAt()))
                    .toList();
        }

        @Transactional(readOnly = true)
        public Analytics analytics() {
            var assignments = teacherCourseRepository.findByTeacherId(teacherId());
            var sessions = mySessions();

            // Group sessions by course+section.
            Map<String, List<AttendanceSession>> sessionsByClass = new LinkedHashMap<>();
            for (AttendanceSession s : sessions) {
                String key = s.getCourse().getId() + ":" + s.getSection().getId();
                sessionsByClass.computeIfAbsent(key, k -> new ArrayList<>()).add(s);
            }

            List<CourseStat> perClass = new ArrayList<>();
            int totalPresent = 0, totalAll = 0;
            Set<Long> distinctStudents = new java.util.HashSet<>();
            Set<Long> distinctCourses = new java.util.HashSet<>();

            for (TeacherCourse tc : assignments) {
                distinctCourses.add(tc.getCourse().getId());
                String key = tc.getCourse().getId() + ":" + tc.getSection().getId();
                var classSessions = sessionsByClass.getOrDefault(key, List.of());

                int students = 0;
                for (StudentCourse sc : studentCourseRepository.findByCourseIdAndSectionId(
                        tc.getCourse().getId(), tc.getSection().getId())) {
                    students++;
                    distinctStudents.add(sc.getStudent().getId());
                }

                int present = 0, total = 0;
                for (AttendanceSession s : classSessions) {
                    for (AttendanceRecord r : attendanceRecordRepository.findBySessionIdOrderByMarkedAtDesc(s.getId())) {
                        total++;
                        if (isPresentLike(r.getStatus())) present++;
                    }
                }
                totalPresent += present; totalAll += total;
                double pct = total == 0 ? 0.0 : Math.round(1000.0 * present / total) / 10.0;
                perClass.add(new CourseStat(
                        tc.getCourse().getCourseCode(), tc.getCourse().getCourseName(),
                        tc.getSection().getSectionName(), students, classSessions.size(),
                        present, total, pct));
            }

            int activeSessions = (int) sessions.stream().filter(s -> s.getStatus() == SessionStatus.ACTIVE).count();
            double overall = totalAll == 0 ? 0.0 : Math.round(1000.0 * totalPresent / totalAll) / 10.0;
            return new Analytics(distinctCourses.size(), distinctStudents.size(), sessions.size(),
                    activeSessions, overall, perClass);
        }

        /**
         * Late / absent report across the teacher's classes. Absent counts come
         * from the ABSENT records written when a session is closed.
         */
        @Transactional(readOnly = true)
        public LateAbsentReport lateAbsent() {
            Map<String, List<AttendanceSession>> sessionsByClass = new LinkedHashMap<>();
            for (AttendanceSession s : mySessions()) {
                sessionsByClass.computeIfAbsent(s.getCourse().getId() + ":" + s.getSection().getId(),
                        k -> new ArrayList<>()).add(s);
            }

            List<LateAbsentRow> rows = new ArrayList<>();
            List<LateAbsentEvent> events = new ArrayList<>();
            int totalLate = 0, totalAbsent = 0;

            for (TeacherCourse tc : teacherCourseRepository.findByTeacherId(teacherId())) {
                var classSessions = sessionsByClass.getOrDefault(
                        tc.getCourse().getId() + ":" + tc.getSection().getId(), List.of());

                // studentId -> [present, late, absent, flagged]
                Map<Long, int[]> tally = new LinkedHashMap<>();
                for (AttendanceSession s : classSessions) {
                    for (AttendanceRecord r : attendanceRecordRepository.findBySessionIdOrderByMarkedAtDesc(s.getId())) {
                        int[] t = tally.computeIfAbsent(r.getStudent().getId(), k -> new int[4]);
                        switch (r.getStatus()) {
                            case PRESENT, MANUAL_PRESENT, EXCUSED -> t[0]++;
                            case LATE -> t[1]++;
                            case ABSENT -> t[2]++;
                            case SUSPICIOUS, PENDING_REVIEW, REJECTED -> t[3]++;
                        }
                        if (r.getStatus() == AttendanceStatus.LATE || r.getStatus() == AttendanceStatus.ABSENT) {
                            events.add(new LateAbsentEvent(r.getStudent().getId(),
                                    r.getStudent().getUser().getFullName(), tc.getCourse().getCourseCode(),
                                    tc.getSection().getSectionName(), s.getSessionTitle(),
                                    r.getStatus().name(), r.getMarkedAt()));
                        }
                    }
                }

                int closedSessions = (int) classSessions.stream()
                        .filter(s -> s.getStatus() == SessionStatus.CLOSED).count();
                for (StudentCourse sc : studentCourseRepository.findByCourseIdAndSectionId(
                        tc.getCourse().getId(), tc.getSection().getId())) {
                    int[] t = tally.getOrDefault(sc.getStudent().getId(), new int[4]);
                    int marked = t[0] + t[1] + t[2] + t[3];
                    double pct = marked == 0 ? 0.0 : Math.round(1000.0 * (t[0] + t[1]) / marked) / 10.0;
                    totalLate += t[1];
                    totalAbsent += t[2];
                    rows.add(new LateAbsentRow(sc.getStudent().getId(),
                            sc.getStudent().getUser().getFullName(), sc.getStudent().getRegistrationNumber(),
                            tc.getCourse().getCourseCode(), tc.getCourse().getCourseName(),
                            tc.getSection().getSectionName(), Math.max(closedSessions, marked),
                            t[0], t[1], t[2], t[3], pct));
                }
            }

            // Worst offenders first, newest events first.
            rows.sort((a, b) -> Integer.compare(b.absent() * 2 + b.late(), a.absent() * 2 + a.late()));
            events.sort((a, b) -> b.markedAt().compareTo(a.markedAt()));
            return new LateAbsentReport(totalLate, totalAbsent, rows,
                    events.size() > 50 ? events.subList(0, 50) : events);
        }

        private List<AttendanceSession> mySessions() {
            return sessionRepository.findByTeacherIdOrderByStartTimeDesc(teacherId(), Pageable.unpaged()).getContent();
        }

        private boolean isPresentLike(AttendanceStatus s) {
            return s == AttendanceStatus.PRESENT || s == AttendanceStatus.LATE
                    || s == AttendanceStatus.MANUAL_PRESENT || s == AttendanceStatus.EXCUSED;
        }
    }

    @RestController
    @RequestMapping("/api/teacher")
    @RequiredArgsConstructor
    @PreAuthorize("hasRole('TEACHER')")
    @Tag(name = "Teacher - Insights")
    public static class TeacherInsightsController {

        private final TeacherInsightsService service;

        @GetMapping("/students")
        @Operation(summary = "Students across the teacher's assigned classes")
        public ApiResponse<List<TeacherStudentRow>> students() {
            return ApiResponse.ok(service.students());
        }

        @GetMapping("/alerts")
        @Operation(summary = "Proxy alerts raised on the teacher's sessions")
        public ApiResponse<List<TeacherAlertRow>> alerts() {
            return ApiResponse.ok(service.alerts());
        }

        @GetMapping("/analytics")
        @Operation(summary = "Attendance analytics summary for the teacher")
        public ApiResponse<Analytics> analytics() {
            return ApiResponse.ok(service.analytics());
        }

        @GetMapping("/reports/late-absent")
        @Operation(summary = "Late / absent report per student across the teacher's classes")
        public ApiResponse<LateAbsentReport> lateAbsent() {
            return ApiResponse.ok(service.lateAbsent());
        }
    }
}
