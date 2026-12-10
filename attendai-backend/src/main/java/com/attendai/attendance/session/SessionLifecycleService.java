package com.attendai.attendance.session;

import com.attendai.attendance.challenge.ChallengeService;
import com.attendai.attendance.realtime.SessionEventPublisher;
import com.attendai.attendance.session.SessionDtos.*;
import com.attendai.common.exception.ApiException;
import com.attendai.common.exception.ResourceNotFoundException;
import com.attendai.common.util.CodeGenerator;
import com.attendai.config.AppProperties;
import com.attendai.domain.attendance.*;
import com.attendai.domain.course.*;
import com.attendai.domain.notification.Notification;
import com.attendai.domain.user.Student;
import com.attendai.domain.user.Teacher;
import com.attendai.domain.user.TeacherRepository;
import com.attendai.modules.notification.NotificationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Owns the lifecycle of an {@link AttendanceSession}:
 *   SCHEDULED -> ACTIVE -> CLOSED
 * with EXPIRED reached automatically if the session ages out without being
 * started. All state transitions go through this service.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SessionLifecycleService {

    private final AttendanceSessionRepository sessionRepository;
    private final CourseRepository courseRepository;
    private final SectionRepository sectionRepository;
    private final TeacherRepository teacherRepository;
    private final TeacherCourseRepository teacherCourseRepository;
    private final ChallengeService challengeService;
    private final SessionEventPublisher eventPublisher;
    private final AppProperties props;
    private final AttendanceChallengeRepository challengeRepository;
    private final AttendanceRecordRepository recordRepository;
    private final AttendanceAttemptRepository attemptRepository;
    private final com.attendai.domain.security.ProxyAlertRepository proxyAlertRepository;
    private final StudentCourseRepository studentCourseRepository;
    private final NotificationService notificationService;

    /** Resolves the authenticated user's teacher record. */
    @Transactional(readOnly = true)
    public Teacher requireTeacher(Long userId) {
        return teacherRepository.findByUserId(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "TEACHER_PROFILE_MISSING",
                        "Authenticated user has no teacher profile"));
    }

    /** Enforces that the teacher is allowed to operate on this session. */
    private void requireOwnership(AttendanceSession session, Long teacherId) {
        if (!session.getTeacher().getId().equals(teacherId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "TEACHER_FORBIDDEN",
                    "Session belongs to another teacher");
        }
    }

    @Transactional
    public SessionDto create(Long teacherUserId, CreateSessionRequest req) {
        Teacher teacher = requireTeacher(teacherUserId);

        // Must be assigned to (course, section) before they can start attendance there.
        if (!teacherCourseRepository.existsByTeacherIdAndCourseIdAndSectionId(
                teacher.getId(), req.courseId(), req.sectionId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "TEACHER_NOT_ASSIGNED",
                    "You are not assigned to that course/section");
        }

        Course course = courseRepository.findById(req.courseId())
                .orElseThrow(() -> new ResourceNotFoundException("Course", req.courseId()));
        Section section = sectionRepository.findById(req.sectionId())
                .orElseThrow(() -> new ResourceNotFoundException("Section", req.sectionId()));

        VerificationMode mode = req.verificationMode() != null
                ? req.verificationMode() : VerificationMode.QR_FACE_DEVICE;

        // Classroom geofence: latitude and longitude must come together.
        boolean hasLat = req.classroomLatitude() != null, hasLng = req.classroomLongitude() != null;
        if (hasLat != hasLng) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "CLASSROOM_LOCATION_INCOMPLETE",
                    "Provide both latitude and longitude for the classroom location");
        }
        boolean classroomFence = hasLat;
        Integer radius = classroomFence
                ? Optional.ofNullable(req.classroomRadiusMeters())
                        .orElse(props.geofence().defaultClassroomRadiusMeters())
                : null;

        AttendanceSession session = AttendanceSession.builder()
                .sessionCode(CodeGenerator.sessionCode())
                .teacher(teacher)
                .course(course)
                .section(section)
                .sessionTitle(req.sessionTitle())
                .status(SessionStatus.SCHEDULED)
                .verificationMode(mode)
                // A pinned classroom always implies a location check.
                .requireLocation(classroomFence || Boolean.TRUE.equals(req.requireLocation()))
                .classroomName(classroomFence ? req.classroomName() : null)
                .classroomLatitude(req.classroomLatitude())
                .classroomLongitude(req.classroomLongitude())
                .classroomRadiusMeters(radius)
                .build();
        AttendanceSession saved = sessionRepository.save(session);
        log.info("Created session {} ({}) for course {} / section {}",
                saved.getId(), saved.getSessionCode(), course.getCourseCode(), section.getSectionName());
        return SessionDto.from(saved);
    }

    public record StartResult(SessionDto session, ChallengeDto challenge) {}

    @Transactional
    public StartResult start(Long teacherUserId, Long sessionId, StartSessionRequest req) {
        Teacher teacher = requireTeacher(teacherUserId);
        AttendanceSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("AttendanceSession", sessionId));
        requireOwnership(session, teacher.getId());

        if (session.getStatus() != SessionStatus.SCHEDULED) {
            throw new ApiException(HttpStatus.CONFLICT, "SESSION_BAD_STATE",
                    "Session must be SCHEDULED to start (current: " + session.getStatus() + ")");
        }

        int duration = Optional.ofNullable(req.durationSeconds())
                .orElse(props.attendance().defaultChallengeDurationSeconds());
        ChallengeType type = Optional.ofNullable(req.challengeType()).orElse(ChallengeType.CODE_QR);

        session.setStatus(SessionStatus.ACTIVE);
        session.setStartTime(Instant.now());
        sessionRepository.save(session);

        AttendanceChallenge challenge = challengeService.createChallenge(session, duration, type);
        eventPublisher.publishEvent(new SessionEventPublisher.SessionStartedEvent(session.getId()));
        notifyClassIsLive(session);

        return new StartResult(SessionDto.from(session), toChallengeDto(challenge));
    }

    @Transactional
    public ChallengeDto nextChallenge(Long teacherUserId, Long sessionId, NextChallengeRequest req) {
        Teacher teacher = requireTeacher(teacherUserId);
        AttendanceSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("AttendanceSession", sessionId));
        requireOwnership(session, teacher.getId());

        if (session.getStatus() != SessionStatus.ACTIVE) {
            throw new ApiException(HttpStatus.CONFLICT, "SESSION_BAD_STATE",
                    "Session is not ACTIVE");
        }

        // Expire any still-active challenge before issuing the new one.
        challengeService.expireAllForSession(sessionId);

        int duration = Optional.ofNullable(req.durationSeconds())
                .orElse(props.attendance().defaultChallengeDurationSeconds());
        ChallengeType type = Optional.ofNullable(req.challengeType()).orElse(ChallengeType.CODE_QR);
        return toChallengeDto(challengeService.createChallenge(session, duration, type));
    }

    @Transactional
    public SessionDto close(Long teacherUserId, Long sessionId) {
        Teacher teacher = requireTeacher(teacherUserId);
        AttendanceSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("AttendanceSession", sessionId));
        requireOwnership(session, teacher.getId());

        if (session.getStatus() == SessionStatus.CLOSED || session.getStatus() == SessionStatus.EXPIRED) {
            return SessionDto.from(session);
        }

        challengeService.expireAllForSession(sessionId);
        session.setStatus(SessionStatus.CLOSED);
        session.setEndTime(Instant.now());
        sessionRepository.save(session);

        // Everyone enrolled who never marked gets an ABSENT record + notification.
        int absent = recordAbsentees(session);
        if (absent > 0) log.info("Session {}: recorded {} absent student(s)", sessionId, absent);

        eventPublisher.publishEvent(new SessionEventPublisher.SessionClosedEvent(sessionId, SessionStatus.CLOSED));
        log.info("Closed session {}", sessionId);
        return SessionDto.from(session);
    }

    // ------------------------------------------------------------ absentees

    /**
     * Creates an ABSENT {@link AttendanceRecord} for every student enrolled in the
     * session's (course, section) who has no record in it, then notifies them
     * (in-app + email) and warns anyone whose attendance fell below the minimum.
     * Returns the number of students marked absent.
     */
    private int recordAbsentees(AttendanceSession session) {
        List<AttendanceChallenge> challenges = challengeRepository.findBySessionIdOrderByStartTimeDesc(session.getId());
        if (challenges.isEmpty()) return 0; // records need a challenge; nothing was ever opened
        AttendanceChallenge lastChallenge = challenges.get(0);
        Instant now = Instant.now();
        String code = session.getCourse().getCourseCode();
        String course = code + " \u2014 " + session.getCourse().getCourseName();

        int count = 0;
        for (StudentCourse sc : studentCourseRepository.findByCourseIdAndSectionId(
                session.getCourse().getId(), session.getSection().getId())) {
            Student student = sc.getStudent();
            if (recordRepository.existsBySessionIdAndStudentId(session.getId(), student.getId())) continue;

            recordRepository.save(AttendanceRecord.builder()
                    .session(session)
                    .challenge(lastChallenge)
                    .student(student)
                    .status(AttendanceStatus.ABSENT)
                    .markedAt(now)
                    .riskScore(0)
                    .remarks("auto_absent_on_close")
                    .build());
            count++;

            notificationService.notify(student.getUser(), Notification.Type.ABSENT,
                    "Marked ABSENT: " + code,
                    "You did not mark attendance for " + course
                            + (session.getSessionTitle() != null ? " (" + session.getSessionTitle() + ")" : "")
                            + ", so you have been marked ABSENT.",
                    "/student/history", true);
            warnIfBelowMinimum(student);
        }
        return count;
    }

    /** Sends a low-attendance warning when a student's overall % drops below the minimum. */
    private void warnIfBelowMinimum(Student student) {
        List<AttendanceRecord> all = recordRepository.findByStudentId(student.getId());
        if (all.size() < 3) return; // too early to judge
        long attended = all.stream().filter(r -> r.getStatus() == AttendanceStatus.PRESENT
                || r.getStatus() == AttendanceStatus.LATE
                || r.getStatus() == AttendanceStatus.MANUAL_PRESENT
                || r.getStatus() == AttendanceStatus.EXCUSED).count();
        double pct = 100.0 * attended / all.size();
        int min = props.attendance().minimumPercentage();
        if (pct < min) {
            notificationService.notify(student.getUser(), Notification.Type.LOW_ATTENDANCE,
                    "Low attendance warning",
                    "Your overall attendance is " + Math.round(pct) + "%, below the required " + min
                            + "%. Please attend classes regularly to stay eligible for exams.",
                    "/student/history", true);
        }
    }

    /** Pings every enrolled student that the class is live and attendance is open. */
    private void notifyClassIsLive(AttendanceSession session) {
        String where = session.getClassroomName() != null ? " in " + session.getClassroomName() : "";
        for (StudentCourse sc : studentCourseRepository.findByCourseIdAndSectionId(
                session.getCourse().getId(), session.getSection().getId())) {
            notificationService.notify(sc.getStudent().getUser(), Notification.Type.SESSION_LIVE,
                    session.getCourse().getCourseCode() + " is live \u2014 mark your attendance",
                    session.getCourse().getCourseName() + where
                            + ": attendance is open now. You must be inside the classroom to mark it.",
                    "/student/attendance", false);
        }
    }

    /**
     * Permanently deletes a session and all of its data (challenges, records,
     * attempts, proxy alerts). No FK cascade is configured, so we clear the
     * dependents in order first. Teacher must own the session.
     */
    @Transactional
    public void delete(Long teacherUserId, Long sessionId) {
        Teacher teacher = requireTeacher(teacherUserId);
        AttendanceSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("AttendanceSession", sessionId));
        requireOwnership(session, teacher.getId());

        attemptRepository.deleteBySessionId(sessionId);
        recordRepository.deleteBySessionId(sessionId);
        proxyAlertRepository.deleteBySessionId(sessionId);
        challengeRepository.deleteBySessionId(sessionId);
        sessionRepository.delete(session);
        log.info("Deleted session {} and its data", sessionId);
    }

    @Transactional(readOnly = true)
    public SessionDto get(Long teacherUserId, Long sessionId) {
        Teacher teacher = requireTeacher(teacherUserId);
        AttendanceSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("AttendanceSession", sessionId));
        requireOwnership(session, teacher.getId());
        return SessionDto.from(session);
    }

    @Transactional(readOnly = true)
    public List<SessionDto> listActiveForTeacher(Long teacherUserId) {
        Teacher teacher = requireTeacher(teacherUserId);
        // Could be optimised with a custom query; this is fine for class-sized data.
        return sessionRepository.findByTeacherIdOrderByStartTimeDesc(
                        teacher.getId(), org.springframework.data.domain.Pageable.unpaged())
                .stream()
                .filter(s -> s.getStatus() == SessionStatus.ACTIVE)
                .map(SessionDto::from)
                .toList();
    }

    private ChallengeDto toChallengeDto(AttendanceChallenge ch) {
        return new ChallengeDto(
                ch.getId(),
                ch.getSession().getId(),
                ch.getChallengeCode(),
                ch.getQrToken(),
                ch.getChallengeType(),
                ch.getStartTime(),
                ch.getExpiryTime(),
                ch.getDurationSeconds()
        );
    }
}
