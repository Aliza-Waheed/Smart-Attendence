package com.attendai.modules.campus;

import com.attendai.common.response.ApiResponse;
import com.attendai.config.AppProperties;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Campus geofence configuration for the dashboards' map (centre point, campus
 * radius and the default classroom radius). Read-only; any signed-in user.
 */
@RestController
@RequestMapping("/api/campus")
@RequiredArgsConstructor
@Tag(name = "Campus")
public class CampusController {

    private final AppProperties props;

    public record CampusInfo(String name, double latitude, double longitude, int radiusMeters,
                             int defaultClassroomRadiusMeters, int maxAccuracyMeters) {}

    @GetMapping
    @Operation(summary = "Campus centre + geofence settings (University of Haripur by default)")
    public ApiResponse<CampusInfo> campus() {
        var g = props.geofence();
        return ApiResponse.ok(new CampusInfo(g.campusName(), g.latitude(), g.longitude(), g.radiusMeters(),
                g.defaultClassroomRadiusMeters(), g.maxAccuracyMeters()));
    }
}
