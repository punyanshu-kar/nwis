/**
 * NWIS Spatial Proximity & GIS Engine
 * Implements spherical trigonometry (Haversine formula), geodesic distance,
 * offset well corridor scanning, and hazard density analysis.
 */
window.NWIS_SpatialEngine = {
    // Earth radius in kilometers
    EARTH_RADIUS_KM: 6371.0,

    /**
     * Compute exact Haversine geodesic distance in kilometers between two coordinates
     */
    haversineDistanceKm: function(lat1, lon1, lat2, lon2) {
        const toRad = Math.PI / 180.0;
        const dLat = (lat2 - lat1) * toRad;
        const dLon = (lon2 - lon1) * toRad;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                  Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) *
                  Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return this.EARTH_RADIUS_KM * c;
    },

    /**
     * Find all offset wells within a given radius in kilometers
     */
    findNearbyWells: function(centerLat, centerLng, radiusKm, wellsList, excludeWellId) {
        const wells = wellsList || (window.NWIS && window.NWIS.wells) || [];
        return wells
            .filter(w => !excludeWellId || (w.id !== excludeWellId && w.name !== excludeWellId && w.code !== excludeWellId))
            .map(w => {
                const dist = this.haversineDistanceKm(centerLat, centerLng, w.lat, w.lng);
                return {
                    ...w,
                    distanceKm: Math.round(dist * 100) / 100
                };
            })
            .filter(w => w.distanceKm <= radiusKm)
            .sort((a, b) => a.distanceKm - b.distanceKm);
    },

    /**
     * Look-Ahead Corridor Scan:
     * Correlates active well's current bit depth against offset wells' historical incidents
     * within a depth window (e.g. ±150m) and spatial radius.
     */
    scanLookAheadCorridor: function(activeWell, currentDepth, radiusKm, depthCorridorM) {
        const radius = radiusKm || 20.0;
        const corridor = depthCorridorM || 150.0;
        const nearby = this.findNearbyWells(activeWell.lat, activeWell.lng, radius, window.NWIS.wells, activeWell.id);
        const nearbyCodes = new Set(nearby.map(w => w.code || w.id));

        const minDepth = currentDepth - 50; // past 50m
        const maxDepth = currentDepth + corridor; // upcoming 150m

        const allEvents = (window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.events) || [];
        const correlatedEvents = allEvents.filter(e => {
            const matchesWell = nearbyCodes.has(e.well_id);
            const inCorridor = e.depth_m >= minDepth && e.depth_m <= maxDepth;
            return matchesWell && inCorridor;
        }).map(e => {
            const offsetWell = nearby.find(w => w.code === e.well_id || w.id === e.well_id);
            return {
                ...e,
                offsetWellName: offsetWell ? offsetWell.name : e.well_id,
                offsetDistanceKm: offsetWell ? offsetWell.distanceKm : 0,
                deltaDepthM: e.depth_m - currentDepth
            };
        }).sort((a, b) => {
            const aUpcoming = a.deltaDepthM >= -10;
            const bUpcoming = b.deltaDepthM >= -10;
            if (aUpcoming && !bUpcoming) return -1;
            if (!aUpcoming && bUpcoming) return 1;
            if (aUpcoming && bUpcoming) return a.deltaDepthM - b.deltaDepthM;
            return b.deltaDepthM - a.deltaDepthM;
        });



        return {
            currentDepth: currentDepth,
            lookAheadMaxDepth: maxDepth,
            nearbyWellsCount: nearby.length,
            correlatedEventsCount: correlatedEvents.length,
            events: correlatedEvents
        };
    },

    /**
     * Compute field problem density & event frequency
     */
    calculateProblemDensity: function(wellsList) {
        const wells = wellsList || (window.NWIS && window.NWIS.wells) || [];
        let totalEvents = 0;
        let totalNpt = 0;
        wells.forEach(w => {
            totalEvents += (w.nEvents || (w.problems ? w.problems.length : 0));
            totalNpt += (w.totalNptHours || 0);
        });

        return {
            totalWells: wells.length,
            totalEvents: totalEvents,
            totalNptHours: Math.round(totalNpt * 10) / 10,
            avgEventsPerWell: wells.length ? (totalEvents / wells.length).toFixed(1) : 0,
            avgNptPerWell: wells.length ? (totalNpt / wells.length).toFixed(1) : 0
        };
    }
};
