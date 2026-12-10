package com.attendai.modules.notification;

import com.attendai.common.response.ApiResponse;
import com.attendai.common.util.SecurityUtils;
import com.attendai.modules.notification.NotificationService.NotificationDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * The signed-in user's own notifications (any role). Users can only ever read
 * or update their own rows - every query is scoped by the JWT's user id.
 */
@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
@Tag(name = "Notifications")
public class NotificationController {

    private final NotificationService service;

    @GetMapping
    @Operation(summary = "My latest notifications, newest first")
    public ApiResponse<List<NotificationDto>> list(@RequestParam(defaultValue = "50") int limit) {
        return ApiResponse.ok(service.list(SecurityUtils.currentUserId(), limit));
    }

    @GetMapping("/unread-count")
    @Operation(summary = "Number of unread notifications (for the bell badge)")
    public ApiResponse<Map<String, Long>> unreadCount() {
        return ApiResponse.ok(Map.of("count", service.unreadCount(SecurityUtils.currentUserId())));
    }

    @PostMapping("/{id}/read")
    @Operation(summary = "Mark one notification as read")
    public ApiResponse<NotificationDto> markRead(@PathVariable Long id) {
        return ApiResponse.ok(service.markRead(SecurityUtils.currentUserId(), id));
    }

    @PostMapping("/read-all")
    @Operation(summary = "Mark all my notifications as read")
    public ApiResponse<Map<String, Integer>> markAllRead() {
        return ApiResponse.ok(Map.of("updated", service.markAllRead(SecurityUtils.currentUserId())));
    }
}
