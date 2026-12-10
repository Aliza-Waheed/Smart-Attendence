package com.attendai.attendance.verification;

import java.util.ArrayList;
import java.util.List;

/**
 * Pure (framework-free) geofence + anti-spoofing logic for location-verified
 * attendance. Kept free of Spring/JPA types on purpose so it can be unit-tested
 * in isolation and reasoned about as a single function:
 *
 * <pre>
 *   evaluate(fence, policy, reading, previousReading, sameCoordinateMarks) -> Result
 * </pre>
 *
 * <h3>What is checked (in order, cheapest first)</h3>
 * <ol>
 *   <li><b>Presence</b> – the device must send latitude + longitude.</li>
 *   <li><b>Validity</b> – coordinates must be finite and in range.</li>
 *   <li><b>Mock-location flag</b> – native apps (Flutter / Android) can report
 *       {@code isMocked}; when true the mark is rejected outright.</li>
 *   <li><b>Accuracy reported</b> – real browsers/GPS chips always report an
 *       accuracy radius &gt; 0. Many fake-GPS tools send 0 or nothing.</li>
 *   <li><b>Accuracy good enough</b> – a ±80 m fix cannot prove someone is inside
 *       a 15 m classroom, so weak fixes are refused with a helpful message.</li>
 *   <li><b>Hand-typed coordinates</b> – a genuine GPS fix has many decimals;
 *       both lat and lng rounded to ≤ 4 decimals is a strong spoof signal.</li>
 *   <li><b>Impossible travel</b> – compared with the student's previous fix,
 *       moving faster than {@code maxTravelSpeedMps} means teleporting.</li>
 *   <li><b>Distance</b> – haversine distance to the classroom centre must be
 *       within {@code radius + min(accuracy, accuracyBuffer)}.</li>
 * </ol>
 * Soft signals (do not reject on their own, but are returned as risk factors):
 * <ul>
 *   <li>Another student already marked from the <i>exact</i> same coordinates
 *       (6 decimals ≈ 11 cm) in this challenge – typical of a shared spoof.</li>
 * </ul>
 */
public final class GeoFenceVerifier {

    /** Error shown to students who are on campus but not inside the classroom circle. */
    public static final String OUTSIDE_CLASSROOM_MESSAGE =
            "You are outside classroom range. Attendance cannot be marked.";

    private static final double EARTH_RADIUS_M = 6_371_000d;

    private GeoFenceVerifier() {}

    // ------------------------------------------------------------------ types

    /** The circle a student must be inside. {@code classroom=false} means campus-wide fence. */
    public record Fence(String name, double latitude, double longitude, int radiusMeters, boolean classroom) {}

    /**
     * Tunables (bound from {@code app.geofence.*}).
     *
     * @param accuracyBufferMeters  max slack added to the radius to absorb GPS jitter
     * @param maxAccuracyMeters     fixes less precise than this are refused
     * @param maxTravelSpeedMps     faster movement between two fixes = spoof (m/s)
     * @param travelWindowSeconds   only compare with a previous fix this recent
     */
    public record Policy(int accuracyBufferMeters, int maxAccuracyMeters,
                         double maxTravelSpeedMps, long travelWindowSeconds) {}

    /** One location fix as sent by the device. */
    public record Reading(Double latitude, Double longitude, Double accuracyMeters,
                          Boolean mocked, long epochMillis) {}

    /** Outcome. When {@code allowed} is false, {@code code}/{@code message} explain why. */
    public record Result(boolean allowed, String code, String message,
                         double distanceMeters, List<String> riskFactors) {

        static Result reject(String code, String message, double distance) {
            return new Result(false, code, message, distance, List.of());
        }
    }

    // ------------------------------------------------------------------ logic

