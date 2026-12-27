/**
 * NWIS V2.0 — Live Well Monitor (eRTMAC Telemetry Console)
 * Fully functional real-time telemetry streaming engine
 * Replicates backend/app/services/ertmac_service.py & spatial look-ahead correlator.
 * 
 * Features:
 *  - Live WITSML sensor streaming (ROP, WOB, RPM, Torque, SPP, Mud Weight, ECD, Gas, Flow)
 *  - Vertical Borehole Strata Column showing real-time penetration decreasing deeper into formations
 *  - Proactive Look-Ahead Hazard Horizon detection (±150m offset corridor matching)
 *  - Synchronous Real-Time Countdown: Distance to Hazard decreasing dynamically
 *  - 20m Hazard Proximity Warning: Synthesized Audio Buzzer + Prominent On-Screen Popup
 *  - 10m Critical Hazard Alarm: Rapid Siren Buzzer + Flashing Emergency On-Screen Popup
 *  - Active Hazard Match at 0m: Large Animated Hazardous Symbol & historical incident details
 *  - All drilling mechanics, hydraulics, geology, and gas chromatograph tightly coupled
 */
window.NWIS_Pages = window.NWIS_Pages || {};

window.NWIS_Pages.liveWell = {
    streamingInterval: null,
    isStreaming: false,
    speedMultiplier: 1,
    audioCtx: null,
    targetScenarioDepth: 2845,
    alerted20mForEventId: null,
    alerted10mForEventId: null,
    activeModalType: null,

    /**
     * Web Audio API Synthesizer Context
     */
    getAudioContext: function() {
        try {
            if (!this.audioCtx) {
                const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
                if (AudioCtxClass) {
                    this.audioCtx = new AudioCtxClass();
                }
            }
            if (this.audioCtx && this.audioCtx.state === 'suspended') {
                this.audioCtx.resume();
            }
            return this.audioCtx;
        } catch (e) {
            console.warn('AudioContext initialization error:', e);
            return null;
        }
    },

    /**
     * Synthesized Dual-Tone Industrial Hazard Buzzer Alarms
     */
    playBuzzer: function(type) {
        try {
            if (window.NWIS && window.NWIS.settings && window.NWIS.settings.audioAlert === false) {
                return;
            }
            const ctx = this.getAudioContext();
            if (!ctx) return;
            const now = ctx.currentTime;

            if (type === 'warning_20m') {
                // Two distinct alert beeps (740Hz -> 880Hz sawtooth wave)
                [0, 0.20].forEach(delay => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sawtooth';
                    osc.frequency.setValueAtTime(740, now + delay);
                    osc.frequency.linearRampToValueAtTime(880, now + delay + 0.14);

                    gain.gain.setValueAtTime(0.28, now + delay);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.15);

                    osc.connect(gain);
                    gain.connect(ctx.destination);

                    osc.start(now + delay);
                    osc.stop(now + delay + 0.16);
                });
            } else if (type === 'critical_10m') {
                // Urgent 4-pulse rapid siren alarm (alternating 960Hz and 1260Hz square wave)
                [0, 0.11, 0.22, 0.33, 0.44].forEach((delay, idx) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'square';
                    const freq = (idx % 2 === 0) ? 960 : 1260;
                    osc.frequency.setValueAtTime(freq, now + delay);

                    gain.gain.setValueAtTime(0.35, now + delay);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.08);

                    osc.connect(gain);
                    gain.connect(ctx.destination);

                    osc.start(now + delay);
                    osc.stop(now + delay + 0.09);
                });
            }
        } catch (err) {
            console.warn('Audio Buzzer Notice:', err);
        }
    },

    /**
     * Manual tester for audio buzzer (triggered by header button)
     */
    testBuzzerSound: function() {
        this.getAudioContext();
        this.playBuzzer('warning_20m');
        setTimeout(() => {
            this.playBuzzer('critical_10m');
        }, 600);
        if (window.NWIS && window.NWIS.utils) {
            window.NWIS.utils.showToast('Hazard Audio Buzzer Tested (20m Warning & 10m Critical Siren)', 'info');
        }
    },

    /**
     * Geological Properties lookup per stratigraphy
     */
    getFormationGeology: function(fmName) {
        const name = String(fmName || '').toLowerCase();
        if (name.includes('alluvium') || name.includes('dihing')) {
            return { porosity: 28, perm: 450, pp: 0.433, lithology: 'Unconsolidated Sands, Gravel, Clay', risk: 'Shallow caving, seepage' };
        }
        if (name.includes('namsang')) {
            return { porosity: 25, perm: 320, pp: 0.438, lithology: 'Sandstone with Claystone Streaks', risk: 'Unconsolidated sands' };
        }
        if (name.includes('girujan')) {
            return { porosity: 12, perm: 2, pp: 0.450, lithology: 'Thick Swelling Claystone / Mudstone', risk: 'Clay swelling, tight hole, stuck pipe' };
        }
        if (name.includes('tipam')) {
            return { porosity: 24, perm: 280, pp: 0.442, lithology: 'Massive Permeable Sandstone', risk: 'Lost circulation in high-permeability sands' };
        }
        if (name.includes('bokabil') || name.includes('surma')) {
            return { porosity: 16, perm: 45, pp: 0.470, lithology: 'Interbedded Sandstone & Marine Shale', risk: 'Shale instability' };
        }
        if (name.includes('barail')) {
            return { porosity: 18, perm: 85, pp: 0.585, lithology: 'Sandstone-Shale with Coal Seams', risk: 'Gas kicks, overpressure, coal-related torque' };
        }
        if (name.includes('kopili')) {
            return { porosity: 8, perm: 0.5, pp: 0.520, lithology: 'Fissile Marine Shale', risk: 'Shale sloughing, wellbore collapse' };
        }
        if (name.includes('sylhet') || name.includes('limestone')) {
            return { porosity: 10, perm: 15, pp: 0.465, lithology: 'Massive Crystalline Limestone', risk: 'Vugular loss zones' };
        }
        return { porosity: 20, perm: 120, pp: 0.450, lithology: 'Interbedded Sandstone & Shale', risk: 'Standard drilling horizon' };
    },

    render: function(container) {
        this.stopStreaming();

        const well = (window.NWIS && window.NWIS.utils && window.NWIS.utils.getActiveWell()) || {};
        const ertmac = window.NWIS_ERTMAC || { state: {} };
        const state = ertmac.state;

        // Reset alarm tracker flags
        this.alerted20mForEventId = null;
        this.alerted10mForEventId = null;
        this.activeModalType = null;
        this.targetScenarioDepth = 2845;

        // Initialize state to start 25m before Barail Gas Kick (2,820m) for interactive live simulation demo
        if (!state.bitDepth || Math.abs(state.bitDepth - 2820) >= 300 || state.wellId !== well.id) {
            state.wellId = well.id || 'NHK-121';
            state.bitDepth = 2820;
            state.mudWeight = well.mudWeight || 10.6;
            ertmac.stepDrilling(0);
        }

        const depth = state.bitDepth || 2820;
        const target = well.targetDepth || 3465;
        const progress = Math.min(100, Math.max(0, Math.round((depth / target) * 100)));
        const remaining = Math.max(0, Math.round(target - depth));

        // Formations for this well
        const formations = well.formations || ((window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.formationsMaster) || []);
        const activeFm = formations.find(f => depth >= f.top && depth <= f.bottom) || formations[formations.length - 1] || { name: 'Barail Group', top: 2634, bottom: 3308, color: '#CD853F' };
        const geo = this.getFormationGeology(activeFm.name);

        // Look-ahead scan
        const lookAhead = window.NWIS_SpatialEngine ? window.NWIS_SpatialEngine.scanLookAheadCorridor(well, depth, 20.0, 150.0) : { events: [] };
        let nextHazard = null;
        if (this.targetScenarioDepth) {
            nextHazard = lookAhead.events.find(e => Math.abs(e.depth_m - this.targetScenarioDepth) <= 8);
        }
        if (!nextHazard) nextHazard = lookAhead.events[0];

        // Mechanics percentages (safe limits)
        const ropPct = Math.min(100, Math.round(((state.rop || 11.4) / 25) * 100));
        const wobPct = Math.min(100, Math.round(((state.wob || 14.2) / 25) * 100));
        const rpmPct = Math.min(100, Math.round(((state.rpm || 105) / 160) * 100));
        const torquePct = Math.min(100, Math.round(((state.torque || 13.8) / 22) * 100));

        // Hydraulics delta
        const flowIn = state.flowIn || 440;
        const flowOut = state.flowOut || 438;
        const flowDelta = flowOut - flowIn;
        const spp = state.spp || 2380;
        const sppPct = Math.min(100, Math.round((spp / 3500) * 100));
        const totalGas = state.totalGas || 0.8;
        const gasPct = Math.min(100, Math.round((totalGas / 3.0) * 100));

        // Generate proportional strata layers
        const strataLayersHtml = formations.map(f => {
            const span = (f.bottom - f.top);
            const heightPct = Math.max(8, Math.min(40, Math.round((span / target) * 100)));
            return `<div class="strata-layer" style="height: ${heightPct}%; background: ${f.color || '#E8A838'}; opacity: 0.85;" title="${f.name} (${f.top}-${f.bottom}m)"></div>`;
        }).join('');

        let html = `
            <style>
                .live-grid-top { display: grid; grid-template-columns: 1.25fr 1fr 1fr; gap: 20px; margin-bottom: 20px; }
                .live-grid-gauges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; margin-bottom: 20px; }
                
                .metric-card {
                    background: #FFFFFF;
                    border: 1px solid #E2E8F0;
                    border-radius: 14px;
                    padding: 20px 22px;
                    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 4px 12px rgba(15, 23, 42, 0.03);
                    display: flex;
                    flex-direction: column;
                    justify-content: flex-start;
                    gap: 10px;
                }
                
                .metric-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 12px;
                }
                
                .metric-title {
                    font-size: 13px;
                    font-weight: 700;
                    color: #475569;
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                    margin: 0;
                }
                
                .metric-value-row {
                    display: flex;
                    align-items: baseline;
                    gap: 8px;
                    margin-bottom: 8px;
                }
                
                .metric-huge {
                    font-size: 28px;
                    font-weight: 800;
                    color: #111827;
                    line-height: 1.1;
                }
                
                .metric-unit {
                    font-size: 14px;
                    font-weight: 600;
                    color: #6B7280;
                }

                .gauge-bar-track {
                    width: 100%;
                    height: 8px;
                    background: #F3F4F6;
                    border-radius: 999px;
                    overflow: hidden;
                    position: relative;
                }
                
                .gauge-bar-fill {
                    height: 100%;
                    border-radius: 999px;
                    transition: width 0.3s ease, background-color 0.3s ease;
                }

                .multizone-track {
                    width: 100%;
                    height: 9px;
                    border-radius: 999px;
                    background: linear-gradient(to right, #22C55E 0%, #22C55E 70%, #F59E0B 70%, #F59E0B 88%, #EF4444 88%, #EF4444 100%);
                    position: relative;
                    margin-top: 8px;
                }
                
                .multizone-needle {
                    position: absolute;
                    top: -3px;
                    width: 4px;
                    height: 15px;
                    background: #111827;
                    border-radius: 2px;
                    box-shadow: 0 1px 3px rgba(0,0,0,0.4);
                    transition: left 0.3s ease;
                    transform: translateX(-50%);
                }

                .flow-balance-track {
                    width: 100%;
                    height: 12px;
                    background: #F3F4F6;
                    border-radius: 999px;
                    position: relative;
                    margin-top: 8px;
                    border: 1px solid #E5E7EB;
                }
                
                .flow-balance-center {
                    position: absolute;
                    left: 50%;
                    top: 0;
                    bottom: 0;
                    width: 2px;
                    background: #9CA3AF;
                }
                
                .flow-balance-marker {
                    position: absolute;
                    top: -2px;
                    width: 16px;
                    height: 16px;
                    border-radius: 50%;
                    background: #3B82F6;
                    border: 2px solid #FFFFFF;
                    box-shadow: 0 1px 3px rgba(0,0,0,0.3);
                    transform: translateX(-50%);
                    transition: left 0.3s ease, background 0.3s ease;
                }

                .borehole-container {
                    display: flex;
                    align-items: flex-start;
                    gap: 20px;
                    background: transparent;
                    padding: 4px 0 0 0;
                    margin-top: 4px;
                }
                
                .strata-column-wrap {
                    position: relative;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    flex-shrink: 0;
                }

                .strata-column {
                    width: 46px;
                    height: 200px;
                    border-radius: 14px;
                    overflow: hidden;
                    display: flex;
                    flex-direction: column;
                    border: 2px solid #CBD5E1;
                    position: relative;
                    background: #FFFFFF;
                    box-shadow: inset 0 2px 6px rgba(0,0,0,0.08), 0 2px 8px rgba(0,0,0,0.03);
                    flex-shrink: 0;
                }
                
                .strata-layer {
                    width: 100%;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.4);
                    transition: opacity 0.2s;
                }
                
                .drill-string-line {
                    position: absolute;
                    top: 0;
                    left: 50%;
                    width: 6px;
                    transform: translateX(-50%);
                    background: linear-gradient(90deg, #475569, #F1F5F9 50%, #64748B);
                    box-shadow: 0 0 6px rgba(0,0,0,0.25);
                    border-radius: 3px 3px 0 0;
                    transition: height 0.3s ease;
                    z-index: 4;
                }
                
                .drill-bit-cursor {
                    position: absolute;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    width: 22px;
                    height: 14px;
                    background: linear-gradient(180deg, #2563EB 0%, #1D4ED8 100%);
                    border-radius: 3px 3px 6px 6px;
                    border: 2px solid #FFFFFF;
                    box-shadow: 0 0 10px rgba(37, 99, 235, 0.8), 0 2px 6px rgba(0,0,0,0.25);
                    transition: top 0.3s ease;
                    z-index: 5;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .drill-bit-cursor.hazard-active {
                    background: linear-gradient(180deg, #DC2626 0%, #B91C1C 100%) !important;
                    box-shadow: 0 0 14px rgba(220, 38, 38, 0.9), 0 0 4px #FFFFFF !important;
                    animation: bit-hazard-glow 0.8s infinite alternate;
                }

                @keyframes bit-hazard-glow {
                    from { transform: translate(-50%, -50%) scale(1); }
                    to { transform: translate(-50%, -50%) scale(1.18); }
                }

                .drill-bit-cursor::after {
                    content: '';
                    width: 5px;
                    height: 5px;
                    border-radius: 50%;
                    background: #93C5FD;
                    box-shadow: 0 0 6px #60A5FA;
                }

                .drill-bit-cursor.hazard-active::after {
                    background: #FEE2E2 !important;
                    box-shadow: 0 0 6px #EF4444 !important;
                }

                .strata-ticks {
                    height: 200px;
                    display: flex;
                    flex-direction: column;
                    justify-content: space-between;
                    font-size: 12px;
                    font-weight: 600;
                    color: #64748B;
                    line-height: 1;
                    padding: 2px 0;
                    user-select: none;
                }

                .strata-legend {
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    justify-content: space-between;
                    height: 200px;
                    padding: 2px 0;
                }

                @keyframes hazard-pulse {
                    0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.7); }
                    70% { box-shadow: 0 0 0 12px rgba(239, 68, 68, 0); }
                    100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
                }

                .hazard-symbol-box {
                    width: 44px;
                    height: 44px;
                    min-width: 44px;
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }

                .hazard-symbol-box.active-pulse {
                    animation: hazard-pulse 1.4s infinite;
                }

                .pulsing-dot-active {
                    animation: pulse 1s infinite;
                }

                /* Proximity Modal Animations */
                @keyframes modalFadeIn {
                    from { opacity: 0; transform: scale(0.95) translateY(12px); }
                    to { opacity: 1; transform: scale(1) translateY(0); }
                }

                @keyframes criticalModalPulse {
                    0% { box-shadow: 0 25px 60px -15px rgba(220, 38, 38, 0.45), 0 0 0 2px #DC2626; }
                    100% { box-shadow: 0 35px 80px -10px rgba(220, 38, 38, 0.75), 0 0 0 4px #EF4444; }
                }

                @media (max-width: 1100px) {
                    .live-grid-gauges { grid-template-columns: repeat(2, 1fr); }
                    .live-grid-top { grid-template-columns: 1fr; }
                }
                @media (max-width: 700px) {
                    .live-grid-gauges { grid-template-columns: 1fr; }
                }
            </style>

            <!-- Top Header & Simulator Controls -->
            <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 14px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <h1 style="font-size: 22px; font-weight: 700; color: #111827; margin: 0;">Live Well Monitor</h1>
                    <span class="frosted-chip"><strong>${well.name || 'NHK-121'}</strong> (${well.field || 'Naharkatiya'})</span>
                    <span style="background: #DCFCE7; color: #166534; padding: 4px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 600; display: inline-flex; align-items: center; gap: 6px;">
                        <span style="width: 7px; height: 7px; background: #22C55E; border-radius: 50%; display: inline-block;"></span>
                        ${(well.status || 'drilling').toUpperCase()}
                    </span>
                </div>
                
                <!-- Telemetry Simulation Workflow Controls -->
                <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                    <!-- Scenario Approach Selector -->
                    <div style="display: inline-flex; align-items: center; gap: 6px;">
                        <select id="sim-scenario-select" onchange="window.NWIS_Pages.liveWell.selectScenario(this.value)" style="background: #FFFFFF; border: 1px solid #D1D5DB; border-radius: 8px; padding: 6px 12px; font-size: 12.5px; font-weight: 600; color: #111827; outline: none; cursor: pointer; height: 34px;">
                            <option value="2820" selected>Target: Barail Group (Gas Kick at 2,845m) — [Start at 2,820m / 25m away]</option>
                            <option value="2785">Target: Barail Group (Gas Kick at 2,845m) — [Approach from 2,785m / 60m away]</option>
                            <option value="1495">Target: Girujan Clay (Stuck Pipe at 1,519m) — [Start at 1,495m / 24m away]</option>
                            <option value="1895">Target: Tipam Sandstone (Mud Loss at 1,917m) — [Start at 1,895m / 22m away]</option>
                            <option value="3375">Target: Kopili Shale (Instability at 3,396m) — [Start at 3,375m / 21m away]</option>
                            <option value="spud">Reset to Spud Depth (100m)</option>
                        </select>
                    </div>




                    <!-- Reset / Rewind -->
                    <button class="btn btn-secondary btn-sm" onclick="window.NWIS_Pages.liveWell.resetSimulation()" title="Reset to Start of Scenario" style="height: 34px; padding: 0 10px; display: inline-flex; align-items: center; justify-content: center;">
                        <i data-lucide="rotate-ccw" style="width: 14px; height: 14px;"></i>
                    </button>

                    <!-- Main Play / Pause Button -->
                    <button id="live-stream-btn" class="btn btn-primary btn-sm" onclick="window.NWIS_Pages.liveWell.toggleStreaming()" style="height: 34px; padding: 0 16px; font-weight: 600; gap: 8px;">
                        <i data-lucide="play" id="stream-icon" style="width: 15px; height: 15px;"></i>
                        <span id="stream-text">Start Telemetry Simulation</span>
                    </button>
                </div>
            </div>

            <!-- Proactive Hazard Look-Ahead & Active Hazard Alert Banner -->
            <div id="hazard-banner-container">
                ${this.renderHazardBanner(nextHazard, depth)}
            </div>

            <!-- ROW 1: Depth Progression, Stratigraphy, Mechanics Gauges -->
            <div class="live-grid-top">
                <!-- Card 1: Borehole Depth Progression -->
                <div class="metric-card">
                    <div>
                        <div class="metric-header">
                            <span class="metric-title">Borehole Penetration</span>
                        </div>
                        
                        <div class="metric-value-row">
                            <span class="metric-huge" id="val-depth">${window.NWIS.utils.formatNumber(Math.round(depth))}</span>
                            <span class="metric-unit">m MD</span>
                        </div>

                        <div style="display: flex; justify-content: space-between; font-size: 12px; color: #64748B; margin-bottom: 8px;">
                            <span>Target TD: <strong style="color: #0F172A;">${window.NWIS.utils.formatNumber(target)} m</strong></span>
                            <span id="val-remaining">Remaining: <strong style="color: #2563EB;" id="remaining-num">${remaining} m</strong></span>
                        </div>
                    </div>

                    <!-- Visual Vertical Strata & Descending Drillstring -->
                    <div class="borehole-container">
                        <div class="strata-column-wrap">
                            <div class="strata-column" title="Borehole Column 0m to ${target}m MD">
                                ${strataLayersHtml}
                                
                                <!-- Descending Steel Drillstring & Precision Bit Assembly -->
                                <div class="drill-string-line" id="drill-string-stem" style="height: ${progress}%;"></div>
                                <div class="drill-bit-cursor" id="drill-bit-tip" style="top: ${progress}%;" title="Current Bit Depth: ${Math.round(depth)}m"></div>
                            </div>
                            <div class="strata-ticks">
                                <span>0 m</span>
                                <span>1,000 m</span>
                                <span>2,000 m</span>
                                <span>3,000 m</span>
                                <span>TD ${window.NWIS.utils.formatNumber(target)}m</span>
                            </div>
                        </div>

                        <div class="strata-legend">
                            <div>
                                <div style="font-size: 12px; font-weight: 600; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 2px;">Active Formation</div>
                                <div style="font-size: 15px; font-weight: 700; color: #0F172A;" id="strata-active-name">${activeFm.name}</div>
                                <div style="font-size: 13px; font-weight: 600; color: #2563EB; margin-top: 2px;" id="strata-active-depth">${activeFm.top}m – ${activeFm.bottom}m MD</div>
                            </div>
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <span style="display: inline-block; width: 10px; height: 10px; border-radius: 3px; background: ${activeFm.color || '#E8A838'}; flex-shrink: 0; box-shadow: 0 1px 2px rgba(0,0,0,0.15);"></span>
                                <span style="font-size: 13px; color: #475569; font-weight: 500;" id="strata-lithology">${geo.lithology}</span>
                            </div>
                            <div style="font-size: 13px; color: #64748B;">
                                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
                                    <span>Bit Trajectory</span>
                                    <strong style="color: #0F172A;" id="strata-bit-pct">${progress}% of TD</strong>
                                </div>
                                <div class="gauge-bar-track" style="height: 6px;">
                                    <div class="gauge-bar-fill" id="strata-bar-fill" style="width: ${progress}%; background: #2563EB;"></div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Card 2: Active Stratigraphic Formation Info (Fully dynamic) -->
                <div class="metric-card">
                    <div class="metric-header">
                        <span class="metric-title">Active Stratigraphic Zone</span>
                    </div>

                    <div class="metric-value-row">
                        <span class="metric-huge" style="font-size: 24px;" id="val-formation">${activeFm.name}</span>
                    </div>

                    <div style="display: flex; justify-content: space-between; font-size: 12px; color: #64748B; margin-bottom: 4px;">
                        <span>Interval: <strong style="color: #0F172A;" id="val-fm-interval">${activeFm.top} m — ${activeFm.bottom} m MD</strong></span>
                        <span>Thickness: <strong style="color: #2563EB;">${activeFm.bottom - activeFm.top} m</strong></span>
                    </div>

                    <!-- Geological Properties Gauges -->
                    <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 4px;">
                        <div>
                            <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 3px;">
                                <span style="color: #64748B;">Average Porosity</span>
                                <span style="font-weight: 700; color: #0F172A;" id="val-porosity-num">${geo.porosity}%</span>
                            </div>
                            <div class="gauge-bar-track">
                                <div class="gauge-bar-fill" id="bar-porosity" style="width: ${Math.min(100, Math.round((geo.porosity / 35) * 100))}%; background: #3B82F6;"></div>
                            </div>
                        </div>

                        <div>
                            <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 3px;">
                                <span style="color: #64748B;">Permeability Window</span>
                                <span style="font-weight: 700; color: #0F172A;" id="val-perm-num">${geo.perm} mD</span>
                            </div>
                            <div class="gauge-bar-track">
                                <div class="gauge-bar-fill" id="bar-perm" style="width: ${Math.min(100, Math.round((geo.perm / 500) * 100))}%; background: #10B981;"></div>
                            </div>
                        </div>

                        <div>
                            <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 3px;">
                                <span style="color: #64748B;">Pore Pressure Gradient</span>
                                <span style="font-weight: 700; color: #0F172A;" id="val-pp-num">${geo.pp.toFixed(3)} psi/ft</span>
                            </div>
                            <div class="gauge-bar-track">
                                <div class="gauge-bar-fill" id="bar-pp" style="width: ${Math.min(100, Math.round(((geo.pp - 0.40) / 0.25) * 100))}%; background: ${geo.pp > 0.50 ? '#EF4444' : (geo.pp > 0.46 ? '#F59E0B' : '#10B981')};"></div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Card 3: Drilling Mechanics Visual Gauges -->
                <div class="metric-card">
                    <div class="metric-header">
                        <span class="metric-title">Drilling Mechanics</span>
                    </div>

                    <div class="metric-value-row">
                        <span class="metric-huge" id="val-rop-num">${(state.rop || 11.4).toFixed(1)}</span>
                        <span class="metric-unit">m/hr ROP</span>
                    </div>

                    <div style="display: flex; justify-content: space-between; font-size: 12px; color: #64748B; margin-bottom: 4px;">
                        <span>Mechanical Index: <strong style="color: #0F172A;">MSE 94%</strong></span>
                        <span>Bit Assembly: <strong style="color: #2563EB;">PDC Standard</strong></span>
                    </div>

                    <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 4px;">
                        <!-- ROP -->
                        <div>
                            <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 3px;">
                                <span style="color: #64748B;">Rate of Penetration</span>
                                <span style="font-weight: 700; color: #22C55E;" id="val-rop-sub">${(state.rop || 11.4).toFixed(1)} m/hr</span>
                            </div>
                            <div class="gauge-bar-track">
                                <div class="gauge-bar-fill" id="bar-rop" style="width: ${ropPct}%; background: #22C55E;"></div>
                            </div>
                        </div>

                        <!-- WOB -->
                        <div>
                            <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 3px;">
                                <span style="color: #64748B;">Weight on Bit (WOB)</span>
                                <span style="font-weight: 700; color: #0F172A;" id="val-wob">${state.wob || 14.2} T</span>
                            </div>
                            <div class="gauge-bar-track">
                                <div class="gauge-bar-fill" id="bar-wob" style="width: ${wobPct}%; background: #3B82F6;"></div>
                            </div>
                        </div>

                        <!-- RPM -->
                        <div>
                            <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 3px;">
                                <span style="color: #64748B;">Rotary Speed (RPM)</span>
                                <span style="font-weight: 700; color: #0F172A;" id="val-rpm">${state.rpm || 105} RPM</span>
                            </div>
                            <div class="gauge-bar-track">
                                <div class="gauge-bar-fill" id="bar-rpm" style="width: ${rpmPct}%; background: #6366F1;"></div>
                            </div>
                        </div>

                        <!-- Torque -->
                        <div>
                            <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 3px;">
                                <span style="color: #64748B;">Drillstring Torque</span>
                                <span style="font-weight: 700; color: ${state.torque > 16 ? '#DC2626' : '#0F172A'};" id="val-torque">${state.torque || 13.8} kft-lb</span>
                            </div>
                            <div class="gauge-bar-track">
                                <div class="gauge-bar-fill" id="bar-torque" style="width: ${torquePct}%; background: ${state.torque > 16 ? '#DC2626' : '#F59E0B'};"></div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- ROW 2: Circulation Pressure, Mud Properties, Gas Detection, Flow Hydraulics -->
            <div class="live-grid-gauges">
                <!-- Gauge Card 1: Circulation Pressure -->
                <div class="metric-card">
                    <div class="metric-header">
                        <span class="metric-title">Circulation Pressure</span>
                    </div>

                    <div class="metric-value-row">
                        <span class="metric-huge" id="val-spp">${spp}</span>
                        <span class="metric-unit">psi SPP</span>
                    </div>

                    <div class="multizone-track" title="Standpipe Pressure Safe Operating Window (0-3500 psi)">
                        <div class="multizone-needle" id="needle-spp" style="left: ${sppPct}%;"></div>
                    </div>
                    
                    <div style="display: flex; justify-content: space-between; font-size: 12px; color: #64748B; margin-top: 5px;">
                        <span>0 psi</span>
                        <span>2400 (Opt)</span>
                        <span>3500 max</span>
                    </div>

                    <div style="display: flex; justify-content: space-between; font-size: 13px; color: #334155; margin-top: 10px; padding-top: 8px; border-top: 1px solid #E2E8F0;">
                        <span>ECD: <strong id="val-ecd" style="color: #0F172A;">${state.ecd || 11.1} ppg</strong></span>
                        <span>Annular: <strong id="val-annular-press" style="color: #0F172A;">410 psi</strong></span>
                    </div>
                </div>

                <!-- Gauge Card 2: Drilling Fluid Properties -->
                <div class="metric-card">
                    <div class="metric-header">
                        <span class="metric-title">Drilling Fluid</span>
                    </div>

                    <div class="metric-value-row">
                        <span class="metric-huge" id="val-mw">${state.mudWeight || 10.6}</span>
                        <span class="metric-unit">ppg Density</span>
                    </div>

                    <div class="gauge-bar-track">
                        <div class="gauge-bar-fill" id="bar-mw" style="width: ${Math.min(100, Math.round(((state.mudWeight || 10.6) / 14) * 100))}%; background: #3B82F6;"></div>
                    </div>

                    <div style="display: flex; justify-content: space-between; font-size: 12px; color: #64748B; margin-top: 5px;">
                        <span>8.5 ppg (Base)</span>
                        <span>14.0 ppg (Max)</span>
                    </div>

                    <div style="display: flex; justify-content: space-between; font-size: 13px; color: #334155; margin-top: 10px; padding-top: 8px; border-top: 1px solid #E2E8F0;">
                        <span>Funnel: <strong style="color: #0F172A;">48 s/qt</strong></span>
                        <span>PV/YP: <strong style="color: #0F172A;">18 / 22</strong></span>
                    </div>
                </div>

                <!-- Gauge Card 3: Gas Detection -->
                <div class="metric-card">
                    <div class="metric-header">
                        <span class="metric-title">Gas Detection</span>
                    </div>

                    <div class="metric-value-row">
                        <span class="metric-huge" id="val-gas" style="color: ${totalGas > 2.0 ? '#DC2626' : '#111827'};">${totalGas}</span>
                        <span class="metric-unit">% Total Gas</span>
                    </div>

                    <div class="gauge-bar-track">
                        <div class="gauge-bar-fill" id="bar-gas" style="width: ${gasPct}%; background: ${totalGas > 2.0 ? '#DC2626' : (totalGas > 1.0 ? '#F59E0B' : '#22C55E')};"></div>
                    </div>

                    <div style="display: flex; justify-content: space-between; font-size: 12px; color: #64748B; margin-top: 5px;">
                        <span>0%</span>
                        <span>1.0% (Watch)</span>
                        <span>3.0% (Alarm)</span>
                    </div>

                    <div style="display: flex; justify-content: space-between; font-size: 13px; color: #334155; margin-top: 10px; padding-top: 8px; border-top: 1px solid #E2E8F0;">
                        <span>C1: <strong id="val-c1-num" style="color: #0F172A;">${(totalGas * 0.78).toFixed(2)}%</strong></span>
                        <span>C2/C3: <strong id="val-c2-num" style="color: #0F172A;">${(totalGas * 0.22).toFixed(2)}%</strong></span>
                    </div>
                </div>

                <!-- Gauge Card 4: Flow Balance Meter -->
                <div class="metric-card">
                    <div class="metric-header">
                        <span class="metric-title">Flow Balance</span>
                    </div>

                    <div class="metric-value-row">
                        <span class="metric-huge" id="val-flow-delta" style="color: ${flowDelta !== 0 ? '#D97706' : '#111827'};">${flowDelta > 0 ? '+' : ''}${flowDelta}</span>
                        <span class="metric-unit">GPM Delta</span>
                    </div>

                    <div class="flow-balance-track" title="Pit Flow In vs Out Balance (-20 to +20 GPM)">
                        <div class="flow-balance-center"></div>
                        <div class="flow-balance-marker" id="marker-flow-balance" style="left: ${Math.max(10, Math.min(90, 50 + (flowDelta / 20) * 40))}%; background: ${flowDelta !== 0 ? '#F59E0B' : '#3B82F6'};"></div>
                    </div>

                    <div style="display: flex; justify-content: space-between; font-size: 12px; color: #64748B; margin-top: 5px;">
                        <span>Loss (-20)</span>
                        <span>0 Balanced</span>
                        <span>Gain (+20)</span>
                    </div>

                    <div style="display: flex; justify-content: space-between; font-size: 13px; color: #334155; margin-top: 10px; padding-top: 8px; border-top: 1px solid #E2E8F0;">
                        <span>In: <strong id="val-flow-in" style="color: #0F172A;">${flowIn} GPM</strong></span>
                        <span>Out: <strong id="val-flow-out" style="color: #0F172A;">${flowOut} GPM</strong></span>
                    </div>
                </div>
            </div>

            <!-- Proximity Warning & Critical Alarm Screen Popups Container -->
            <div id="live-proximity-modal-root"></div>
        `;

        container.innerHTML = html;

        if (window.lucide) {
            try { lucide.createIcons(); } catch(e) {}
        }
    },

    /**
     * Render the Proactive Look-Ahead Banner OR Active Hazard Alert Banner
     */
    renderHazardBanner: function(nextHazard, currentDepthM) {
        if (!nextHazard) {
            return `
                <div class="hazard-lookahead-card corridor-clear" style="background: #FFFFFF; border: 1px solid #86EFAC; border-radius: 12px; padding: 16px 20px; margin-bottom: 20px; display: flex; align-items: center; gap: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.02), 0 4px 12px rgba(34, 197, 94, 0.06); transition: all 0.2s ease;">
                    <div class="hazard-symbol-box" style="background: #DCFCE7; border: 1px solid #86EFAC;">
                        <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#16A34A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/>
                            <path d="m9 12 2 2 4-4"/>
                        </svg>
                    </div>
                    <div style="flex: 1; min-width: 0;">
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #16A34A; background: #DCFCE7; padding: 3px 9px; border-radius: 6px; border: 1px solid rgba(22, 163, 74, 0.2);">CORRIDOR CLEAR</span>
                            <span style="font-size: 15px; font-weight: 700; color: #15803D;">No Immediate Geological Hazards Ahead</span>
                        </div>
                        <div style="font-size: 13px; color: #4B5563; margin-top: 3px;">Drilling corridor verified clear across next 150m MD from offset well records.</div>
                    </div>
                </div>
            `;
        }

        const delta = Math.round(nextHazard.deltaDepthM != null ? nextHazard.deltaDepthM : (nextHazard.depth_m - currentDepthM));
        const isMatched = Math.abs(delta) <= 5;
        const depthM = Math.round(nextHazard.depth_m || nextHazard.depth || 2845);
        const rawType = (nextHazard.event_type || nextHazard.type || 'Hazard').toLowerCase();
        const typeName = rawType.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        const offsetName = nextHazard.offsetWellName || 'Offset well';
        const distKm = nextHazard.offsetDistanceKm ? `(${nextHazard.offsetDistanceKm} km away)` : '';

        let desc = (nextHazard.description || 'Formation hazard event recorded in offset records').replace(/["']/g, '').trim();
        desc = desc.replace(/\.+$/, '');
        let mit = (nextHazard.mitigation || 'Adjust drilling parameters cautiously').replace(/["']/g, '').trim();
        mit = mit.replace(/\.+$/, '');
        let lesson = (nextHazard.lessonLearned || nextHazard.lesson_learned || 'Maintain vigilant kick and loss detection').replace(/["']/g, '').trim();
        lesson = lesson.replace(/\.+$/, '');

        // CASE A: ACTIVE MATCH (Drill bit intersects the hazard depth at 0m)
        if (isMatched) {
            return `
                <div style="background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px 20px; margin-bottom: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <span style="font-size: 13px; font-weight: 700; color: #DC2626; text-transform: uppercase; letter-spacing: 0.3px;">Active Hazard</span>
                            <span style="font-size: 13px; font-weight: 600; color: #111827;">${typeName} at ${depthM}m MD</span>
                        </div>
                        <span style="font-size: 13px; font-weight: 700; color: #DC2626; display: flex; align-items: center; gap: 6px;">
                            <span style="width: 7px; height: 7px; background: #DC2626; border-radius: 50; display: inline-block;" class="pulsing-dot-active"></span>
                            0m — Active Match
                        </span>
                    </div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                        <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 14px;">
                            <div style="font-size: 11px; font-weight: 600; color: #64748B; text-transform: uppercase; margin-bottom: 4px;">Offset Precedent</div>
                            <div style="font-size: 13px; font-weight: 500; color: #1E293B; line-height: 1.5;">${offsetName} ${distKm} — ${desc}</div>
                        </div>
                        <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 14px;">
                            <div style="font-size: 11px; font-weight: 600; color: #64748B; text-transform: uppercase; margin-bottom: 4px;">Recommended Action</div>
                            <div style="font-size: 13px; font-weight: 500; color: #1E293B; line-height: 1.5;">${mit}</div>
                        </div>
                    </div>
                </div>
            `;
        }

        // CASE B: APPROACHING LOOK-AHEAD HAZARD (Distance decreasing)
        const isCritical = nextHazard.severity === 'critical';
        const accentColor = isCritical ? '#DC2626' : '#F59E0B';

        return `
            <div style="background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px 20px; margin-bottom: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <span style="font-size: 13px; font-weight: 700; color: ${accentColor}; text-transform: uppercase; letter-spacing: 0.3px;">Hazard Look-Ahead</span>
                        <span style="font-size: 13px; font-weight: 600; color: #111827;">${typeName} at ${depthM}m MD</span>
                    </div>
                    <span style="font-size: 13px; font-weight: 700; color: ${accentColor}; display: flex; align-items: center; gap: 6px;">
                        <span style="width: 7px; height: 7px; background: ${accentColor}; border-radius: 50%; display: inline-block;" class="pulsing-dot-active"></span>
                        <span id="hazard-countdown">${delta}m</span> away
                    </span>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                    <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 14px;">
                        <div style="font-size: 11px; font-weight: 600; color: #64748B; text-transform: uppercase; margin-bottom: 4px;">Offset Precedent</div>
                        <div style="font-size: 13px; font-weight: 500; color: #1E293B; line-height: 1.5;">${offsetName} ${distKm} — ${desc}</div>
                    </div>
                    <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 14px;">
                        <div style="font-size: 11px; font-weight: 600; color: #64748B; text-transform: uppercase; margin-bottom: 4px;">Recommended Action</div>
                        <div style="font-size: 13px; font-weight: 500; color: #1E293B; line-height: 1.5;">${mit}</div>
                    </div>
                </div>
            </div>
        `;
    },

    /**
     * Display Clean Proximity Checkpoint Modal Popup at 20m & 10m
     * Strict buttons: "Terminate" and "Continue Drilling" (No mention of end simulation)
     */
    showProximityModal: function(type, nextHazard, currentDepth, delta) {
        this.activeModalType = type;
        const root = document.getElementById('live-proximity-modal-root');
        if (!root) return;

        const isCritical = (type === 'critical_10m');
        const hazardDepth = Math.round(nextHazard.depth_m || nextHazard.depth || 2845);
        const rawType = (nextHazard.event_type || nextHazard.type || 'Gas Influx / Kick').toLowerCase();
        const hazardType = rawType.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        const offsetWell = nextHazard.offsetWellName || 'Offset Rig HPJ-20';
        const distKm = nextHazard.offsetDistanceKm || 14.7;
        const desc = nextHazard.description || 'Historically recorded formation influx with rapid casing pressure escalation.';

        let actionItemsHtml = '';
        if (isCritical) {
            actionItemsHtml = `
                <div style="display: flex; align-items: flex-start; gap: 8px;"><span style="color: #DC2626; font-weight: 800;">1.</span> <span>Throttle penetration rate immediately (reduce ROP by 50%).</span></div>
                <div style="display: flex; align-items: flex-start; gap: 8px;"><span style="color: #DC2626; font-weight: 800;">2.</span> <span>Stand by remote BOP annular preventer for immediate closure.</span></div>
                <div style="display: flex; align-items: flex-start; gap: 8px;"><span style="color: #DC2626; font-weight: 800;">3.</span> <span>Active pit volume totalizer monitoring (alert threshold 5 bbl gain).</span></div>
            `;
        } else {
            actionItemsHtml = `
                <div style="display: flex; align-items: flex-start; gap: 8px;"><span style="color: #D97706; font-weight: 800;">1.</span> <span>Circulate bottoms up and verify flow sensor paddle calibration.</span></div>
                <div style="display: flex; align-items: flex-start; gap: 8px;"><span style="color: #D97706; font-weight: 800;">2.</span> <span>Monitor connection gas and hydrocarbon chromatograph trends.</span></div>
                <div style="display: flex; align-items: flex-start; gap: 8px;"><span style="color: #D97706; font-weight: 800;">3.</span> <span>Verify well kill sheet parameters and choke line readiness.</span></div>
            `;
        }

        root.innerHTML = `
            <div id="live-proximity-modal-backdrop" style="position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); z-index: 99999; display: flex; align-items: center; justify-content: center; padding: 20px; animation: modalFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);">
                <div class="proximity-modal-card" style="background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px; max-width: 560px; width: 100%; box-shadow: 0 20px 40px -10px rgba(15, 23, 42, 0.2), 0 0 0 1px rgba(226, 232, 240, 0.8); overflow: hidden; position: relative;">
                    <!-- Colored accent top strip -->
                    <div style="height: 5px; background: ${isCritical ? '#DC2626' : '#F59E0B'};"></div>

                    <div style="padding: 24px 26px;">
                        <!-- Header row -->
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; margin-bottom: 18px;">
                            <div style="display: flex; align-items: center; gap: 12px;">
                                <div style="width: 44px; height: 44px; border-radius: 12px; background: ${isCritical ? '#FEE2E2' : '#FEF3C7'}; border: 1px solid ${isCritical ? '#FECACA' : '#FDE68A'}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: ${isCritical ? '#DC2626' : '#D97706'};">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/>
                                        <line x1="12" y1="9" x2="12" y2="13"/>
                                        <line x1="12" y1="17" x2="12.01" y2="17"/>
                                    </svg>
                                </div>
                                <div>
                                    <div style="display: flex; align-items: center; gap: 8px;">
                                        <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; padding: 2px 7px; border-radius: 4px; ${isCritical ? 'background: #FEE2E2; color: #DC2626;' : 'background: #FEF3C7; color: #B45309;'}">
                                            ${isCritical ? 'CRITICAL CHECKPOINT' : 'PROXIMITY CHECKPOINT'}
                                        </span>
                                        <span style="font-size: 13px; font-weight: 600; color: #64748B;">
                                            ${delta}m Horizon Window
                                        </span>
                                    </div>
                                    <h3 style="font-size: 17px; font-weight: 700; color: #0F172A; margin: 4px 0 0 0;">
                                        ${isCritical ? 'Critical Hazard Checkpoint: 10 Meters' : 'Proximity Hazard Checkpoint: 20 Meters'}
                                    </h3>
                                </div>
                            </div>
                            <button onclick="window.NWIS_Pages.liveWell.closeProximityModal()" style="background: none; border: none; font-size: 18px; line-height: 1; color: #94A3B8; cursor: pointer; padding: 4px; border-radius: 6px;" title="Dismiss Window">✕</button>
                        </div>

                        <!-- Checkpoint Metrics Row -->
                        <div style="display: grid; grid-template-columns: 1fr 1fr 1.2fr; gap: 10px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 12px 14px; margin-bottom: 16px;">
                            <div>
                                <div style="font-size: 11px; font-weight: 600; color: #64748B; text-transform: uppercase;">Current Bit Depth</div>
                                <div style="font-size: 15px; font-weight: 700; color: #0F172A; margin-top: 2px;" id="modal-live-depth">${Math.round(currentDepth)} m MD</div>
                            </div>
                            <div>
                                <div style="font-size: 11px; font-weight: 600; color: #64748B; text-transform: uppercase;">Hazard Horizon</div>
                                <div style="font-size: 15px; font-weight: 700; color: #0F172A; margin-top: 2px;">${hazardDepth} m MD</div>
                            </div>
                            <div>
                                <div style="font-size: 11px; font-weight: 600; color: ${isCritical ? '#DC2626' : '#D97706'}; text-transform: uppercase;">Distance Remaining</div>
                                <div style="font-size: 15px; font-weight: 800; color: ${isCritical ? '#DC2626' : '#D97706'}; margin-top: 2px; display: flex; align-items: center; gap: 6px;">
                                    <span style="width: 7px; height: 7px; border-radius: 50%; background: ${isCritical ? '#DC2626' : '#F59E0B'}; display: inline-block;"></span>
                                    <span id="modal-live-dist">${delta} METERS</span>
                                </div>
                            </div>
                        </div>

                        <!-- Historical Offset Match Box -->
                        <div style="background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 12px 14px; margin-bottom: 14px;">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                <span style="font-size: 12px; font-weight: 700; color: #1E293B;">Offset Precedent: ${offsetWell} (${distKm} km)</span>
                                <span style="font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 4px; ${isCritical ? 'background: #FEE2E2; color: #DC2626;' : 'background: #FEF3C7; color: #B45309;'}">${hazardType}</span>
                            </div>
                            <div style="font-size: 12.5px; color: #475569; line-height: 1.5;">
                                ${desc}
                            </div>
                        </div>

                        <!-- Operational Directive Checklist -->
                        <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 12px 14px; margin-bottom: 18px;">
                            <div style="font-size: 11.5px; font-weight: 700; color: #475569; text-transform: uppercase; margin-bottom: 8px;">
                                ${isCritical ? 'Mandatory Well Control Checklist' : 'Pre-Emptive Rig Actions'}
                            </div>
                            <div style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #1E293B;">
                                ${actionItemsHtml}
                            </div>
                        </div>

                        <!-- Buzzer & Audio Status Strip -->
                        <div style="display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: #64748B; padding-top: 10px; border-top: 1px solid #F1F5F9; margin-bottom: 18px;">
                            <div style="display: flex; align-items: center; gap: 6px; color: ${isCritical ? '#DC2626' : '#D97706'}; font-weight: 600;">
                                <span>🔊</span>
                                <span>${isCritical ? 'Audible Emergency 10m Siren Sounded' : 'Audible 20m Proximity Buzzer Sounded'}</span>
                            </div>
                            <button onclick="window.NWIS_Pages.liveWell.playBuzzer('${isCritical ? 'critical_10m' : 'warning_20m'}')" style="background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 6px; padding: 2px 8px; font-size: 11.5px; font-weight: 600; color: #475569; cursor: pointer;">
                                Replay Audio
                            </button>
                        </div>

                        <!-- Footer Action Buttons: Terminate & Continue Drilling -->
                        <div style="display: flex; justify-content: flex-end; gap: 10px;">
                            <button class="btn btn-secondary btn-sm" onclick="window.NWIS_Pages.liveWell.terminateFromModal()" style="height: 36px; padding: 0 16px; font-weight: 600; color: #DC2626; border-color: #FCA5A5; background: #FFFFFF;">
                                Terminate
                            </button>
                            <button class="btn btn-primary btn-sm" onclick="window.NWIS_Pages.liveWell.continueFromModal()" style="height: 36px; padding: 0 20px; font-weight: 700; background: #16A34A; border-color: #16A34A;">
                                Continue Drilling
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    },

    closeProximityModal: function() {
        this.activeModalType = null;
        const root = document.getElementById('live-proximity-modal-root');
        if (root) root.innerHTML = '';
    },

    terminateFromModal: function() {
        this.closeProximityModal();
        this.stopStreaming();
        if (window.NWIS && window.NWIS.utils) {
            window.NWIS.utils.showToast('Drilling operation terminated at checkpoint.', 'warning');
        }
    },

    continueFromModal: function() {
        this.closeProximityModal();
        if (!this.isStreaming) {
            this.startStreaming();
        }
        if (window.NWIS && window.NWIS.utils) {
            window.NWIS.utils.showToast('Protocol confirmed — Continuing drilling ahead.', 'success');
        }
    },

    step: function(meters) {
        if (!window.NWIS_ERTMAC) return;
        const state = window.NWIS_ERTMAC.stepDrilling(meters);
        this.updateUI(state);

        // Sync live telemetry to Firestore
        if (window.NWIS_Firestore) {
            window.NWIS_Firestore.updateWellTelemetry(state.wellId || 'NHK-121', state);
        }
    },

    selectScenario: function(val) {
        if (!window.NWIS_ERTMAC) return;
        this.closeProximityModal();
        this.alerted20mForEventId = null;
        this.alerted10mForEventId = null;

        let depth = 2820;
        if (val === '2820' || val === '2785') {
            this.targetScenarioDepth = 2845;
            depth = parseFloat(val);
        } else if (val === '1495') {
            this.targetScenarioDepth = 1519;
            depth = 1495;
        } else if (val === '1895') {
            this.targetScenarioDepth = 1917;
            depth = 1895;
        } else if (val === '3375') {
            this.targetScenarioDepth = 3396;
            depth = 3375;
        } else if (val === 'spud' || val === 'reset') {
            this.targetScenarioDepth = null;
            depth = 100;
        } else if (!isNaN(parseFloat(val))) {
            depth = parseFloat(val);
            this.targetScenarioDepth = 2845;
        }

        window.NWIS_ERTMAC.jumpToDepth(depth);
        this.updateUI(window.NWIS_ERTMAC.state);
        if (window.NWIS && window.NWIS.utils) {
            window.NWIS.utils.showToast(`Relocated bit depth to ${Math.round(depth)}m MD (Approaching target hazard)`, 'info');
        }
    },

    resetSimulation: function() {
        const select = document.getElementById('sim-scenario-select');
        const val = select ? select.value : '2820';
        this.selectScenario(val);
    },




    toggleStreaming: function() {
        this.getAudioContext();
        if (this.isStreaming) {
            this.stopStreaming();
            window.NWIS.utils.showToast('Live telemetry simulation paused', 'info');
        } else {
            this.startStreaming();
            window.NWIS.utils.showToast('Live telemetry simulation active (Drilling Down)', 'success');
        }
    },

    startStreaming: function() {
        this.getAudioContext();
        this.isStreaming = true;
        const btn = document.getElementById('live-stream-btn');
        if (btn) {
            btn.className = 'btn btn-danger btn-sm';
            btn.style.background = '#DC2626';
            btn.style.borderColor = '#DC2626';
            btn.innerHTML = '<i data-lucide="pause" style="width:15px;height:15px;"></i> <span>Pause Telemetry</span>';
        }
        if (window.lucide) try { lucide.createIcons(); } catch(e) {}

        const stepMeters = 0.6;
        this.streamingInterval = setInterval(() => {
            this.step(stepMeters);
        }, 750);
    },

    stopStreaming: function() {
        this.isStreaming = false;
        if (this.streamingInterval) {
            clearInterval(this.streamingInterval);
            this.streamingInterval = null;
        }

        const btn = document.getElementById('live-stream-btn');
        if (btn) {
            btn.className = 'btn btn-primary btn-sm';
            btn.style.background = '';
            btn.style.borderColor = '';
            btn.innerHTML = '<i data-lucide="play" style="width:15px;height:15px;"></i> <span>Start Telemetry Simulation</span>';
        }

        if (window.lucide) try { lucide.createIcons(); } catch(e) {}
    },

    updateUI: function(state) {
        const well = (window.NWIS && window.NWIS.utils && window.NWIS.utils.getActiveWell()) || {};
        const target = well.targetDepth || 3465;
        const depth = state.bitDepth || 2820;
        const progress = Math.min(100, Math.max(0, Math.round((depth / target) * 100)));
        const remaining = Math.max(0, Math.round(target - depth));

        // 1. Update Depth & Distance Decreasing Values
        const elDepth = document.getElementById('val-depth');
        if (elDepth) elDepth.textContent = window.NWIS.utils.formatNumber(Math.round(depth));

        const elProgPct = document.getElementById('val-prog-pct');
        if (elProgPct) elProgPct.textContent = progress + '% of TD';

        const elRemaining = document.getElementById('val-remaining');
        if (elRemaining) elRemaining.innerHTML = 'Remaining: <strong style="color: #2563EB;">' + remaining + ' m</strong>';

        // 2. Animate Vertical Drillstring & Bit Cursor Descending Down
        const elStem = document.getElementById('drill-string-stem');
        if (elStem) elStem.style.height = progress + '%';

        const elTip = document.getElementById('drill-bit-tip');
        if (elTip) {
            elTip.style.top = progress + '%';
            if (state.activeHazardMatch) {
                elTip.classList.add('hazard-active');
            } else {
                elTip.classList.remove('hazard-active');
            }
        }

        const elHazardPill = document.getElementById('active-hazard-pill');
        if (elHazardPill) {
            elHazardPill.style.display = state.activeHazardMatch ? 'inline-flex' : 'none';
        }

        // Active formation
        const elActiveName = document.getElementById('strata-active-name');
        if (elActiveName) elActiveName.textContent = state.activeFormation || 'Formation';

        const elFormation = document.getElementById('val-formation');
        if (elFormation) elFormation.textContent = state.activeFormation || 'Formation';

        const formations = well.formations || ((window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.formationsMaster) || []);
        const curFm = formations.find(f => depth >= f.top && depth <= f.bottom) || formations[formations.length - 1];
        if (curFm) {
            const elActiveDepth = document.getElementById('strata-active-depth');
            if (elActiveDepth) elActiveDepth.textContent = curFm.top + 'm – ' + curFm.bottom + 'm MD';
            const elFmInterval = document.getElementById('val-fm-interval');
            if (elFmInterval) elFmInterval.textContent = curFm.top + ' m — ' + curFm.bottom + ' m MD';
            const elLithology = document.getElementById('strata-lithology');
            if (elLithology && curFm.lithology) elLithology.textContent = curFm.lithology;
        }

        // Geological Properties in Active Stratigraphic Zone Card
        const geo = this.getFormationGeology(state.activeFormation);
        const elPorosity = document.getElementById('val-porosity-num');
        if (elPorosity) elPorosity.textContent = geo.porosity + '%';
        const elBarPorosity = document.getElementById('bar-porosity');
        if (elBarPorosity) elBarPorosity.style.width = Math.min(100, Math.round((geo.porosity / 35) * 100)) + '%';

        const elPerm = document.getElementById('val-perm-num');
        if (elPerm) elPerm.textContent = geo.perm + ' mD';
        const elBarPerm = document.getElementById('bar-perm');
        if (elBarPerm) elBarPerm.style.width = Math.min(100, Math.round((geo.perm / 500) * 100)) + '%';

        const elPp = document.getElementById('val-pp-num');
        if (elPp) elPp.textContent = geo.pp.toFixed(3) + ' psi/ft';
        const elBarPp = document.getElementById('bar-pp');
        if (elBarPp) {
            elBarPp.style.width = Math.min(100, Math.round(((geo.pp - 0.40) / 0.25) * 100)) + '%';
            elBarPp.style.background = geo.pp > 0.50 ? '#EF4444' : (geo.pp > 0.46 ? '#F59E0B' : '#10B981');
        }

        const elBitPct = document.getElementById('strata-bit-pct');
        if (elBitPct) elBitPct.textContent = progress + '% of TD';
        const elBarBit = document.getElementById('strata-bar-fill');
        if (elBarBit) elBarBit.style.width = progress + '%';

        // 3. Update Drilling Mechanics Gauges
        const ropPct = Math.min(100, Math.round(((state.rop || 11.4) / 25) * 100));
        const wobPct = Math.min(100, Math.round(((state.wob || 14.2) / 25) * 100));
        const rpmPct = Math.min(100, Math.round(((state.rpm || 105) / 160) * 100));
        const torquePct = Math.min(100, Math.round(((state.torque || 13.8) / 22) * 100));

        const elRopNum = document.getElementById('val-rop-num');
        if (elRopNum) elRopNum.textContent = state.rop + ' m/hr';
        const elBarRop = document.getElementById('bar-rop');
        if (elBarRop) elBarRop.style.width = ropPct + '%';

        const elWob = document.getElementById('val-wob');
        if (elWob) elWob.textContent = state.wob + ' T';
        const elBarWob = document.getElementById('bar-wob');
        if (elBarWob) elBarWob.style.width = wobPct + '%';

        const elRpm = document.getElementById('val-rpm');
        if (elRpm) elRpm.textContent = state.rpm + ' RPM';
        const elBarRpm = document.getElementById('bar-rpm');
        if (elBarRpm) elBarRpm.style.width = rpmPct + '%';

        const elTorque = document.getElementById('val-torque');
        if (elTorque) {
            elTorque.textContent = state.torque + ' kft-lb';
            elTorque.style.color = state.torque > 16.0 ? '#DC2626' : '#111827';
        }
        const elBarTorque = document.getElementById('bar-torque');
        if (elBarTorque) {
            elBarTorque.style.width = torquePct + '%';
            elBarTorque.style.background = state.torque > 16.0 ? '#DC2626' : '#F59E0B';
        }

        // 4. Update Pressure Gauge
        const spp = state.spp || 2380;
        const sppPct = Math.min(100, Math.round((spp / 3500) * 100));
        const elSpp = document.getElementById('val-spp');
        if (elSpp) elSpp.textContent = spp;
        const elNeedleSpp = document.getElementById('needle-spp');
        if (elNeedleSpp) elNeedleSpp.style.left = sppPct + '%';

        const elEcd = document.getElementById('val-ecd');
        if (elEcd) elEcd.textContent = (state.ecd || 11.1) + ' ppg';

        const elAnnular = document.getElementById('val-annular-press');
        if (elAnnular) {
            const baseAnnular = 410;
            const kickBoost = state.activeHazardMatch ? 180 : 0;
            elAnnular.textContent = (baseAnnular + kickBoost + Math.round((spp - 2380) * 0.1)) + ' psi';
        }

        // 5. Update Mud Weight
        const elMw = document.getElementById('val-mw');
        if (elMw) elMw.textContent = state.mudWeight || 10.6;
        const elBarMw = document.getElementById('bar-mw');
        if (elBarMw) elBarMw.style.width = Math.min(100, Math.round(((state.mudWeight || 10.6) / 14) * 100)) + '%';

        // 6. Update Gas Gauge
        const totalGas = state.totalGas || 0.8;
        const gasPct = Math.min(100, Math.round((totalGas / 3.0) * 100));
        const elGas = document.getElementById('val-gas');
        if (elGas) {
            elGas.textContent = totalGas;
            elGas.style.color = totalGas > 2.0 ? '#DC2626' : '#111827';
        }
        const elBarGas = document.getElementById('bar-gas');
        if (elBarGas) {
            elBarGas.style.width = gasPct + '%';
            elBarGas.style.background = totalGas > 2.0 ? '#DC2626' : (totalGas > 1.0 ? '#F59E0B' : '#22C55E');
        }
        const elBadgeGas = document.getElementById('badge-gas');
        if (elBadgeGas) {
            elBadgeGas.textContent = totalGas > 2.0 ? 'Kick Hazard' : 'Below LEL';
            elBadgeGas.style.background = totalGas > 2.0 ? '#FEF2F2' : '#F0FDF4';
            elBadgeGas.style.color = totalGas > 2.0 ? '#B91C1C' : '#15803D';
        }
        const elC1 = document.getElementById('val-c1-num');
        if (elC1) elC1.textContent = (totalGas * 0.78).toFixed(2) + '%';
        const elC2 = document.getElementById('val-c2-num');
        if (elC2) elC2.textContent = (totalGas * 0.22).toFixed(2) + '%';

        // 7. Update Flow Hydraulics Balance
        const flowIn = state.flowIn || 440;
        const flowOut = state.flowOut || 438;
        const flowDelta = flowOut - flowIn;
        const elFlowIn = document.getElementById('val-flow-in');
        if (elFlowIn) elFlowIn.textContent = flowIn + ' GPM';
        const elFlowOut = document.getElementById('val-flow-out');
        if (elFlowOut) elFlowOut.textContent = flowOut + ' GPM';

        const elFlowDelta = document.getElementById('val-flow-delta');
        if (elFlowDelta) {
            elFlowDelta.textContent = (flowDelta > 0 ? '+' : '') + flowDelta;
            elFlowDelta.style.color = flowDelta > 4 ? '#DC2626' : (flowDelta !== 0 ? '#D97706' : '#111827');
        }

        const elBadgeFlow = document.getElementById('badge-flow');
        if (elBadgeFlow) {
            elBadgeFlow.textContent = flowDelta === 0 ? 'Balanced' : (flowDelta < 0 ? 'Loss: ' + Math.abs(flowDelta) + ' GPM' : 'Gain: +' + flowDelta + ' GPM');
            elBadgeFlow.style.background = flowDelta > 4 ? '#FEF2F2' : (flowDelta !== 0 ? '#FFFBEB' : '#F0FDF4');
            elBadgeFlow.style.color = flowDelta > 4 ? '#DC2626' : (flowDelta !== 0 ? '#B45309' : '#15803D');
        }

        const elMarkerFlow = document.getElementById('marker-flow-balance');
        if (elMarkerFlow) {
            elMarkerFlow.style.left = Math.max(10, Math.min(90, 50 + (flowDelta / 20) * 40)) + '%';
            elMarkerFlow.style.background = flowDelta > 4 ? '#DC2626' : (flowDelta !== 0 ? '#F59E0B' : '#3B82F6');
        }

        // 8. Re-evaluate Look-Ahead & Render Hazard Banner
        if (window.NWIS_SpatialEngine) {
            const lookAhead = window.NWIS_SpatialEngine.scanLookAheadCorridor(well, depth, 20.0, 150.0);
            let nextHazard = null;
            if (this.targetScenarioDepth) {
                nextHazard = lookAhead.events.find(e => Math.abs(e.depth_m - this.targetScenarioDepth) <= 8);
            }
            if (!nextHazard) nextHazard = lookAhead.events[0];

            const bannerContainer = document.getElementById('hazard-banner-container');
            if (bannerContainer) {
                bannerContainer.innerHTML = this.renderHazardBanner(nextHazard, depth);
                if (window.lucide) try { lucide.createIcons(); } catch(e) {}
            }

            // 9. PROXIMITY BUZZER & POPUP TRIGGERS (20m and 10m)
            if (nextHazard) {
                const deltaM = Math.round(nextHazard.deltaDepthM != null ? nextHazard.deltaDepthM : (nextHazard.depth_m - depth));
                const eventKey = (nextHazard.event_id || nextHazard.depth_m || 'hazard') + '_' + Math.round(nextHazard.depth_m);

                // Update live modal numbers if modal is already open
                const modalLiveDist = document.getElementById('modal-live-dist');
                if (modalLiveDist) modalLiveDist.textContent = Math.max(0, deltaM) + ' METERS';
                const modalLiveDepth = document.getElementById('modal-live-depth');
                if (modalLiveDepth) modalLiveDepth.textContent = Math.round(depth) + ' m MD';

                // Check 20m Trigger (<= 20m and > 10m)
                if (deltaM <= 20 && deltaM > 10) {
                    if (this.alerted20mForEventId !== eventKey) {
                        this.alerted20mForEventId = eventKey;
                        if (this.isStreaming) this.stopStreaming();
                        this.playBuzzer('warning_20m');
                        this.showProximityModal('warning_20m', nextHazard, depth, deltaM);
                    }
                }
                // Check 10m Onwards Trigger (<= 10m and > 0m)
                else if (deltaM <= 10 && deltaM > 0) {
                    if (this.alerted10mForEventId !== eventKey) {
                        this.alerted10mForEventId = eventKey;
                        if (this.isStreaming) this.stopStreaming();
                        this.playBuzzer('critical_10m');
                        this.showProximityModal('critical_10m', nextHazard, depth, deltaM);
                    }
                }
                // Reset flags if bit has moved beyond or far away
                else if (deltaM > 30) {
                    this.alerted20mForEventId = null;
                    this.alerted10mForEventId = null;
                }
            }
        }
    }
};
