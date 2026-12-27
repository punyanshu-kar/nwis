/**
 * NWIS V2.0 — Nearby Wells GIS & Offset Map
 * Leaflet map engine displaying 20 real oilfield wells across Upper Assam
 * (Naharkatia, Moran, Hapjan fields) with interactive proximity radius,
 * customisable base layers (Open Map, Satellite Map, Topographic Terrain),
 * satellite label overlays, re-centering controls, and offset intelligence popups.
 */
window.NWIS_Pages = window.NWIS_Pages || {};

window.NWIS_Pages.nearbyWells = {
    map: null,
    radiusCircle: null,
    markersLayer: null,
    hazardsLayer: null,
    baseTileLayer: null,
    labelsTileLayer: null,
    resizeObserver: null,
    windowResizeHandler: null,
    currentTheme: localStorage.getItem('nwis_map_theme') || (window.NWIS && window.NWIS.settings && window.NWIS.settings.mapTheme) || 'osm',
    showLabels: localStorage.getItem('nwis_map_labels') !== 'false',
    currentRadiusKm: 15,
    selectedField: 'all',
    showMarkers: true,
    showRadius: true,
    showHazards: true,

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
        // Destroy existing map instance & observers if any
        this.cleanupMap();

        const wells = (window.NWIS && window.NWIS.wells) || [];
        const activeWell = (window.NWIS && window.NWIS.utils && window.NWIS.utils.getActiveWell()) || wells[0] || { lat: 27.25705, lng: 95.32916, name: 'NHK-121' };

        let html = `
            <style>
                .map-wrapper { position: relative; width: 100%; height: calc(100vh - 110px); border-radius: 14px; overflow: hidden; border: 1px solid rgba(229, 231, 235, 0.9); }
                #leaflet-map-canvas {
                    width: 100%;
                    height: 100%;
                    z-index: 1;
                    background: linear-gradient(90deg, rgba(226,232,240,0.45) 1px, transparent 1px) 0 0 / 28px 28px,
                                linear-gradient(rgba(226,232,240,0.45) 1px, transparent 1px) 0 0 / 28px 28px,
                                #F4F6F9;
                }
                .nearby-map-status-pill { position: absolute; top: 62px; right: 16px; z-index: 950; background: rgba(255,255,255,0.95); backdrop-filter: blur(10px); border: 1px solid rgba(226,232,240,0.95); padding: 5px 11px; border-radius: 999px; font-size: 11px; font-weight: 600; color: #475569; box-shadow: 0 2px 8px rgba(0,0,0,0.06); display: none; }
                
                .map-control-floating { position: absolute; top: 16px; left: 16px; z-index: 1000; width: 300px; max-width: calc(100% - 32px); background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border: 1px solid rgba(228, 224, 216, 0.95); border-radius: 18px; padding: 18px 20px; box-shadow: 0 10px 30px rgba(30, 25, 15, 0.08); font-family: Inter, sans-serif; }
                .map-legend-floating { position: absolute; bottom: 20px; left: 16px; z-index: 1000; background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border: 1px solid rgba(228, 224, 216, 0.95); border-radius: 16px; padding: 14px 18px; box-shadow: 0 6px 20px rgba(30, 25, 15, 0.06); font-size: 12px; }

                @media (max-width: 1180px) {
                    .map-control-floating { top: 64px; width: 268px; padding: 14px 16px; }
                    .nearby-map-status-pill { top: 64px; }
                }
                @media (max-width: 820px) {
                    .map-control-floating { width: 245px; top: 62px; }
                    .map-legend-floating { display: none; }
                }
                
                .pulse-marker { animation: pulseGlow 1.8s infinite; }
                @keyframes pulseGlow {
                    0% { stroke-width: 3; stroke-opacity: 1; }
                    50% { stroke-width: 10; stroke-opacity: 0.3; }
                    100% { stroke-width: 3; stroke-opacity: 1; }
                }
            </style>

            <div class="map-wrapper">
                <div id="leaflet-map-canvas"></div>
                <div class="nearby-map-status-pill" id="nearby-map-status-pill"></div>

                <!-- Floating Map Theme Quick Toggle (Top Right) -->
                <div class="map-theme-switcher-floating" id="map-theme-switcher">
                    <button type="button" class="map-theme-pill-btn ${this.currentTheme === 'osm' ? 'active' : ''}" data-theme="osm" title="Standard Street & River Navigation Map">
                        <i data-lucide="map"></i>
                        <span>Open Map</span>
                    </button>
                    <button type="button" class="map-theme-pill-btn ${this.currentTheme === 'satellite' ? 'active' : ''}" data-theme="satellite" title="High-Resolution Satellite Aerial Photography">
                        <i data-lucide="globe"></i>
                        <span>Satellite Map</span>
                    </button>
                    <button type="button" class="map-theme-pill-btn ${this.currentTheme === 'topo' ? 'active' : ''}" data-theme="topo" title="Topographic Elevation & Contours">
                        <i data-lucide="mountain"></i>
                        <span>Terrain</span>
                    </button>
                </div>

                <!-- Floating Map Action Buttons (Bottom Right above zoom) -->
                <div class="map-actions-floating">
                    <button type="button" class="map-action-fab" id="map-recenter-btn" title="Re-center on Active Well (${activeWell.name || 'NHK-121'})">
                        <i data-lucide="crosshair"></i>
                    </button>
                    <button type="button" class="map-action-fab" id="map-fitbounds-btn" title="Fit All Filtered Wells in View">
                        <i data-lucide="maximize"></i>
                    </button>
                </div>

                <!-- Floating Control Panel -->
                <div class="map-control-floating">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                        <h3 style="font-size: 15px; font-weight: 700; color: #111827; margin: 0;">Offset Well Intelligence</h3>
                    </div>


                    <!-- Field Selector -->
                    <div style="margin-bottom: 14px;">
                        <label style="font-size: 11px; font-weight: 600; color: #6B7280; text-transform: uppercase; letter-spacing: 0.5px;">Hydrocarbon Field</label>
                        <select id="map-field-select" style="width: 100%; padding: 8px 10px; border: 1px solid #D1D5DB; border-radius: 6px; font-size: 13px; color: #111827; margin-top: 4px; outline: none; background: #FFF;">
                            <option value="all" ${this.selectedField === 'all' ? 'selected' : ''}>All Fields (Naharkatia, Moran, Hapjan)</option>
                            <option value="Naharkatia" ${this.selectedField === 'Naharkatia' ? 'selected' : ''}>Naharkatia Field</option>
                            <option value="Moran" ${this.selectedField === 'Moran' ? 'selected' : ''}>Moran Field</option>
                            <option value="Hapjan" ${this.selectedField === 'Hapjan' ? 'selected' : ''}>Hapjan Field</option>
                        </select>
                    </div>

                    <!-- Proximity Radius Slider -->
                    <div style="margin-bottom: 14px;">
                        <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px;">
                            <span style="font-weight: 600; color: #4B5563;">Proximity Radius</span>
                            <span style="font-weight: 700; color: #4F7DF3;" id="radius-val-label">${this.currentRadiusKm} km</span>
                        </div>
                        <input type="range" id="radius-range-slider" min="2" max="50" step="1" value="${this.currentRadiusKm}" style="width: 100%; accent-color: #4F7DF3; cursor: pointer;">
                    </div>

                    <!-- Layers Toggles -->
                    <div style="font-size: 12px; color: #374151; display: flex; flex-direction: column; gap: 8px; border-top: 1px solid #F3F4F6; padding-top: 10px;">
                        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                            <input type="checkbox" id="layer-toggle-markers" ${this.showMarkers ? 'checked' : ''}>
                            <span>Wellbore Surface Locations</span>
                        </label>
                        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                            <input type="checkbox" id="layer-toggle-radius" ${this.showRadius ? 'checked' : ''}>
                            <span>Geodesic Proximity Boundary</span>
                        </label>
                        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                            <input type="checkbox" id="layer-toggle-hazards" ${this.showHazards ? 'checked' : ''}>
                            <span>Historical Hazard Incidents</span>
                        </label>
                        <label id="row-toggle-labels" style="display: ${this.currentTheme === 'satellite' ? 'flex' : 'none'}; align-items: center; gap: 8px; cursor: pointer;">
                            <input type="checkbox" id="layer-toggle-labels" ${this.showLabels ? 'checked' : ''}>
                            <span>Satellite Town & Boundary Labels</span>
                        </label>
                    </div>

                    <div id="map-wells-summary" style="font-size: 11px; color: #6B7280; margin-top: 12px; padding-top: 8px; border-top: 1px solid #F3F4F6;">
                        Showing wells within ${this.currentRadiusKm} km of ${activeWell.name || 'Active Well'}.
                    </div>
                </div>

                <!-- Floating Legend -->
                <div class="map-legend-floating">
                    <div style="font-weight: 700; margin-bottom: 6px; color: #111827;">Legend</div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <div style="display: flex; align-items: center; gap: 8px;"><span style="width: 11px; height: 11px; border-radius: 50%; background: #EF4444; border: 2px solid #FFFFFF; box-shadow: 0 0 4px rgba(0,0,0,0.4);"></span><span>Active Spud (${activeWell.name || 'NHK-121'})</span></div>
                        <div style="display: flex; align-items: center; gap: 8px;"><span style="width: 10px; height: 10px; border-radius: 50%; background: #22C55E; border: 1.5px solid #FFFFFF;"></span><span>Drilling Well</span></div>
                        <div style="display: flex; align-items: center; gap: 8px;"><span style="width: 10px; height: 10px; border-radius: 50%; background: #3B82F6; border: 1.5px solid #FFFFFF;"></span><span>Completed Well</span></div>
                        <div style="display: flex; align-items: center; gap: 8px;"><span style="width: 10px; height: 10px; border-radius: 50%; background: #F59E0B; border: 1.5px solid #FFFFFF;"></span><span>Suspended / Evaluated</span></div>
                        <div style="display: flex; align-items: center; gap: 8px;"><span style="width: 8px; height: 8px; border-radius: 50%; background: #DC2626; border: 1px solid #FFFFFF;"></span><span>Historical Hazard Incident</span></div>
                    </div>
                </div>
            </div>
        `;

        container.innerHTML = html;

        // Initialize Icons
        if (window.lucide) {
            try { lucide.createIcons(); } catch(e) {}
        }

        // Initialize Leaflet Map
        setTimeout(() => {
            this.initLeaflet(activeWell, wells);
            this.bindControls();
        }, 100);
    },

    initLeaflet: function(activeWell, wells) {
        const mapEl = document.getElementById('leaflet-map-canvas');
        if (!mapEl) return;
        if (!window.L) {
            mapEl.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#6B7280;font-size:13px;">Map library unavailable. Please refresh the page.</div>';
            return;
        }

        this.cleanupMap();
        if (mapEl._leaflet_id) {
            mapEl._leaflet_id = null;
        }

        const centerLat = activeWell.lat || 27.25705;
        const centerLng = activeWell.lng || 95.32916;

        this.map = L.map(mapEl, {
            center: [centerLat, centerLng],
            zoom: 11,
            zoomControl: false,
            attributionControl: false
        });

        // Add Zoom Control to Bottom Right
        L.control.zoom({ position: 'bottomright' }).addTo(this.map);

        // Apply Configured Base Map Layer (Open Map, Satellite, or Terrain)
        this.setBaseMap(this.currentTheme);

        this.markersLayer = L.layerGroup().addTo(this.map);
        this.hazardsLayer = L.layerGroup().addTo(this.map);

        this.updateMapLayers(activeWell, wells);

        // Keep map sized cleanly on window resize, sidebar collapse, or pane changes
        const safeInvalidate = () => {
            if (this.map && mapEl.isConnected) {
                try { this.map.invalidateSize({ animate: false }); } catch(e) {}
            }
        };
        let resizeTimer = null;
        const debouncedInvalidate = () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(safeInvalidate, 80);
        };
        this.windowResizeHandler = debouncedInvalidate;
        window.addEventListener('resize', debouncedInvalidate);

        if (typeof ResizeObserver !== 'undefined') {
            const wrapper = mapEl.parentElement || mapEl;
            this.resizeObserver = new ResizeObserver(debouncedInvalidate);
            this.resizeObserver.observe(wrapper);
        }

        setTimeout(safeInvalidate, 180);
        setTimeout(safeInvalidate, 500);
    },

    showTileStatus: function(msg) {
        const pill = document.getElementById('nearby-map-status-pill');
        if (!pill) return;
        if (!msg) {
            pill.style.display = 'none';
            return;
        }
        pill.textContent = msg;
        pill.style.display = 'block';
    },

    attachTileFallback: function(layer, theme) {
        let errorCount = 0;
        let fallbackStage = 0;

        layer.on('load', () => {
            if (fallbackStage === 0) this.showTileStatus('');
        });

        layer.on('tileerror', () => {
            errorCount++;
            if (!this.map) return;

            if (theme === 'osm' && fallbackStage === 0 && errorCount >= 2) {
                fallbackStage = 1;
                errorCount = 0;
                this.showTileStatus('Using backup Street Map tiles');
                if (this.baseTileLayer) {
                    try { this.map.removeLayer(this.baseTileLayer); } catch(e) {}
                }
                this.baseTileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
                    maxZoom: 19,
                    keepBuffer: 4,
                    updateWhenIdle: false
                }).addTo(this.map);
                if (this.baseTileLayer.bringToBack) this.baseTileLayer.bringToBack();
                this.attachTileFallback(this.baseTileLayer, 'street_fallback');
            } else if ((theme === 'street_fallback' || theme === 'satellite') && fallbackStage < 2 && errorCount >= 3) {
                fallbackStage = 2;
                errorCount = 0;
                this.showTileStatus('Using Terrain fallback tiles');
                if (this.baseTileLayer) {
                    try { this.map.removeLayer(this.baseTileLayer); } catch(e) {}
                }
                this.baseTileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
                    maxZoom: 19,
                    keepBuffer: 4,
                    updateWhenIdle: false
                }).addTo(this.map);
                if (this.baseTileLayer.bringToBack) this.baseTileLayer.bringToBack();
                this.baseTileLayer.on('tileerror', () => {
                    this.showTileStatus('Base map tiles offline — showing well coordinates');
                });
            }
        });
    },

    setBaseMap: function(theme) {
        if (!this.map) return;
        this.currentTheme = theme || 'osm';
        this.showTileStatus('');
        
        // Persist preference
        try {
            localStorage.setItem('nwis_map_theme', this.currentTheme);
            if (window.NWIS && window.NWIS.settings) {
                window.NWIS.settings.mapTheme = this.currentTheme;
            }
        } catch(e) {}

        // Remove existing tile layers cleanly
        if (this.baseTileLayer) {
            try { this.map.removeLayer(this.baseTileLayer); } catch(e) {}
            this.baseTileLayer = null;
        }
        if (this.labelsTileLayer) {
            try { this.map.removeLayer(this.labelsTileLayer); } catch(e) {}
            this.labelsTileLayer = null;
        }

        const isFileProto = window.location.protocol === 'file:';

        if (this.currentTheme === 'satellite') {
            // High Resolution Esri World Imagery (Satellite)
            this.baseTileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
                maxZoom: 19,
                keepBuffer: 4,
                updateWhenIdle: false,
                attribution: 'Esri World Imagery'
            }).addTo(this.map);
            this.attachTileFallback(this.baseTileLayer, 'satellite');

            // Optional Reference Labels Overlay (Towns, Roads, Boundaries)
            if (this.showLabels) {
                this.labelsTileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
                    maxZoom: 19,
                    keepBuffer: 4,
                    updateWhenIdle: false
                }).addTo(this.map);
            }
        } else if (this.currentTheme === 'topo') {
            // Topographic Shaded Terrain Map
            this.baseTileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
                maxZoom: 19,
                keepBuffer: 4,
                updateWhenIdle: false,
                attribution: 'Esri World Topo'
            }).addTo(this.map);
            this.attachTileFallback(this.baseTileLayer, 'topo');
        } else if (isFileProto) {
            // OpenStreetMap blocks file:// (no Referer); use ArcGIS Street Map directly
            this.baseTileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
                maxZoom: 19,
                keepBuffer: 4,
                updateWhenIdle: false,
                attribution: 'Esri World Street Map'
            }).addTo(this.map);
            this.attachTileFallback(this.baseTileLayer, 'street_fallback');
        } else {
            // OpenStreetMap (Open Map / Standard Street & Hydrography)
            this.baseTileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19,
                keepBuffer: 4,
                updateWhenIdle: false,
                attribution: 'OpenStreetMap'
            }).addTo(this.map);
            this.attachTileFallback(this.baseTileLayer, 'osm');
        }

        // Ensure Base Map Layer stays at the bottom
        if (this.baseTileLayer && this.baseTileLayer.bringToBack) {
            this.baseTileLayer.bringToBack();
        }

        // Update radius fill opacity smoothly to match base theme
        if (this.radiusCircle && this.radiusCircle.setStyle) {
            this.radiusCircle.setStyle({ fillOpacity: this.currentTheme === 'satellite' ? 0.12 : 0.08 });
        }

        // Update button active states in both floating quick-switcher and panel
        document.querySelectorAll('.map-theme-pill-btn, .map-theme-btn').forEach(btn => {
            if (btn.dataset.theme === this.currentTheme) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });

        // Show/hide Satellite Labels toggle in the layers list
        const labelsRow = document.getElementById('row-toggle-labels');
        if (labelsRow) {
            labelsRow.style.display = (this.currentTheme === 'satellite') ? 'flex' : 'none';
        }
    },

    toggleLabels: function(enabled) {
        this.showLabels = !!enabled;
        try {
            localStorage.setItem('nwis_map_labels', this.showLabels ? 'true' : 'false');
        } catch(e) {}

        if (this.currentTheme === 'satellite' && this.map) {
            if (this.showLabels) {
                if (!this.labelsTileLayer) {
                    this.labelsTileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
                        maxZoom: 19
                    }).addTo(this.map);
                }
            } else {
                if (this.labelsTileLayer) {
                    try { this.map.removeLayer(this.labelsTileLayer); } catch(e) {}
                    this.labelsTileLayer = null;
                }
            }
        }
    },

    recenterMap: function(activeWell) {
        if (!this.map) return;
        const centerLat = activeWell.lat || 27.25705;
        const centerLng = activeWell.lng || 95.32916;
        this.map.flyTo([centerLat, centerLng], 12, { animate: true, duration: 0.8 });
        if (window.NWIS && window.NWIS.utils) {
            window.NWIS.utils.showToast(`Centered on ${activeWell.name || 'Active Well'}`, 'info');
        }
    },

    fitAllWells: function(wells, activeWell) {
        if (!this.map || !wells || wells.length === 0) return;
        const bounds = L.latLngBounds([activeWell.lat, activeWell.lng], [activeWell.lat, activeWell.lng]);
        
        wells.forEach(w => {
            if (this.selectedField !== 'all' && w.field !== this.selectedField) return;
            const dist = window.NWIS_SpatialEngine.haversineDistanceKm(activeWell.lat, activeWell.lng, w.lat, w.lng);
            if (dist <= this.currentRadiusKm) {
                bounds.extend([w.lat, w.lng]);
            }
        });

        this.map.fitBounds(bounds, { padding: [60, 60], maxZoom: 14, animate: true });
        if (window.NWIS && window.NWIS.utils) {
            window.NWIS.utils.showToast('Fit camera bounds to filtered wells', 'info');
        }
    },

    updateMapLayers: function(activeWell, wells) {
        if (!this.map) return;

        // 1. Proximity Radius Circle
        if (this.radiusCircle) {
            try { this.map.removeLayer(this.radiusCircle); } catch(e) {}
            this.radiusCircle = null;
        }

        if (this.showRadius) {
            this.radiusCircle = L.circle([activeWell.lat, activeWell.lng], {
                radius: this.currentRadiusKm * 1000,
                color: '#3B82F6',
                fillColor: '#3B82F6',
                fillOpacity: this.currentTheme === 'satellite' ? 0.12 : 0.08,
                weight: 2,
                dashArray: '5, 6'
            }).addTo(this.map);
        }

        // 2. Well Markers
        this.markersLayer.clearLayers();
        if (this.showMarkers) {
            let visibleCount = 0;

            wells.forEach(w => {
                if (this.selectedField !== 'all' && w.field !== this.selectedField) return;

                const dist = window.NWIS_SpatialEngine.haversineDistanceKm(activeWell.lat, activeWell.lng, w.lat, w.lng);
                const isActive = (w.id === activeWell.id || w.name === activeWell.name);

                if (dist <= this.currentRadiusKm || isActive) {
                    visibleCount++;
                    const isDrilling = w.status === 'drilling';
                    const markerColor = isActive ? '#EF4444' : (isDrilling ? '#22C55E' : (w.status === 'suspended' ? '#F59E0B' : '#3B82F6'));

                    const marker = L.circleMarker([w.lat, w.lng], {
                        radius: isActive ? 10 : 7.5,
                        color: '#FFFFFF',
                        fillColor: markerColor,
                        fillOpacity: 0.95,
                        weight: isActive ? 2.5 : 2,
                        className: isActive ? 'pulse-marker' : ''
                    });

                    // Rich Popup Content
                    const popupHtml = `
                        <div style="font-family: Inter, sans-serif; min-width: 215px;">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                                <strong style="font-size: 14px; color: #111827;">${w.name}</strong>
                                <span style="font-size: 10px; font-weight: 600; padding: 2px 6px; border-radius: 4px; background: #F3F4F6; text-transform: uppercase;">${w.status}</span>
                            </div>
                            <div style="font-size: 12px; color: #6B7280; margin-bottom: 8px; line-height: 1.5;">
                                <div><strong>Field:</strong> ${w.field} (${w.type || 'Development'})</div>
                                <div><strong>Depth:</strong> ${w.currentDepth} m / ${w.totalDepth || w.targetDepth} m TD</div>
                                <div><strong>Formation:</strong> ${w.formation || 'Tipam Sandstone'}</div>
                                <div><strong>Distance:</strong> ${dist.toFixed(2)} km from ${activeWell.name}</div>
                                <div><strong>Historical Events:</strong> ${w.nEvents || 0} incidents</div>
                            </div>
                            <button onclick="window.NWIS_Pages.nearbyWells.setActive('${w.id || w.name}')" 
                                    style="width: 100%; padding: 7px; background: #2563EB; color: white; border: none; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer; transition: background 0.15s ease;">
                                Set as Active Well
                            </button>
                        </div>
                    `;

                    marker.bindPopup(popupHtml);
                    marker.bindTooltip(w.name, { permanent: false, direction: 'top' });
                    this.markersLayer.addLayer(marker);
                }
            });

            const summaryEl = document.getElementById('map-wells-summary');
            if (summaryEl) {
                summaryEl.innerText = `Showing ${visibleCount} wells within ${this.currentRadiusKm} km of ${activeWell.name}.`;
            }
        }

        // 3. Historical Hazard Incidents Layer (deterministic radial offsets so markers don't jump)
        this.hazardsLayer.clearLayers();
        if (this.showHazards && window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.events) {
            window.OIL_INDIA_DATA.events.forEach((e, idx) => {
                const parentWell = wells.find(w => w.code === e.well_id);
                if (!parentWell) return;
                if (this.selectedField !== 'all' && parentWell.field !== this.selectedField) return;

                const dist = window.NWIS_SpatialEngine.haversineDistanceKm(activeWell.lat, activeWell.lng, parentWell.lat, parentWell.lng);
                if (dist <= this.currentRadiusKm) {
                    const angle = ((idx * 137.508) % 360) * (Math.PI / 180);
                    const ringRadius = 0.0009 + ((idx % 4) * 0.00045);
                    const offsetLat = parentWell.lat + Math.sin(angle) * ringRadius;
                    const offsetLng = parentWell.lng + Math.cos(angle) * ringRadius;

                    const hazardMarker = L.circleMarker([offsetLat, offsetLng], {
                        radius: 4.5,
                        color: '#FFFFFF',
                        fillColor: '#EF4444',
                        fillOpacity: 0.85,
                        weight: 1.5
                    });

                    hazardMarker.bindPopup(`
                        <div style="font-family: Inter, sans-serif; font-size: 12px; line-height: 1.4;">
                            <strong style="color: #DC2626;">${e.event_type.replace(/_/g, ' ')}</strong><br>
                            <strong>Depth:</strong> ${e.depth_m} m (${e.formation})<br>
                            <strong>Well:</strong> ${parentWell.name}<br>
                            <p style="margin: 4px 0 0; color: #4B5563;">${e.description}</p>
                        </div>
                    `);
                    this.hazardsLayer.addLayer(hazardMarker);
                }
            });
        }
    },

    bindControls: function() {
        const slider = document.getElementById('radius-range-slider');
        const label = document.getElementById('radius-val-label');
        const fieldSelect = document.getElementById('map-field-select');
        const toggleMarkers = document.getElementById('layer-toggle-markers');
        const toggleRadius = document.getElementById('layer-toggle-radius');
        const toggleHazards = document.getElementById('layer-toggle-hazards');
        const toggleLabels = document.getElementById('layer-toggle-labels');
        const recenterBtn = document.getElementById('map-recenter-btn');
        const fitBoundsBtn = document.getElementById('map-fitbounds-btn');

        const activeWell = (window.NWIS && window.NWIS.utils && window.NWIS.utils.getActiveWell()) || {};
        const wells = (window.NWIS && window.NWIS.wells) || [];

        // 1. Map Theme Switcher Buttons (Floating Pill and Panel Segmented Control)
        document.querySelectorAll('.map-theme-pill-btn, .map-theme-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const targetBtn = e.currentTarget;
                const theme = targetBtn.dataset.theme;
                if (theme) {
                    this.setBaseMap(theme);
                    if (window.NWIS && window.NWIS.utils) {
                        const themeNames = { osm: 'Open Map', satellite: 'Satellite Map', topo: 'Terrain Map' };
                        window.NWIS.utils.showToast(`Switched map style to ${themeNames[theme] || theme}`, 'info');
                    }
                }
            });
        });

        // 2. Satellite Labels Toggle
        if (toggleLabels) {
            toggleLabels.addEventListener('change', (e) => {
                this.toggleLabels(e.target.checked);
            });
        }

        // 3. Re-Center on Active Well
        if (recenterBtn) {
            recenterBtn.addEventListener('click', () => {
                this.recenterMap(activeWell);
            });
        }

        // 4. Fit All Filtered Wells Bounds
        if (fitBoundsBtn) {
            fitBoundsBtn.addEventListener('click', () => {
                this.fitAllWells(wells, activeWell);
            });
        }

        // 5. Radius Slider
        if (slider) {
            slider.addEventListener('input', (e) => {
                this.currentRadiusKm = Number(e.target.value);
                if (label) label.innerText = `${this.currentRadiusKm} km`;
                this.updateMapLayers(activeWell, wells);
            });
        }

        // 6. Field Dropdown Filter
        if (fieldSelect) {
            fieldSelect.addEventListener('change', (e) => {
                this.selectedField = e.target.value;
                this.updateMapLayers(activeWell, wells);
            });
        }

        // 7. Layer Visibility Checkboxes
        if (toggleMarkers) {
            toggleMarkers.addEventListener('change', (e) => {
                this.showMarkers = e.target.checked;
                this.updateMapLayers(activeWell, wells);
            });
        }

        if (toggleRadius) {
            toggleRadius.addEventListener('change', (e) => {
                this.showRadius = e.target.checked;
                this.updateMapLayers(activeWell, wells);
            });
        }

        if (toggleHazards) {
            toggleHazards.addEventListener('change', (e) => {
                this.showHazards = e.target.checked;
                this.updateMapLayers(activeWell, wells);
            });
        }

        // Refresh icons for new markup
        if (window.lucide) {
            try { lucide.createIcons(); } catch(e) {}
        }
    },

    setActive: function(wellId) {
        if (window.App && typeof window.App.setActiveWell === 'function') {
            window.App.setActiveWell(wellId, { silent: true });
        } else {
            window.NWIS.activeWellId = wellId;
            try { localStorage.setItem('nwis_active_well', wellId); } catch(e) {}
        }
        window.NWIS.utils.showToast(`Set active well to ${wellId}`, 'info');
        const container = document.getElementById('page-content');
        if (container) this.render(container);
    }
};
