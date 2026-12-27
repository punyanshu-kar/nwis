/**
 * NWIS V2.0 — Home Dashboard
 * Redesigned for Upper Assam Basin Drilling Intelligence
 * Features:
 *  - Prominent interactive Leaflet GIS Map as the MAIN centerpiece
 *  - Clean, spacious visual hierarchy with generous negative space
 *  - 3 Airy KPI cards with circular progress rings
 *  - Secondary Telemetry Progress area chart
 *  - Offset Well Safety Scores with clean white frosted buttons
 */
window.NWIS_Pages = window.NWIS_Pages || {};

window.NWIS_Pages.home = {
    map: null,
    markersLayer: null,
    resizeObserver: null,
    windowResizeHandler: null,
    fallbackApplied: false,

    cleanupMap: function() {
        if (this.resizeObserver) {
            try { this.resizeObserver.disconnect(); } catch(e) {}
            this.resizeObserver = null;
        }
        if (this.windowResizeHandler) {
            window.removeEventListener('resize', this.windowResizeHandler);
            this.windowResizeHandler = null;
        }
        if (this.map) {
            try { this.map.remove(); } catch(e) {}
            this.map = null;
        }
    },

    render: function(container) {
        // Clean up previous map & observers if exist
        this.cleanupMap();

        const well = (window.NWIS && window.NWIS.utils) ? window.NWIS.utils.getActiveWell() : {};
        const wells = (window.NWIS && window.NWIS.wells) || [];
        const alerts = (window.NWIS && window.NWIS.alerts) || [];
        const savedTheme = localStorage.getItem('nwis_map_theme') || (window.NWIS && window.NWIS.settings && window.NWIS.settings.mapTheme) || 'osm';

        // 1. Calculate KPI Metrics from Real Oil India Dataset
        const totalWells = wells.length;
        const activeWells = wells.filter(w => w.status === 'drilling').length;
        const completedWells = wells.filter(w => w.status === 'completed').length;
        const activeWellPct = totalWells > 0 ? Math.round((activeWells / totalWells) * 100) : 0;
        const activeDashOffset = (138.2 - (138.2 * activeWellPct / 100)).toFixed(1);

        const currentDepth = well.currentDepth || 3465;
        const targetDepth = well.targetDepth || 3500;
        const depthPct = targetDepth > 0 ? Math.min(100, Math.round((currentDepth / targetDepth) * 100)) : 0;
        const depthDashOffset = (138.2 - (138.2 * depthPct / 100)).toFixed(1);

        const unackList = alerts.filter(a => !a.acknowledged);
        const unackAlerts = unackList.length;
        const totalAlerts = alerts.length;
        const alertAckPct = totalAlerts > 0 ? Math.round(((totalAlerts - unackAlerts) / totalAlerts) * 100) : 100;
        const alertDashOffset = (138.2 - (138.2 * alertAckPct / 100)).toFixed(1);
        const unackCritCount = unackList.filter(a => a.severity === 'critical').length;
        const unackHighCount = unackList.filter(a => a.severity === 'high').length;
        const alertSummaryText = unackAlerts === 0
            ? 'All hazards reviewed'
            : `${unackCritCount} Critical • ${unackHighCount} High active`;

        // 2. Real Well Performance List (from historical NPT and events)
        const topWellsData = wells.slice(0, 4).map(w => {
            const score = w.score || Math.round(100 - (w.totalNptHours || 40) / 4);
            let badge = 'Good';
            let bg = '#EFF6FF';
            let color = '#1D4ED8';

            if (score >= 94) { badge = 'Excellent'; bg = '#F0FDF4'; color = '#15803D'; }
            else if (score >= 88) { badge = 'Good'; bg = '#EFF6FF'; color = '#1D4ED8'; }
            else if (score >= 82) { badge = 'Strong'; bg = '#F5F3FF'; color = '#6D28D9'; }
            else if (score >= 75) { badge = 'Fair'; bg = '#FFFBEB'; color = '#B45309'; }
            else { badge = 'Improve'; bg = '#FEF2F2'; color = '#B91C1C'; }

            return {
                name: w.name,
                field: w.field || 'Naharkatiya',
                score: score,
                badge: badge,
                bg: bg,
                color: color
            };
        });


        const html = `
            <style>
                .home-container {
                    display: flex;
                    flex-direction: column;
                    gap: 22px;
                }
                
                .home-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 16px;
                    margin-bottom: 4px;
                }
                
                .home-header-left h1 {
                    font-size: 1.45rem;
                    font-weight: 700;
                    color: #111827;
                    margin: 0 0 4px 0;
                    letter-spacing: -0.015em;
                }
                
                .home-header-left p {
                    font-size: 0.85rem;
                    color: #6B7280;
                    margin: 0;
                }

                .home-header-badges {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }

                .frosted-chip {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    background: rgba(255, 255, 255, 0.85);
                    backdrop-filter: blur(10px);
                    -webkit-backdrop-filter: blur(10px);
                    border: 1px solid rgba(226, 232, 240, 0.9);
                    padding: 6px 14px;
                    border-radius: 10px;
                    font-size: 12.5px;
                    font-weight: 500;
                    color: #374151;
                    box-shadow: 0 1px 2px rgba(0,0,0,0.03);
                }

                .pulse-live-dot {
                    width: 7px;
                    height: 7px;
                    background: #22C55E;
                    border-radius: 50%;
                    box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.25);
                    animation: pulse 2s infinite;
                }

                /* KPI ROW */
                .home-kpi-grid {
                    display: grid;
                    grid-template-columns: repeat(3, 1fr);
                    gap: 18px;
                }

                .kpi-stat-box {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-top: 6px;
                }

                .kpi-big-num {
                    font-size: 26px;
                    font-weight: 700;
                    color: #111827;
                    line-height: 1.2;
                }

                .kpi-meta-tag {
                    font-size: 12px;
                    font-weight: 500;
                    margin-top: 4px;
                }

                /* MAP HERO CARD */
                .map-hero-card {
                    padding: 20px;
                    position: relative;
                }

                .map-header-flex {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 14px;
                    flex-wrap: wrap;
                    gap: 12px;
                }

                .map-filter-group {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    flex-wrap: wrap;
                }

                .map-filter-btn {
                    padding: 6px 14px;
                    font-size: 12px;
                    border-radius: 999px;
                    cursor: pointer;
                    background: #FFFFFF;
                    border: 1px solid rgba(220, 216, 208, 0.9);
                    color: #374151;
                    font-weight: 500;
                    transition: all 0.15s ease;
                }

                .map-filter-btn:hover {
                    background: #F9FAFB;
                    border-color: #111827;
                    color: #111827;
                }

                .map-filter-btn.active {
                    background: #111827 !important;
                    color: #FFFFFF !important;
                    border-color: #111827 !important;
                    font-weight: 600 !important;
                    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2) !important;
                }

                .home-map-canvas-wrapper {
                    position: relative;
                    width: 100%;
                    height: 540px;
                    border-radius: 12px;
                    overflow: hidden;
                    border: 1px solid rgba(229, 231, 235, 0.8);
                    box-shadow: inset 0 1px 2px rgba(0,0,0,0.03);
                }

                #home-leaflet-canvas {
                    width: 100%;
                    height: 100%;
                    z-index: 1;
                    background: linear-gradient(90deg, rgba(226,232,240,0.45) 1px, transparent 1px) 0 0 / 28px 28px,
                                linear-gradient(rgba(226,232,240,0.45) 1px, transparent 1px) 0 0 / 28px 28px,
                                #F4F6F9;
                }

                .home-map-status-pill {
                    position: absolute;
                    top: 12px;
                    right: 12px;
                    z-index: 900;
                    background: rgba(255, 255, 255, 0.94);
                    backdrop-filter: blur(10px);
                    border: 1px solid rgba(226, 232, 240, 0.95);
                    padding: 5px 11px;
                    border-radius: 999px;
                    font-size: 11px;
                    font-weight: 600;
                    color: #475569;
                    box-shadow: 0 2px 8px rgba(0,0,0,0.06);
                    display: none;
                    align-items: center;
                    gap: 6px;
                }

                .map-overlay-badge {
                    position: absolute;
                    bottom: 14px;
                    left: 14px;
                    z-index: 900;
                    background: rgba(255, 255, 255, 0.92);
                    backdrop-filter: blur(12px);
                    -webkit-backdrop-filter: blur(12px);
                    border: 1px solid rgba(226, 232, 240, 0.9);
                    padding: 6px 12px;
                    border-radius: 8px;
                    font-size: 11.5px;
                    color: #1F2937;
                    font-weight: 500;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.06);
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }

                /* SECONDARY ROW */
                .home-secondary-grid {
                    display: grid;
                    grid-template-columns: 1.35fr 1fr;
                    gap: 20px;
                }

                .spark-pill-row {
                    display: flex;
                    gap: 8px;
                    margin-top: 14px;
                    flex-wrap: wrap;
                }

                .spark-pill {
                    background: rgba(243, 244, 246, 0.85);
                    border: 1px solid rgba(229, 231, 235, 0.7);
                    padding: 5px 10px;
                    border-radius: 7px;
                    font-size: 11.5px;
                    font-weight: 500;
                    color: #4B5563;
                }

                @media (max-width: 1024px) {
                    .home-secondary-grid { grid-template-columns: 1fr; }
                    .home-kpi-grid { grid-template-columns: 1fr; }
                }
            </style>

            <div class="home-container">
                <!-- TOP HEADER -->
                <div class="home-header">
                    <div class="home-header-left">
                        <h1>Drilling Operations</h1>
                        <p>Real-time well telemetry & predictive offset intelligence across active oilfields</p>
                    </div>
                    <div class="home-header-badges">
                        <div class="frosted-chip">
                            <span class="pulse-live-dot"></span>
                            <span><strong>${well.name || 'NHK-121'}</strong> (${well.field || 'Naharkatiya'}) • ${window.NWIS.utils.formatNumber(currentDepth)}m</span>
                        </div>
                        <button class="btn btn-frosted btn-sm" onclick="window.location.hash='#live-well'">
                            <i data-lucide="activity"></i> Live Telemetry
                        </button>
                    </div>
                </div>

                <!-- 1. KPI CARDS ROW (Clean, airy, non-cluttered) -->
                <div class="home-kpi-grid">
                    <!-- KPI 1: Active Rigs -->
                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; color: #6B7280;">ACTIVE RIGS</h3>
                                <p class="card-subtitle">/ ${totalWells} field wells</p>
                            </div>
                            <i data-lucide="compass" style="color: #3B82F6; width: 16px; height: 16px;"></i>
                        </div>
                        <div class="kpi-stat-box">
                            <div>
                                <div class="kpi-big-num">${activeWells} Rigs</div>
                                <div class="kpi-meta-tag" style="color: #15803D;">${completedWells} completed • ${activeWells} drilling</div>
                            </div>
                            <svg width="50" height="50" viewBox="0 0 56 56">
                                <circle cx="28" cy="28" r="22" stroke="#E5E7EB" stroke-width="4" fill="none"/>
                                <circle cx="28" cy="28" r="22" stroke="#3B82F6" stroke-width="4" fill="none" 
                                        stroke-dasharray="138.2" stroke-dashoffset="${activeDashOffset}" 
                                        stroke-linecap="round" transform="rotate(-90 28 28)"/>
                                <text x="28" y="28" dominant-baseline="central" text-anchor="middle" font-size="11" font-weight="700" fill="#3B82F6">${activeWellPct}%</text>
                            </svg>
                        </div>
                    </div>

                    <!-- KPI 2: Measured Depth -->
                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; color: #6B7280;">MEASURED BIT DEPTH</h3>
                                <p class="card-subtitle">/ ${targetDepth} m target (${well.name || 'NHK-121'})</p>
                            </div>
                            <i data-lucide="arrow-down" style="color: #22C55E; width: 16px; height: 16px;"></i>
                        </div>
                        <div class="kpi-stat-box">
                            <div>
                                <div class="kpi-big-num">${window.NWIS.utils.formatNumber(currentDepth)} m</div>
                                <div class="kpi-meta-tag" style="color: #15803D;">${depthPct}% reached • ${well.formation || 'Tipam Sandstone'}</div>
                            </div>
                            <svg width="50" height="50" viewBox="0 0 56 56">
                                <circle cx="28" cy="28" r="22" stroke="#E5E7EB" stroke-width="4" fill="none"/>
                                <circle cx="28" cy="28" r="22" stroke="#22C55E" stroke-width="4" fill="none" 
                                        stroke-dasharray="138.2" stroke-dashoffset="${depthDashOffset}" 
                                        stroke-linecap="round" transform="rotate(-90 28 28)"/>
                                <text x="28" y="28" dominant-baseline="central" text-anchor="middle" font-size="11" font-weight="700" fill="#22C55E">${depthPct}%</text>
                            </svg>
                        </div>
                    </div>

                    <!-- KPI 3: Open Hazards -->
                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; color: #6B7280;">HAZARD SURVEILLANCE</h3>
                                <p class="card-subtitle">/ ${totalAlerts} historical logs</p>
                            </div>
                            <i data-lucide="shield-alert" style="color: #F59E0B; width: 16px; height: 16px;"></i>
                        </div>
                        <div class="kpi-stat-box">
                            <div>
                                <div class="kpi-big-num">${unackAlerts} Open</div>
                                <div class="kpi-meta-tag" style="color: ${unackAlerts > 0 ? '#B45309' : '#15803D'};">${alertSummaryText}</div>
                            </div>
                            <svg width="50" height="50" viewBox="0 0 56 56">
                                <circle cx="28" cy="28" r="22" stroke="#E5E7EB" stroke-width="4" fill="none"/>
                                <circle cx="28" cy="28" r="22" stroke="#F59E0B" stroke-width="4" fill="none" 
                                        stroke-dasharray="138.2" stroke-dashoffset="${alertDashOffset}" 
                                        stroke-linecap="round" transform="rotate(-90 28 28)"/>
                                <text x="28" y="28" dominant-baseline="central" text-anchor="middle" font-size="11" font-weight="700" fill="#F59E0B">${alertAckPct}%</text>
                            </svg>
                        </div>
                    </div>
                </div>

                <!-- SUB-NAVIGATION PILL TABS (Image 2 Reference) -->
                <div style="display: flex; gap: 8px; margin-top: 4px; align-items: center;">
                    <button class="tab-btn active" style="padding: 6px 16px;">Summary</button>
                    <button class="tab-btn" style="padding: 6px 16px;" onclick="window.location.hash='#live-well'">Drilling Dynamics</button>
                    <button class="tab-btn" style="padding: 6px 16px;" onclick="window.location.hash='#well-comparison'">Geological Correlator</button>
                </div>

                <!-- 2. MAIN PART: INTERACTIVE LEAFLET MAP (Hero Centerpiece) -->
                <div class="card map-hero-card" style="margin-top: 14px;">
                    <div class="map-header-flex">
                        <div>
                            <h2 class="card-title" style="font-size: 1.05rem; margin-bottom: 2px;">Field Operations & Offset GIS Map</h2>
                            <p class="card-subtitle">Surface wellbore coordinates, 5km geodesic proximity buffer & active formation hazard zones</p>
                        </div>

                        <!-- Spaced, Clean White Frosted Filter & Action Buttons -->
                        <div class="map-filter-group">
                            <!-- Base Map Open Map / Satellite Toggle -->
                            <div class="home-map-theme-toggle">
                                <button type="button" class="home-theme-btn ${savedTheme === 'satellite' ? '' : 'active'}" data-theme="osm" title="Standard Open Map">
                                    <i data-lucide="map" style="width: 12px; height: 12px;"></i>
                                    <span>Open Map</span>
                                </button>
                                <button type="button" class="home-theme-btn ${savedTheme === 'satellite' ? 'active' : ''}" data-theme="satellite" title="Satellite Imagery">
                                    <i data-lucide="globe" style="width: 12px; height: 12px;"></i>
                                    <span>Satellite</span>
                                </button>
                            </div>
                            <button class="btn btn-frosted btn-sm map-filter-btn active" data-field="all">All Fields</button>
                            <button class="btn btn-frosted btn-sm map-filter-btn" data-field="Naharkatiya">Naharkatiya</button>
                            <button class="btn btn-frosted btn-sm map-filter-btn" data-field="Moran">Moran</button>
                            <button class="btn btn-frosted btn-sm map-filter-btn" data-field="Hapjan">Hapjan</button>
                            <button class="btn btn-primary btn-sm" onclick="window.location.hash='#nearby-wells'" style="margin-left: 6px;">
                                <i data-lucide="maximize-2"></i> Full GIS Screen
                            </button>
                        </div>
                    </div>

                    <!-- Leaflet Canvas -->
                    <div class="home-map-canvas-wrapper">
                        <div id="home-leaflet-canvas"></div>
                        <div class="home-map-status-pill" id="home-map-status-pill"></div>
                        <div class="map-overlay-badge" id="home-map-overlay-badge">
                            <span style="width: 8px; height: 8px; border-radius: 50%; background: #22C55E; display: inline-block;"></span>
                            <span id="home-map-badge-text">${totalWells} Wells Monitored • 5km Safe Proximity Radius Active</span>
                        </div>
                    </div>
                </div>
            </div>
        `;

        container.innerHTML = html;

        // Initialize Lucide Icons
        if (window.lucide) {
            try { lucide.createIcons(); } catch(e) {}
        }

        // Initialize Leaflet Map
        setTimeout(() => {
            // 1. LEAFLET MAP ENGINE
            const mapCanvas = document.getElementById('home-leaflet-canvas');
            if (!mapCanvas) return;
            if (!window.L) {
                mapCanvas.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#6B7280;font-size:13px;">Map library unavailable. Please refresh the page.</div>';
                return;
            }
            if (window.L) {
                try {
                    window.NWIS_Pages.home.cleanupMap();
                    if (mapCanvas._leaflet_id) {
                        mapCanvas._leaflet_id = null;
                    }

                    const centerLat = well.lat || 27.25705;
                    const centerLng = well.lng || 95.32916;

                    const map = L.map(mapCanvas, {
                        zoomControl: true,
                        scrollWheelZoom: false,
                        attributionControl: false
                    }).setView([centerLat, centerLng], 12);

                    window.NWIS_Pages.home.map = map;

                    let currentBaseLayer = null;
                    let currentLabelsLayer = null;
                    let tileErrorCount = 0;
                    let fallbackStage = 0;
                    const statusPill = document.getElementById('home-map-status-pill');

                    function showMapStatus(text) {
                        if (!statusPill) return;
                        if (!text) {
                            statusPill.style.display = 'none';
                            return;
                        }
                        statusPill.textContent = text;
                        statusPill.style.display = 'inline-flex';
                    }

                    function attachTileFallback(layer, theme) {
                        layer.on('load', () => {
                            if (fallbackStage === 0) showMapStatus('');
                        });
                        layer.on('tileerror', () => {
                            tileErrorCount++;
                            if (theme === 'osm' && fallbackStage === 0 && tileErrorCount >= 2) {
                                fallbackStage = 1;
                                tileErrorCount = 0;
                                showMapStatus('Using backup Street Map tiles');
                                if (currentBaseLayer) {
                                    try { map.removeLayer(currentBaseLayer); } catch(e) {}
                                }
                                currentBaseLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
                                    maxZoom: 19,
                                    keepBuffer: 4,
                                    updateWhenIdle: false
                                }).addTo(map);
                                if (currentBaseLayer.bringToBack) currentBaseLayer.bringToBack();
                                attachTileFallback(currentBaseLayer, 'street_fallback');
                            } else if ((theme === 'street_fallback' || theme === 'satellite') && fallbackStage < 2 && tileErrorCount >= 3) {
                                fallbackStage = 2;
                                tileErrorCount = 0;
                                showMapStatus('Using offline-friendly Terrain fallback');
                                if (currentBaseLayer) {
                                    try { map.removeLayer(currentBaseLayer); } catch(e) {}
                                }
                                currentBaseLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
                                    maxZoom: 19,
                                    keepBuffer: 4,
                                    updateWhenIdle: false
                                }).addTo(map);
                                if (currentBaseLayer.bringToBack) currentBaseLayer.bringToBack();
                                currentBaseLayer.on('tileerror', () => {
                                    showMapStatus('Base map tiles offline — showing well coordinates');
                                });
                            }
                        });
                    }

                    function applyHomeMapTheme(theme) {
                        tileErrorCount = 0;
                        fallbackStage = 0;
                        showMapStatus('');

                        if (currentBaseLayer) {
                            try { map.removeLayer(currentBaseLayer); } catch(e) {}
                            currentBaseLayer = null;
                        }
                        if (currentLabelsLayer) {
                            try { map.removeLayer(currentLabelsLayer); } catch(e) {}
                            currentLabelsLayer = null;
                        }

                        const isFileProto = window.location.protocol === 'file:';

                        if (theme === 'satellite') {
                            currentBaseLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
                                maxZoom: 19,
                                keepBuffer: 4,
                                updateWhenIdle: false,
                                attribution: 'Esri World Imagery'
                            }).addTo(map);
                            attachTileFallback(currentBaseLayer, 'satellite');

                            currentLabelsLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
                                maxZoom: 19,
                                keepBuffer: 4,
                                updateWhenIdle: false
                            }).addTo(map);
                        } else if (isFileProto) {
                            // OpenStreetMap blocks requests with empty Referer (file://), use ArcGIS Street Map directly
                            currentBaseLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
                                maxZoom: 19,
                                keepBuffer: 4,
                                updateWhenIdle: false,
                                attribution: 'Esri World Street Map'
                            }).addTo(map);
                            attachTileFallback(currentBaseLayer, 'street_fallback');
                        } else {
                            currentBaseLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                                maxZoom: 19,
                                keepBuffer: 4,
                                updateWhenIdle: false,
                                attribution: 'OpenStreetMap'
                            }).addTo(map);
                            attachTileFallback(currentBaseLayer, 'osm');
                        }

                        if (currentBaseLayer && currentBaseLayer.bringToBack) {
                            currentBaseLayer.bringToBack();
                        }

                        document.querySelectorAll('.home-theme-btn').forEach(b => {
                            if (b.dataset.theme === theme) b.classList.add('active');
                            else b.classList.remove('active');
                        });

                        try {
                            localStorage.setItem('nwis_map_theme', theme);
                            if (window.NWIS && window.NWIS.settings) window.NWIS.settings.mapTheme = theme;
                        } catch(e) {}
                    }

                    applyHomeMapTheme(savedTheme || 'osm');

                    // Map theme toggle buttons click listener
                    document.querySelectorAll('.home-theme-btn').forEach(btn => {
                        btn.addEventListener('click', function() {
                            applyHomeMapTheme(this.dataset.theme);
                            if (window.NWIS && window.NWIS.utils) {
                                window.NWIS.utils.showToast(`Switched map to ${this.dataset.theme === 'satellite' ? 'Satellite Imagery' : 'Open Map'}`, 'info');
                            }
                        });
                    });

                    // Add 5km proximity radius buffer around active well
                    L.circle([centerLat, centerLng], {
                        radius: 5000,
                        color: '#3B82F6',
                        weight: 1.5,
                        dashArray: '5, 5',
                        fillColor: '#3B82F6',
                        fillOpacity: 0.05
                    }).addTo(map);

                    const markersLayer = L.layerGroup().addTo(map);
                    window.NWIS_Pages.home.markersLayer = markersLayer;

                    function plotMarkers(filterField, shouldFitBounds) {
                        markersLayer.clearLayers();
                        const plottedCoords = [];

                        wells.forEach(w => {
                            if (filterField && filterField !== 'all' && w.field !== filterField) return;
                            if (typeof w.lat !== 'number' || typeof w.lng !== 'number') return;

                            plottedCoords.push([w.lat, w.lng]);
                            const isCurrent = (w.id === well.id);
                            const markerColor = isCurrent ? '#F97316' : (w.status === 'drilling' ? '#3B82F6' : (w.status === 'completed' ? '#10B981' : '#64748B'));

                            const marker = L.circleMarker([w.lat, w.lng], {
                                radius: isCurrent ? 9 : 6.5,
                                color: isCurrent ? '#C2410C' : markerColor,
                                weight: isCurrent ? 3 : 2,
                                fillColor: markerColor,
                                fillOpacity: 0.9
                            });

                            const safeWellId = String(w.id || w.name).replace(/'/g, "\\'");
                            const popupHtml = `
                                <div style="font-family: Inter, sans-serif; padding: 4px; min-width: 210px;">
                                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                                        <strong style="font-size: 13.5px; color: #111827;">${w.name}</strong>
                                        <span style="font-size: 10px; font-weight: 600; padding: 2px 6px; border-radius: 4px; background: ${markerColor}20; color: ${markerColor}; text-transform: uppercase;">${w.status}</span>
                                    </div>
                                    <div style="font-size: 12px; color: #4B5563; line-height: 1.5; margin-bottom: 8px;">
                                        <div><strong>Field:</strong> ${w.field} Field</div>
                                        <div><strong>Depth:</strong> ${w.currentDepth} m / ${w.targetDepth} m</div>
                                        <div><strong>Zone:</strong> ${w.formation || 'Tipam Sandstone'}</div>
                                        <div><strong>Mud Weight:</strong> ${w.mudWeight || 10.6} ppg</div>
                                    </div>
                                    <button class="btn btn-primary btn-sm" style="width: 100%; justify-content: center;" onclick="window.NWIS_Pages.home.monitorWell('${safeWellId}')">
                                        Monitor Telemetry →
                                    </button>
                                </div>
                            `;

                            marker.bindPopup(popupHtml);
                            marker.bindTooltip(w.name + (isCurrent ? ' (Active Rig)' : ''), { direction: 'top', offset: [0, -6] });
                            markersLayer.addLayer(marker);
                        });

                        const badgeText = document.getElementById('home-map-badge-text');
                        if (badgeText) {
                            const scopeLabel = (filterField && filterField !== 'all') ? `${filterField} Field` : '5km Safe Proximity Radius Active';
                            badgeText.textContent = `${plottedCoords.length} Wells Shown • ${scopeLabel}`;
                        }

                        if (shouldFitBounds && plottedCoords.length > 0) {
                            if (filterField === 'all') {
                                map.flyTo([centerLat, centerLng], 12, { animate: true, duration: 0.5 });
                            } else {
                                const bounds = L.latLngBounds(plottedCoords);
                                map.flyToBounds(bounds, { padding: [50, 50], maxZoom: 13, animate: true, duration: 0.5 });
                            }
                        }
                    }

                    plotMarkers('all', false);

                    // Filter click listeners
                    document.querySelectorAll('.map-filter-btn').forEach(btn => {
                        btn.addEventListener('click', function() {
                            document.querySelectorAll('.map-filter-btn').forEach(b => b.classList.remove('active'));
                            this.classList.add('active');
                            plotMarkers(this.dataset.field, true);
                        });
                    });

                    // Ensure map redraws cleanly on any container or window resize (no gray edge strips)
                    const safeInvalidate = () => {
                        if (window.NWIS_Pages.home.map && mapCanvas.isConnected) {
                            try { window.NWIS_Pages.home.map.invalidateSize({ animate: false }); } catch(e) {}
                        }
                    };

                    let resizeTimer = null;
                    const debouncedInvalidate = () => {
                        clearTimeout(resizeTimer);
                        resizeTimer = setTimeout(safeInvalidate, 80);
                    };

                    window.NWIS_Pages.home.windowResizeHandler = debouncedInvalidate;
                    window.addEventListener('resize', debouncedInvalidate);

                    if (typeof ResizeObserver !== 'undefined') {
                        const wrapper = mapCanvas.parentElement || mapCanvas;
                        window.NWIS_Pages.home.resizeObserver = new ResizeObserver(debouncedInvalidate);
                        window.NWIS_Pages.home.resizeObserver.observe(wrapper);
                    }

                    setTimeout(safeInvalidate, 180);
                    setTimeout(safeInvalidate, 500);

                } catch(err) {
                    console.error('Home map init error:', err);
                }
            }

        }, 80);
    },

    monitorWell: function(wellId) {
        if (window.App && typeof window.App.setActiveWell === 'function') {
            window.App.setActiveWell(wellId, { silent: true });
        } else {
            window.NWIS.activeWellId = wellId;
            try { localStorage.setItem('nwis_active_well', wellId); } catch(e) {}
        }
        window.location.hash = '#live-well';
    },

    runPrompt: function(query) {
        if (!query) return;
        if (window.NWIS_Pages && window.NWIS_Pages.askSearch) {
            window.NWIS_Pages.askSearch.lastQuery = query;
        }
        window.location.hash = '#ask-search';
    }
};
