package com.attendai.domain.notification;

import com.attendai.common.audit.Auditable;
import jakarta.persistence.*;
import lombok.*;

/**
 * An in-app notification for one user (bell icon / Notifications page).
 * Created automatically by the attendance pipeline - e.g. "Attendance marked",
 * "You were marked ABSENT", "Your attendance is below 75%", "Class is live".
 */
@Entity
@Table(
        name = "notifications",
        indexes = @Index(name = "idx_notifications_user_created", columnList = "user_id, created_at")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Notification extends Auditable {

    /** What triggered the notification - drives the icon/colour in the UI. */
    public enum Type { ATTENDANCE_MARKED, LATE, ABSENT, LOW_ATTENDANCE, SESSION_LIVE, FLAGGED, INFO }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Recipient (users.id - not student/teacher id). */
    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private Type type;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(nullable = false, length = 1000)
    private String message;

    /** Optional in-app route to open when clicked, e.g. /student/attendance. */
    @Column(length = 255)
    private String link;

    @Column(name = "is_read", nullable = false)
    @Builder.Default
    private Boolean read = false;
}
