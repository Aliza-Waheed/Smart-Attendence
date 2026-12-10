package com.attendai.modules.notification;

import com.attendai.auth.EmailService;
import com.attendai.common.exception.ResourceNotFoundException;
import com.attendai.config.AppProperties;
import com.attendai.domain.notification.Notification;
import com.attendai.domain.notification.NotificationRepository;
import com.attendai.domain.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * Creates and serves in-app notifications, and (optionally) mirrors them to
 * email. Every call is best-effort: a notification failure must never break
 * attendance marking or session closing, so errors are logged and swallowed.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository repository;
    private final EmailService emailService;
    private final AppProperties props;

    /** API view of a notification. */
    public record NotificationDto(Long id, String type, String title, String message,
                                  String link, boolean read, Instant createdAt) {
        static NotificationDto from(Notification n) {
            return new NotificationDto(n.getId(), n.getType().name(), n.getTitle(), n.getMessage(),
                    n.getLink(), Boolean.TRUE.equals(n.getRead()), n.getCreatedAt());
        }
    }

    // ------------------------------------------------------------ creation

    /**
     * Notify one user in-app, and by email when {@code email} is true and
     * {@code app.attendance.notify-by-email} is enabled.
     */
    public void notify(User user, Notification.Type type, String title, String message,
                       String link, boolean email) {
        if (user == null) return;
        try {
            repository.save(Notification.builder()
                    .userId(user.getId())
                    .type(type)
                    .title(truncate(title, 200))
                    .message(truncate(message, 1000))
                    .link(link)
                    .build());
        } catch (Exception e) {
            log.warn("Could not save notification for user {}: {}", user.getId(), e.getMessage());
            return;
        }
        if (email && emailEnabled() && user.getEmail() != null) {
            emailService.sendNotificationEmail(user.getEmail(), user.getFullName(), title, message);
        }
    }

    private boolean emailEnabled() {
        return props != null && props.attendance() != null && props.attendance().notifyByEmail();
    }

    // ------------------------------------------------------------ reading

    @Transactional(readOnly = true)
    public List<NotificationDto> list(Long userId, int limit) {
        int size = Math.max(1, Math.min(limit, 100));
        return repository.findByUserIdOrderByCreatedAtDesc(userId, PageRequest.of(0, size))
                .map(NotificationDto::from)
                .getContent();
    }

    @Transactional(readOnly = true)
    public long unreadCount(Long userId) {
        return repository.countByUserIdAndReadFalse(userId);
    }

    @Transactional
    public NotificationDto markRead(Long userId, Long id) {
        Notification n = repository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification", id));
        n.setRead(true);
        return NotificationDto.from(repository.save(n));
    }

    @Transactional
    public int markAllRead(Long userId) {
        return repository.markAllRead(userId);
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max - 1) + "\u2026";
    }
}
