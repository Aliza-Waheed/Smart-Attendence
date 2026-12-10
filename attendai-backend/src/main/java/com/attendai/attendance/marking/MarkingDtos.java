package com.attendai.attendance.marking;

import com.attendai.domain.attendance.AttendanceStatus;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;
import java.util.List;

public final class MarkingDtos {

    private MarkingDtos() {}

    public record MarkAttendanceRequest(
            @NotNull Long sessionId,
            @NotNull Long challengeId,
            String submittedCode,
            String qrToken,
            String faceImage,
            String deviceToken,
            Double latitude,
            Double longitude,
            /** GPS accuracy radius in metres (navigator.geolocation coords.accuracy). */
            Double locationAccuracy,
            /** Native apps (Flutter/Android) report Position.isMocked; browsers send null. */
            Boolean mockedLocation
    ) {}

    public record MarkAttendanceResponse(
            Long recordId,
            AttendanceStatus status,
            int riskScore,
            String riskLevel,
            Double faceConfidence,
            List<String> factors,
            Instant markedAt,
            String message,
            /** Distance from the classroom/campus centre, metres (null if not checked). */
            Double distanceMeters
    ) {}
}
