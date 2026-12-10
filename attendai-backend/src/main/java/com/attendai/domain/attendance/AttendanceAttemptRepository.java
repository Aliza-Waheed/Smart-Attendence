package com.attendai.domain.attendance;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface AttendanceAttemptRepository extends JpaRepository<AttendanceAttempt, Long> {

    @Modifying
    @Query("delete from AttendanceAttempt a where a.challenge.id in (select c.id from AttendanceChallenge c where c.session.id = :sessionId)")
    void deleteBySessionId(@Param("sessionId") Long sessionId);

    Page<AttendanceAttempt> findByStudentIdOrderByAttemptedAtDesc(Long studentId, Pageable pageable);

    long countByStudentIdAndAttemptedAtAfter(Long studentId, Instant since);

    long countByStudentIdAndResultAndAttemptedAtAfter(Long studentId, AttemptResult result, Instant since);

    /** Student's most recent attempt that carried a location (for impossible-travel checks). */
    Optional<AttendanceAttempt> findFirstByStudentIdAndLatitudeIsNotNullOrderByAttemptedAtDesc(Long studentId);

    /**
     * How many OTHER students already submitted the exact same (rounded) point
     * for this challenge - a typical sign of one spoofed location being shared.
     */
    @Query("select count(distinct a.student.id) from AttendanceAttempt a "
            + "where a.challenge.id = :challengeId and a.student.id <> :studentId "
            + "and a.latitude = :lat and a.longitude = :lng")
    long countOtherStudentsAtSamePoint(@Param("challengeId") Long challengeId,
                                       @Param("studentId") Long studentId,
                                       @Param("lat") Double lat,
                                       @Param("lng") Double lng);
}
