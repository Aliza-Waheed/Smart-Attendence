-- V9__classroom_geofence_and_notifications.sql
--
-- 1) Per-classroom geofence. A teacher pins the classroom location + radius
--    (typically 10-20 m) when creating a session. When set, students must be
--    inside that circle (not just on campus) to mark attendance.
ALTER TABLE attendance_sessions ADD COLUMN classroom_name          VARCHAR(120) NULL;
ALTER TABLE attendance_sessions ADD COLUMN classroom_latitude      DOUBLE       NULL;
ALTER TABLE attendance_sessions ADD COLUMN classroom_longitude     DOUBLE       NULL;
ALTER TABLE attendance_sessions ADD COLUMN classroom_radius_meters INT          NULL;

-- 2) Store the reported location on every attempt. Used for anti-spoofing:
--    impossible-travel detection and "many students, identical coordinates".
ALTER TABLE attendance_attempts ADD COLUMN latitude          DOUBLE NULL;
ALTER TABLE attendance_attempts ADD COLUMN longitude         DOUBLE NULL;
ALTER TABLE attendance_attempts ADD COLUMN location_accuracy DOUBLE NULL;
ALTER TABLE attendance_attempts ADD COLUMN distance_meters   DOUBLE NULL;

-- 3) In-app notifications (attendance confirmations, absent / late alerts,
--    low-attendance warnings, "class is live" pings).
CREATE TABLE notifications (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id     BIGINT        NOT NULL,
    type        VARCHAR(40)   NOT NULL,
    title       VARCHAR(200)  NOT NULL,
    message     VARCHAR(1000) NOT NULL,
    link        VARCHAR(255)  NULL,
    is_read     BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at  DATETIME(6)   NOT NULL,
    updated_at  DATETIME(6)   NOT NULL,
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at);
