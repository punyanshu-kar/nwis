/**
 * NWIS eRTMAC Real-Time Drilling Telemetry & Horizon Correlator
 * Replicates backend/app/services/ertmac_service.py & ml/anomaly_detector.py
 * Simulates real-time sensor streams, detects telemetry anomalies,
 * and tracks the look-ahead offset hazard corridor in real time.
 */
window.NWIS_ERTMAC = {
    activeInterval: null,
    isStreaming: false,

    // Real-time telemetry state
    state: {
        wellId: 'NHK-121',
        bitDepth: 3120,
        rop: 9.8,
        wob: 14.2,
        rpm: 105,
        torque: 13.8,
        spp: 2380,
        mudWeight: 10.6,
        ecd: 11.1,
        totalGas: 0.8,
        flowIn: 440,
        flowOut: 438,
        pitVolume: 120.0,
        activeFormation: 'Tipam Sandstone',
        anomalies: [],
        lookAheadAlert: null
    },

    /**
     * Advance drilling bit depth and synthesize synchronized sensor values
     */
    stepDrilling: function(stepMeters) {
        const step = stepMeters || 1.0;
        this.state.bitDepth = Math.round((this.state.bitDepth + step) * 10) / 10;

        const well = (window.NWIS && window.NWIS.utils && window.NWIS.utils.getActiveWell()) || {};
        const formations = well.formations || ((window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.formationsMaster) || []);

        const activeFm = formations.find(f => this.state.bitDepth >= f.top && this.state.bitDepth <= f.bottom) ||
                         formations[formations.length - 1];
        this.state.activeFormation = activeFm ? activeFm.name : 'Tipam Sandstone';

        // Look-Ahead Offset Correlator (±150m)
        this.evaluateLookAheadCorridor();

        const activeHazard = (this.state.lookAheadAlert && Math.abs(this.state.lookAheadAlert.deltaDepthM) <= 12)
            ? this.state.lookAheadAlert
            : null;
        this.state.activeHazardMatch = activeHazard;

        // Sensor noise & physical simulation
        const noise = (min, max) => min + Math.random() * (max - min);

        if (activeHazard) {
            const hType = (activeHazard.eventType || '').toUpperCase();
            if (hType.includes('KICK')) {
                // Gas influx: gas surges, positive pit gain, elevated pressure
                this.state.totalGas = Math.round(noise(3.2, 4.8) * 10) / 10;
                this.state.flowOut = this.state.flowIn + Math.round(noise(6, 12));
                this.state.spp = Math.round(noise(2580, 2750));
                this.state.rop = Math.round(noise(12.0, 16.0) * 10) / 10;
                this.state.torque = Math.round(noise(14.0, 17.0) * 10) / 10;
            } else if (hType.includes('STUCK') || hType.includes('PIPE')) {
                // Pipe sticking: massive torque spike, drilling stalled, overpull precursor
                this.state.torque = Math.round(noise(18.5, 22.0) * 10) / 10;
                this.state.rop = Math.round(noise(0.5, 2.0) * 10) / 10;
                this.state.wob = Math.round(noise(19.0, 24.0) * 10) / 10;
                this.state.rpm = Math.round(noise(35, 50));
                this.state.flowOut = this.state.flowIn - Math.round(noise(1, 3));
            } else if (hType.includes('LOSS')) {
                // Mud loss: flow out drops significantly below flow in, SPP drops
                this.state.flowOut = this.state.flowIn - Math.round(noise(8, 16));
                this.state.spp = Math.round(noise(1950, 2150));
                this.state.rop = Math.round(noise(14.0, 19.0) * 10) / 10;
                this.state.torque = Math.round(noise(11.0, 13.5) * 10) / 10;
            } else if (hType.includes('OVERPRESSURE')) {
                // Overpressured pore pressure transition
                this.state.totalGas = Math.round(noise(2.2, 3.4) * 10) / 10;
                this.state.torque = Math.round(noise(16.5, 19.5) * 10) / 10;
                this.state.spp = Math.round(noise(2650, 2850));
                this.state.flowOut = this.state.flowIn + Math.round(noise(2, 5));
            } else if (hType.includes('TORQUE')) {
                this.state.torque = Math.round(noise(18.0, 21.5) * 10) / 10;
                this.state.rop = Math.round(noise(4.0, 7.5) * 10) / 10;
            } else {
                this.state.torque = Math.round(noise(16.0, 19.0) * 10) / 10;
                this.state.totalGas = Math.round(noise(1.2, 2.0) * 10) / 10;
            }
        } else if (this.state.activeFormation.includes('Tipam')) {
            // Highly permeable sandstone -> moderate ROP, potential seepage
            this.state.rop = Math.round(noise(11.0, 16.5) * 10) / 10;
            this.state.torque = Math.round(noise(11.5, 14.5) * 10) / 10;
            this.state.spp = Math.round(noise(2200, 2400));
            this.state.totalGas = Math.round(noise(0.4, 1.2) * 10) / 10;
            this.state.flowOut = this.state.flowIn - Math.round(noise(0, 3));
        } else if (this.state.activeFormation.includes('Girujan')) {
            // Swelling clay -> lower ROP, higher torque, tight spots
            this.state.rop = Math.round(noise(5.0, 8.5) * 10) / 10;
            this.state.torque = Math.round(noise(13.5, 16.0) * 10) / 10;
            this.state.spp = Math.round(noise(2450, 2600));
            this.state.totalGas = Math.round(noise(0.2, 0.6) * 10) / 10;
            this.state.flowOut = this.state.flowIn;
        } else if (this.state.activeFormation.includes('Barail')) {
            // Coal & overpressure -> variable ROP, gas baseline, elevated torque
            this.state.rop = Math.round(noise(8.0, 13.0) * 10) / 10;
            this.state.torque = Math.round(noise(13.5, 16.2) * 10) / 10;
            this.state.spp = Math.round(noise(2400, 2550));
            this.state.totalGas = Math.round(noise(0.7, 1.4) * 10) / 10;
            this.state.flowOut = this.state.flowIn;
        } else {
            this.state.rop = Math.round(noise(9.0, 13.0) * 10) / 10;
            this.state.torque = Math.round(noise(12.0, 14.5) * 10) / 10;
            this.state.spp = Math.round(noise(2300, 2480));
            this.state.totalGas = Math.round(noise(0.4, 0.9) * 10) / 10;
            this.state.flowOut = this.state.flowIn;
        }

        this.state.ecd = Math.round((this.state.mudWeight + (this.state.flowIn / 1000) * 0.8) * 10) / 10;

        // Anomaly Evaluation
        this.evaluateAnomalies();

        return this.state;
    },


    /**
     * Anomaly Detector: flags sensor threshold transgressions
     */
    evaluateAnomalies: function() {
        const anomalies = [];

        // 1. Torque Spike
        if (this.state.torque > 16.5) {
            anomalies.push({
                type: 'torque_spike',
                severity: 'high',
                message: `Torque spike detected: ${this.state.torque} kft-lb. Formation pack-off or coal streak caving precursor.`
            });
        }

        // 2. Flow Out > Flow In (Influx precursor)
        if (this.state.flowOut - this.state.flowIn > 5) {
            anomalies.push({
                type: 'gas_kick',
                severity: 'critical',
                message: `Pit gain / positive flow delta (+${this.state.flowOut - this.state.flowIn} GPM). Possible kick influx.`
            });
        }

        // 3. Flow In > Flow Out (Mud loss precursor)
        if (this.state.flowIn - this.state.flowOut > 6) {
            anomalies.push({
                type: 'mud_loss',
                severity: 'high',
                message: `Loss of returns detected (-${this.state.flowIn - this.state.flowOut} GPM). Seepage into high permeability sand.`
            });
        }

        // 4. Gas Spike
        if (this.state.totalGas > 2.5) {
            anomalies.push({
                type: 'overpressure_gas',
                severity: 'critical',
                message: `Elevated connection gas: ${this.state.totalGas}%. Hydrocarbon show in ${this.state.activeFormation}.`
            });
        }

        this.state.anomalies = anomalies;
    },

    /**
     * Look-Ahead Hazard Horizon Correlator
     */
    evaluateLookAheadCorridor: function() {
        const well = (window.NWIS && window.NWIS.utils && window.NWIS.utils.getActiveWell()) || {};
        if (!well.lat) return;

        const scan = window.NWIS_SpatialEngine.scanLookAheadCorridor(well, this.state.bitDepth, 20.0, 150.0);
        if (scan.events.length > 0) {
            const targetDepth = window.NWIS_Pages && window.NWIS_Pages.liveWell && window.NWIS_Pages.liveWell.targetScenarioDepth;
            let nextEvent = null;
            if (targetDepth) {
                nextEvent = scan.events.find(e => Math.abs(e.depth_m - targetDepth) <= 8);
            }
            if (!nextEvent) {
                nextEvent = scan.events[0];
            }

            this.state.lookAheadAlert = {
                title: `Offset Hazard in ${Math.round(nextEvent.deltaDepthM)} m`,
                offsetWell: nextEvent.offsetWellName,
                distanceKm: nextEvent.offsetDistanceKm,
                eventType: nextEvent.event_type || nextEvent.type,
                depth: nextEvent.depth_m,
                deltaDepthM: nextEvent.deltaDepthM,
                severity: nextEvent.severity || 'high',
                description: nextEvent.description,
                mitigation: nextEvent.mitigation,
                lessonLearned: nextEvent.lesson_learned || nextEvent.lessonLearned
            };
        } else {
            this.state.lookAheadAlert = null;
        }
    },

    /**
     * Jump bit depth to any exact depth (e.g. for scenario approach)
     */
    jumpToDepth: function(depthM) {
        this.state.bitDepth = Math.max(0, Math.round(depthM * 10) / 10);
        return this.stepDrilling(0);
    },

    /**
     * Jump bit depth to specific geological test horizons
     */
    jumpToHorizon: function(horizonKey) {
        if (horizonKey === 'girujan_stuck') {
            this.state.bitDepth = 1500;
        } else if (horizonKey === 'tipam_loss') {
            this.state.bitDepth = 1910;
        } else if (horizonKey === 'barail_kick') {
            this.state.bitDepth = 2841;
        }
        return this.stepDrilling(0);
    }

};
