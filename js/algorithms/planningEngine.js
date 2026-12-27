/**
 * NWIS Pre-Spud Risk & Offset Interference Planning Engine
 * Replicates backend/app/services/planning_service.py
 * Evaluates anti-collision hazards, depleted pressure sinks,
 * performs IDW stratigraphy interpolation, and generates AI drilling programs.
 */
window.NWIS_PlanningEngine = {
    /**
     * Complete Pre-Spud Risk & Anti-Collision Assessment
     */
    assessProject: function(params) {
        const { wellName, lat, lng, targetFormation, plannedDepthM, wellType } = params;
        const allWells = (window.NWIS && window.NWIS.wells) || [];

        // 1. Anti-Collision & Interference Scan
        const offsetDistances = allWells.map(w => {
            const distKm = window.NWIS_SpatialEngine.haversineDistanceKm(lat, lng, w.lat, w.lng);
            const distM = distKm * 1000;
            return {
                well: w,
                distanceKm: Math.round(distKm * 100) / 100,
                distanceM: Math.round(distM)
            };
        }).sort((a, b) => a.distanceM - b.distanceM);

        const collisionWarnings = [];
        const depletionWarnings = [];

        offsetDistances.forEach(item => {
            if (item.distanceM < 500) {
                collisionWarnings.push({
                    wellName: item.well.name,
                    distanceM: item.distanceM,
                    risk: 'Critical Collision Risk',
                    severity: 'critical',
                    recommendation: `Anti-collision survey required before spudding. Offset well ${item.well.name} is only ${item.distanceM}m away.`
                });
            } else if (item.distanceM < 2500 && item.well.status === 'completed') {
                depletionWarnings.push({
                    wellName: item.well.name,
                    distanceKm: item.distanceKm,
                    risk: 'Reservoir Pressure Depletion / Differential Sticking Sink',
                    severity: 'high',
                    recommendation: `Producing offset well ${item.well.name} within ${item.distanceKm} km. Expect localized pressure drop of 1.2-1.8 ppg; risk of differential sticking across reservoir sands.`
                });
            }
        });

        // 2. IDW (Inverse Distance Weighting) Stratigraphic Top Interpolation
        // Select nearest 4 offset wells with formation tops
        const nearestWells = offsetDistances.slice(0, 4).map(item => item.well);
        const masterFms = (window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.formationsMaster) || [];

        const interpolatedStratigraphy = masterFms.map(mf => {
            let weightedTop = 0;
            let weightedBottom = 0;
            let totalWeight = 0;

            nearestWells.forEach(w => {
                const distKm = Math.max(0.1, window.NWIS_SpatialEngine.haversineDistanceKm(lat, lng, w.lat, w.lng));
                const weight = 1.0 / (distKm * distKm); // inverse square distance

                const wf = w.formations && w.formations.find(f => f.name === mf.name || f.name.includes(mf.name.split('/')[0]));
                if (wf) {
                    weightedTop += wf.top * weight;
                    weightedBottom += wf.bottom * weight;
                    totalWeight += weight;
                }
            });

            const estTop = totalWeight > 0 ? Math.round(weightedTop / totalWeight) : mf.top;
            const estBottom = totalWeight > 0 ? Math.round(weightedBottom / totalWeight) : mf.bottom;
            const confidence = Math.min(95, Math.max(70, Math.round(96 - (offsetDistances[0].distanceKm * 2.5))));

            return {
                name: mf.name,
                top: estTop,
                bottom: estBottom,
                thickness: estBottom - estTop,
                lithology: mf.lithology,
                color: mf.color,
                knownRisk: mf.risk,
                confidencePct: confidence
            };
        });

        // 3. AI Casing Program Recommendation
        // Conductor -> Surface (below unconsolidated alluvium) -> Intermediate (isolating Tipam/Girujan) -> Production (landing in reservoir)
        const girujanTop = (interpolatedStratigraphy.find(f => f.name.includes('Girujan')) || { bottom: 1700 }).bottom;
        const tipamBottom = (interpolatedStratigraphy.find(f => f.name.includes('Tipam')) || { bottom: 2250 }).bottom;

        const casingProgram = [
            { type: 'Conductor', size: '20"', setDepth: 60, holeSize: '26"', reason: 'Isolate shallow unconsolidated surface gravels' },
            { type: 'Surface Casing', size: '13-3/8"', setDepth: Math.round(interpolatedStratigraphy[0].bottom || 250), holeSize: '17-1/2"', reason: 'Protect shallow freshwater sands and anchor blowout preventer' },
            { type: 'Intermediate Casing', size: '9-5/8"', setDepth: tipamBottom, holeSize: '12-1/4"', reason: 'Casing seat below Tipam Sandstone to case off lost circulation and swelling clay zones' },
            { type: 'Production Casing', size: '7"', setDepth: plannedDepthM, holeSize: '8-1/2"', reason: 'Production string across target reservoir with gas-tight premium connections' }
        ];

        // 4. AI Mud Program Recommendation
        const mudProgram = [
            { section: '0 - 250 m', mudType: 'Spud Gel / Water', mw: '8.6 - 9.0 ppg', rheology: 'Visc 45-55 sec', remarks: 'High flow rate for hole cleaning in loose gravel' },
            { section: `250 - ${girujanTop} m`, mudType: 'KCl / PHPA Polymer', mw: '9.8 - 10.4 ppg', rheology: 'PV 14-18, YP 18-22', remarks: 'Maintain 5-7% KCl for smectite clay inhibition' },
            { section: `${girujanTop} - ${tipamBottom} m`, mudType: 'Low-Solids Non-Dispersed', mw: '10.2 - 10.6 ppg', rheology: 'Fluid Loss < 5 ml', remarks: 'Pre-treat with 15 ppb sized CaCO3 before entering Tipam' },
            { section: `${tipamBottom} - ${plannedDepthM} m`, mudType: 'Inhibited Polymer / Synthetic', mw: '12.4 - 13.0 ppg', rheology: 'Visc 55-65 sec', remarks: 'High mud weight to balance Barail coal kicks and overpressure' }
        ];

        // 5. Overall Risk Score
        let riskScore = 4.5;
        if (collisionWarnings.length > 0) riskScore += 3.0;
        if (depletionWarnings.length > 0) riskScore += 1.5;
        if (plannedDepthM > 3500) riskScore += 1.0;
        riskScore = Math.min(9.8, Math.max(2.5, Math.round(riskScore * 10) / 10));

        return {
            wellName: wellName || 'Assam New Well',
            lat: lat,
            lng: lng,
            targetFormation: targetFormation,
            plannedDepthM: plannedDepthM,
            riskScore: riskScore,
            riskRating: riskScore > 7.0 ? 'High' : (riskScore > 5.0 ? 'Medium' : 'Low'),
            nearestOffsets: offsetDistances.slice(0, 5),
            collisionWarnings: collisionWarnings,
            depletionWarnings: depletionWarnings,
            stratigraphy: interpolatedStratigraphy,
            casingProgram: casingProgram,
            mudProgram: mudProgram
        };
    }
};
