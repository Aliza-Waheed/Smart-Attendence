package com.attendai.attendance.verification;

import com.attendai.attendance.verification.GeoFenceVerifier.Fence;
import com.attendai.attendance.verification.GeoFenceVerifier.Policy;
import com.attendai.attendance.verification.GeoFenceVerifier.Reading;
import com.attendai.attendance.verification.GeoFenceVerifier.Result;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** Unit tests for the pure classroom-geofence / anti-spoofing logic. */
class GeoFenceVerifierTest {

    // University of Haripur main campus; a 15 m classroom circle at the centre.
    private static final double LAT = 33.978167, LNG = 72.912694;
    private static final Fence CLASSROOM = new Fence("Room 101", LAT, LNG, 15, true);
    private static final Fence CAMPUS = new Fence("UoH", LAT, LNG, 600, false);
    private static final Policy POLICY = new Policy(10, 50, 50, 1800);
    private static final long NOW = 1_800_000_000_000L;

    /** Point {@code metersNorth} north of the centre (1e-5 deg latitude ~ 1.11 m). */
    private static Reading north(double metersNorth, double accuracy) {
        return new Reading(LAT + metersNorth / 111_195.0 + 3e-7, LNG + 1e-7, accuracy, null, NOW);
    }

    @Test
    void insideClassroom_allowed() {
        Result r = GeoFenceVerifier.evaluate(CLASSROOM, POLICY, north(8, 6), null, 0);
        assertThat(r.allowed()).isTrue();
        assertThat(r.distanceMeters()).isBetween(7.0, 9.5);
    }

    @Test
    void justOutsideRadius_butWithinAccuracyBuffer_allowed() {
        // 20 m away, ±8 m accuracy -> allowed = 15 + min(8,10) = 23 m
        assertThat(GeoFenceVerifier.evaluate(CLASSROOM, POLICY, north(20, 8), null, 0).allowed()).isTrue();
    }

    @Test
    void onCampusButOutsideClassroom_rejectedWithExactMessage() {
        Result r = GeoFenceVerifier.evaluate(CLASSROOM, POLICY, north(150, 5), null, 0);
        assertThat(r.allowed()).isFalse();
        assertThat(r.code()).isEqualTo("ATT_OUTSIDE_CLASSROOM");
        assertThat(r.message()).isEqualTo("You are outside classroom range. Attendance cannot be marked.");
        // ...while the same point passes the campus-wide fence.
        assertThat(GeoFenceVerifier.evaluate(CAMPUS, POLICY, north(150, 5), null, 0).allowed()).isTrue();
    }

    @Test
    void accuracyBufferIsCapped_soHugeAccuracyCannotStretchTheFence() {
        // 45 m away with ±45 m accuracy: buffer capped at 10 -> 25 m allowed -> rejected
        assertThat(GeoFenceVerifier.evaluate(CLASSROOM, POLICY, north(45, 45), null, 0).allowed()).isFalse();
    }

    @Test
    void missingLocation_rejected() {
        Result r = GeoFenceVerifier.evaluate(CLASSROOM, POLICY, new Reading(null, null, null, null, NOW), null, 0);
        assertThat(r.code()).isEqualTo("ATT_LOCATION_REQUIRED");
    }

    @Test
    void mockFlag_rejected() {
        Reading r = new Reading(LAT + 1e-6, LNG + 1e-6, 5.0, true, NOW);
        assertThat(GeoFenceVerifier.evaluate(CLASSROOM, POLICY, r, null, 0).code()).isEqualTo("ATT_LOCATION_SPOOFED");
    }

    @Test
    void zeroOrMissingAccuracy_rejectedAsSpoof() {
        Reading zero = new Reading(LAT + 1e-6, LNG + 1e-6, 0.0, null, NOW);
        Reading none = new Reading(LAT + 1e-6, LNG + 1e-6, null, null, NOW);
        assertThat(GeoFenceVerifier.evaluate(CLASSROOM, POLICY, zero, null, 0).code()).isEqualTo("ATT_LOCATION_SPOOFED");
        assertThat(GeoFenceVerifier.evaluate(CLASSROOM, POLICY, none, null, 0).code()).isEqualTo("ATT_LOCATION_SPOOFED");
    }

    @Test
    void weakFix_rejected() {
        assertThat(GeoFenceVerifier.evaluate(CLASSROOM, POLICY, north(3, 120), null, 0).code())
                .isEqualTo("ATT_LOCATION_WEAK");
    }

    @Test
    void handTypedRoundCoordinates_rejected() {
        Reading typed = new Reading(33.9782, 72.9127, 5.0, null, NOW);
        assertThat(GeoFenceVerifier.evaluate(CLASSROOM, POLICY, typed, null, 0).code())
                .isEqualTo("ATT_LOCATION_SPOOFED");
    }

    @Test
    void impossibleTravel_rejected() {
        // 30 s ago the student was ~25 km away (Abbottabad direction).
        Reading previous = new Reading(34.1688, 73.2215, 10.0, false, NOW - 30_000);
        Result r = GeoFenceVerifier.evaluate(CLASSROOM, POLICY, north(5, 5), previous, 0);
        assertThat(r.allowed()).isFalse();
        assertThat(r.message()).contains("fake GPS");
    }

    @Test
    void oldPreviousFix_isIgnoredForTravelCheck() {
        Reading previous = new Reading(34.1688, 73.2215, 10.0, false, NOW - 3 * 3600_000L);
        assertThat(GeoFenceVerifier.evaluate(CLASSROOM, POLICY, north(5, 5), previous, 0).allowed()).isTrue();
    }

    @Test
    void sharedCoordinates_allowedButFlagged() {
        Result r = GeoFenceVerifier.evaluate(CLASSROOM, POLICY, north(5, 5), null, 2);
        assertThat(r.allowed()).isTrue();
        assertThat(r.riskFactors()).containsExactly("shared_gps_coordinates:2");
    }
}
