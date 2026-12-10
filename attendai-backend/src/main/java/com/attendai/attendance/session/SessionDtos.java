package com.attendai.attendance.session;

import com.attendai.domain.attendance.AttendanceSession;
import com.attendai.domain.attendance.ChallengeType;
import com.attendai.domain.attendance.SessionStatus;
import com.attendai.domain.attendance.VerificationMode;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public final class SessionDtos {

    private SessionDtos() {}

    public record CreateSessionRequest(
            @NotNull Long courseId,
            @NotNull Long sectionId,
            @Size(max = 200) String sessionTitle,
            VerificationMode verificationMode,
            Boolean requireLocation,
            // ---- Classroom geofence (optional). Lat+lng together enable it. ----
            @Size(max = 120) String classroomName,
            @DecimalMin("-90.0") @DecimalMax("90.0") Double classroomLatitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") Double classroomLongitude,
            /** Allowed radius around the classroom centre; 5-100 m (10-20 m recommended). */
            @Min(5) @Max(100) Integer classroomRadiusMeters
    ) {}

    public record StartSessionRequest(
            @Min(10) @Max(600) Integer durationSeconds,
            ChallengeType challengeType
    ) {}

    public record NextChallengeRequest(
            @Min(10) @Max(600) Integer durationSeconds,
            ChallengeType challengeType
    ) {}

    public record SessionDto(
            Long id, String sessionCode, Long teacherId,
            Long courseId, String courseCode, String courseName,
            Long sectionId, String sectionName,
            String sessionTitle, SessionStatus status,
            VerificationMode verificationMode, Boolean requireLocation,
            Instant startTime, Instant endTime, Instant createdAt,
            String classroomName, Double classroomLatitude, Double classroomLongitude,
            Integer classroomRadiusMeters
    ) {
        public static SessionDto from(AttendanceSession s) {
            return new SessionDto(
                    s.getId(), s.getSessionCode(), s.getTeacher().getId(),
                    s.getCourse().getId(), s.getCourse().getCourseCode(), s.getCourse().getCourseName(),
                    s.getSection().getId(), s.getSection().getSectionName(),
                    s.getSessionTitle(), s.getStatus(), s.getVerificationMode(),
                    s.getRequireLocation(),
                    s.getStartTime(), s.getEndTime(), s.getCreatedAt(),
                    s.getClassroomName(), s.getClassroomLatitude(), s.getClassroomLongitude(),
                    s.getClassroomRadiusMeters()
            );
        }
    }

    public record ChallengeDto(
            Long challengeId,
            Long sessionId,
            String challengeCode,
            String qrToken,
            ChallengeType challengeType,
            Instant startTime,
            Instant expiryTime,
            Integer durationSeconds
    ) {}

    public record LiveCounters(
            int present, int absent, int late, int suspicious, int pendingReview, int total
    ) {}
}