    /**
     * Evaluate one attendance location reading.
     *
     * @param fence                circle the student must be inside
     * @param policy               thresholds
     * @param reading              the student's current fix
     * @param previous             the student's most recent earlier fix (nullable)
     * @param sameCoordinateMarks  how many other students in this challenge already
     *                             submitted the identical coordinates
     */
    public static Result evaluate(Fence fence, Policy policy, Reading reading,
                                  Reading previous, long sameCoordinateMarks) {
        // 1. presence
        if (reading == null || reading.latitude() == null || reading.longitude() == null) {
            return Result.reject("ATT_LOCATION_REQUIRED",
                    "This session requires your location. Enable location (GPS) access and try again.", -1);
        }
        double lat = reading.latitude();
        double lng = reading.longitude();

        // 2. validity
        if (!Double.isFinite(lat) || !Double.isFinite(lng)
                || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
            return Result.reject("ATT_LOCATION_INVALID", "Your device sent an invalid location.", -1);
        }

        // 3. OS-level mock flag (sent by native apps)
        if (Boolean.TRUE.equals(reading.mocked())) {
            return Result.reject("ATT_LOCATION_SPOOFED",
                    "Fake GPS / mock location detected. Disable it to mark attendance.", -1);
        }

        // 4. accuracy must be reported
        Double acc = reading.accuracyMeters();
        if (acc == null || !Double.isFinite(acc) || acc <= 0) {
            return Result.reject("ATT_LOCATION_SPOOFED",
                    "Your location could not be verified (no GPS accuracy reported). "
                            + "Turn off any fake-GPS app and use your phone's real location.", -1);
        }

        double distance = haversineMeters(lat, lng, fence.latitude(), fence.longitude());

        // 5. accuracy must be good enough to prove presence
        if (acc > policy.maxAccuracyMeters()) {
            return Result.reject("ATT_LOCATION_WEAK",
                    "GPS signal too weak (±" + Math.round(acc) + " m). Turn on high-accuracy location, "
                            + "move near a window and try again.", distance);
        }

        // 6. hand-typed / rounded coordinates
        if (hasAtMostDecimals(lat, 4) && hasAtMostDecimals(lng, 4)) {
            return Result.reject("ATT_LOCATION_SPOOFED",
                    "Your location looks manually set (fake GPS). Attendance cannot be marked.", distance);
        }

        // 7. impossible travel since the previous fix
        if (previous != null && previous.latitude() != null && previous.longitude() != null) {
            long dtMs = reading.epochMillis() - previous.epochMillis();
            if (dtMs > 0 && dtMs <= policy.travelWindowSeconds() * 1000L) {
                double moved = haversineMeters(lat, lng, previous.latitude(), previous.longitude());
                double speed = moved / (dtMs / 1000d);
                // Ignore tiny moves: GPS jitter over a 1-second gap can look "fast".
                if (moved > 100 && speed > policy.maxTravelSpeedMps()) {
                    return Result.reject("ATT_LOCATION_SPOOFED",
                            "Location jumped " + Math.round(moved) + " m in " + Math.max(1, dtMs / 1000)
                                    + " s — this looks like fake GPS. Attendance cannot be marked.", distance);
                }
            }
        }

        // 8. distance check
        double allowed = fence.radiusMeters() + Math.min(acc, policy.accuracyBufferMeters());
        if (distance > allowed) {
            if (fence.classroom()) {
                return Result.reject("ATT_OUTSIDE_CLASSROOM", OUTSIDE_CLASSROOM_MESSAGE, distance);
            }
            return Result.reject("ATT_LOCATION_OUT_OF_RANGE",
                    "You appear to be about " + Math.round(distance)
                            + " m away — you must be on campus to mark attendance.", distance);
        }

        // soft signals
        List<String> factors = new ArrayList<>();
        if (sameCoordinateMarks > 0) {
            factors.add("shared_gps_coordinates:" + sameCoordinateMarks);
        }
        return new Result(true, null, null, distance, List.copyOf(factors));
    }

    /** Great-circle distance between two lat/lng points, in metres. */
    public static double haversineMeters(double lat1, double lon1, double lat2, double lon2) {
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    /** Rounds coordinates to ~11 cm so "identical point" comparisons are stable. */
    public static double roundCoordinate(double v) {
        return Math.round(v * 1_000_000d) / 1_000_000d;
    }

    /** True when {@code v} has no more than {@code decimals} significant decimal places. */
    static boolean hasAtMostDecimals(double v, int decimals) {
        double scaled = v * Math.pow(10, decimals);
        return Math.abs(scaled - Math.rint(scaled)) < 1e-6;
    }
}
