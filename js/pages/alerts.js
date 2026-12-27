/**
 * NWIS V2.0 — Alerts & Warnings Hub
 * Ingests real historical drilling hazards from Oil India Limited,
 * provides multi-criteria filtering, actionable engineering mitigations,
 * live keyword search across all hazard details,
 * and syncs operator acknowledgements to Cloud Firestore.
 */
window.NWIS_Pages = window.NWIS_Pages || {};

window.NWIS_Pages.alerts = {
    currentFilter: 'all',
    searchQuery: '',

    render: function(container) {
        let alerts = (window.NWIS && window.NWIS.alerts) || [];
        // Filter out incomplete/corrupted entries (like depth 0 with no description or title)
        alerts = alerts.filter(a => a && (a.title || a.description || a.type) && (a.depth !== 0 || a.title));

        // Calculate Real Severity Counts
        const counts = {
            critical: alerts.filter(a => a.severity === 'critical').length,
            high: alerts.filter(a => a.severity === 'high').length,
            medium: alerts.filter(a => a.severity === 'medium').length,
            low: alerts.filter(a => a.severity === 'low').length,
            unack: alerts.filter(a => !a.acknowledged).length
        };

        const filterAlerts = (filter, query) => {
            let list = alerts;
            if (filter === 'unack') list = list.filter(a => !a.acknowledged);
            else if (filter !== 'all') list = list.filter(a => a.severity === filter);

            if (query && query.trim().length > 0) {
                const q = query.trim().toLowerCase();
                list = list.filter(a => {
                    const title = (a.title || a.name || a.type || '').toLowerCase();
                    const desc = (a.description || a.desc || '').toLowerCase();
                    const well = (a.wellName || a.wellId || '').toLowerCase();
                    const field = (a.field || '').toLowerCase();
                    const formation = (a.formation || '').toLowerCase();
                    const mit = (a.mitigation || '').toLowerCase();
                    const lesson = (a.lesson || '').toLowerCase();
                    const sev = (a.severity || '').toLowerCase();
                    const depth = (a.depth != null ? String(a.depth) : '');

                    return title.includes(q) || desc.includes(q) || well.includes(q) || 
                           field.includes(q) || formation.includes(q) || mit.includes(q) || 
                           lesson.includes(q) || sev.includes(q) || depth.includes(q);
                });
            }
            return list;
        };

        const activeList = filterAlerts(this.currentFilter, this.searchQuery);

        let html = `
            <style>
                .alerts-kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; margin-bottom: 24px; }
                .alert-stat-card { background: #FFFFFF; border: 1px solid rgba(228, 224, 216, 0.95); border-radius: 16px; padding: 18px 20px; box-shadow: 0 2px 6px -1px rgba(0,0,0,0.03); cursor: pointer; transition: all 0.2s; }
                .alert-stat-card:hover { transform: translateY(-2px); box-shadow: 0 4px 14px rgba(0,0,0,0.06); border-color: #111827; }
                .stat-num { font-size: 30px; font-weight: 700; margin-top: 6px; }
                
                .alerts-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 14px; margin-bottom: 20px; flex-wrap: wrap; }
                .filter-tabs { display: flex; gap: 8px; flex-wrap: wrap; padding-bottom: 2px; }
                .tab-btn { padding: 7px 16px; border-radius: 999px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid rgba(220, 216, 208, 0.9); background: #FFFFFF; color: #374151; transition: all 0.15s ease; white-space: nowrap; box-shadow: 0 1px 2px rgba(0,0,0,0.02); }
                .tab-btn:hover { background: #F9FAFB; border-color: #111827; color: #111827; }
                .tab-btn.active { background: #111827 !important; color: #FFFFFF !important; border-color: #111827 !important; font-weight: 600 !important; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18) !important; }
                
                .alerts-search-wrap { position: relative; min-width: 300px; max-width: 460px; flex: 1; }
                .alerts-search-input { width: 100%; height: 38px; padding: 0 34px 0 38px; border-radius: 10px; border: 1px solid #D1D5DB; background: #FFFFFF; font-size: 13px; color: #111827; outline: none; transition: border-color 0.2s, box-shadow 0.2s; box-shadow: 0 1px 2px rgba(0,0,0,0.02); }
                .alerts-search-input:focus { border-color: #2563EB; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
                .alerts-search-icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); width: 16px; height: 16px; color: #9CA3AF; pointer-events: none; }
                .alerts-search-clear { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; background: #E5E7EB; border: none; border-radius: 50%; cursor: pointer; color: #4B5563; font-size: 12px; font-weight: 700; line-height: 1; }
                .alerts-search-clear:hover { background: #D1D5DB; color: #111827; }

                /* Clear Box Card Styling (NO border-left lines) */
                .alert-card { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 14px; padding: 22px 24px; margin-bottom: 18px; box-shadow: 0 1px 3px rgba(0,0,0,0.02), 0 4px 14px rgba(0,0,0,0.04); transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1); position: relative; overflow: hidden; }
                .alert-card:hover { border-color: #CBD5E1; box-shadow: 0 4px 18px rgba(0,0,0,0.06); }
                .alert-card.acknowledged { background: #FAFAFA; border-color: #E2E8F0; }
                .alert-card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 8px; }
                .alert-title { font-size: 16px; font-weight: 700; color: #0F172A; }
                .alert-desc { font-size: 13.5px; color: #334155; margin-bottom: 14px; line-height: 1.55; }

                /* Clear Parameters Bar */
                .alert-meta-bar { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
                .alert-meta-chip { display: inline-flex; align-items: center; gap: 6px; background: #F8FAFC; border: 1px solid #E2E8F0; padding: 5px 12px; border-radius: 6px; font-size: 13px; color: #475569; }
                .alert-meta-chip strong { color: #0F172A; }
                
                /* Clear Inner Boxes for Mitigations and Historical Lessons */
                .hazard-clear-box { border-radius: 10px; padding: 12px 16px; margin-top: 10px; }
                .hazard-clear-box-header { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; margin-bottom: 4px; }
                .hazard-clear-box-body { font-size: 13.5px; line-height: 1.55; }
                
                .mitigation-clear-box { background: #F8FAFC; border: 1px solid #E2E8F0; }
                .mitigation-clear-box .hazard-clear-box-header { color: #1E3A8A; }
                .mitigation-clear-box .hazard-clear-box-body { color: #334155; }
                
                .lesson-clear-box { background: #F0FDF4; border: 1px solid #BBF7D0; }
                .lesson-clear-box .hazard-clear-box-header { color: #166534; }
                .lesson-clear-box .hazard-clear-box-body { color: #15803D; }

                @media (max-width: 900px) { .alerts-kpi-grid { grid-template-columns: repeat(2, 1fr); } }
                @media (max-width: 600px) { .alerts-kpi-grid { grid-template-columns: 1fr; } }
            </style>

            <div class="page-header" style="margin-bottom: 24px;">
                <h1 style="font-size: 24px; font-weight: 700; color: #111827; margin: 0 0 6px 0;">Historical Alerts and Hazards</h1>
                <p style="font-size: 14px; color: #6B7280; margin: 0;">Offset well drilling incident warnings, gas kicks, and mud loss intelligence across active drilling fields</p>
            </div>

            <!-- Severity Metric Cards -->
            <div class="alerts-kpi-grid">
                <div class="alert-stat-card" onclick="window.NWIS_Pages.alerts.setFilter('critical')">
                    <span style="font-size: 12px; font-weight: 600; color: #6B7280; text-transform: uppercase;">Critical Hazards</span>
                    <div class="stat-num" style="color: #DC2626;">${counts.critical}</div>
                </div>
                <div class="alert-stat-card" onclick="window.NWIS_Pages.alerts.setFilter('high')">
                    <span style="font-size: 12px; font-weight: 600; color: #6B7280; text-transform: uppercase;">High Severity</span>
                    <div class="stat-num" style="color: #EA580C;">${counts.high}</div>
                </div>
                <div class="alert-stat-card" onclick="window.NWIS_Pages.alerts.setFilter('medium')">
                    <span style="font-size: 12px; font-weight: 600; color: #6B7280; text-transform: uppercase;">Medium Watch</span>
                    <div class="stat-num" style="color: #D97706;">${counts.medium}</div>
                </div>
                <div class="alert-stat-card" onclick="window.NWIS_Pages.alerts.setFilter('low')">
                    <span style="font-size: 12px; font-weight: 600; color: #6B7280; text-transform: uppercase;">Low / Routine</span>
                    <div class="stat-num" style="color: #2563EB;">${counts.low}</div>
                </div>
            </div>

            <!-- Filter Tabs & Real-Time Hazard Searchbar -->
            <div class="alerts-toolbar">
                <div class="filter-tabs">
                    <button class="tab-btn ${this.currentFilter === 'all' ? 'active' : ''}" onclick="window.NWIS_Pages.alerts.setFilter('all')">All Hazards (${alerts.length})</button>
                    <button class="tab-btn ${this.currentFilter === 'unack' ? 'active' : ''}" onclick="window.NWIS_Pages.alerts.setFilter('unack')">Unacknowledged (${counts.unack})</button>
                    <button class="tab-btn ${this.currentFilter === 'critical' ? 'active' : ''}" onclick="window.NWIS_Pages.alerts.setFilter('critical')">Critical (${counts.critical})</button>
                    <button class="tab-btn ${this.currentFilter === 'high' ? 'active' : ''}" onclick="window.NWIS_Pages.alerts.setFilter('high')">High (${counts.high})</button>
                    <button class="tab-btn ${this.currentFilter === 'medium' ? 'active' : ''}" onclick="window.NWIS_Pages.alerts.setFilter('medium')">Medium (${counts.medium})</button>
                    <button class="tab-btn ${this.currentFilter === 'low' ? 'active' : ''}" onclick="window.NWIS_Pages.alerts.setFilter('low')">Low (${counts.low})</button>
                </div>

                <!-- Live Searchbar -->
                <div class="alerts-search-wrap">
                    <i data-lucide="search" class="alerts-search-icon"></i>
                    <input type="text" id="alerts-search-input" class="alerts-search-input" placeholder="Search hazards by well, formation, type, keywords..." value="${this.searchQuery}">
                    ${this.searchQuery ? `<button class="alerts-search-clear" onclick="window.NWIS_Pages.alerts.clearSearch()" title="Clear search">×</button>` : ''}
                </div>
            </div>

            <!-- Matching Results Counter if Searching -->
            ${this.searchQuery ? `
                <div style="font-size: 13px; color: #4B5563; margin-bottom: 16px; display: flex; align-items: center; gap: 6px;">
                    <i data-lucide="filter" style="width: 14px; height: 14px; color: #2563EB;"></i>
                    <span>Found <strong>${activeList.length}</strong> hazards matching "<strong>${this.searchQuery}</strong>" in <strong>${this.currentFilter.toUpperCase()}</strong> filter.</span>
                </div>
            ` : ''}

            <!-- Alerts Stream (Clear Boxes) -->
            <div class="alerts-container">
                ${activeList.length === 0 ? `
                    <div style="background: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 14px; padding: 48px 24px; text-align: center; color: #6B7280; box-shadow: 0 1px 3px rgba(0,0,0,0.02);">
                        <i data-lucide="check-circle" style="width: 44px; height: 44px; color: #22C55E; margin-bottom: 12px;"></i>
                        <h3 style="font-size: 16px; font-weight: 700; color: #111827; margin: 0 0 6px 0;">No hazards match your current filter or search</h3>
                        <p style="font-size: 13px; margin: 0; color: #6B7280;">Try refining your search keyword or switching between severity tabs.</p>
                    </div>
                ` : activeList.map(a => {
                    const sev = a.severity || 'low';
                    const sevClass = sev === 'critical' ? 'critical' : (sev === 'high' ? 'high' : (sev === 'medium' ? 'medium' : 'low'));

                    return `
                        <div class="alert-card ${a.acknowledged ? 'acknowledged' : ''}">
                            <div class="alert-card-header">
                                <div style="display: flex; align-items: center; gap: 10px;">
                                    ${window.NWIS.utils.getSeverityBadge(sev)}
                                    <span class="alert-title">${a.title || a.name || (a.type ? a.type.replace(/_/g, ' ').toUpperCase() + ' Alert' : 'Drilling Incident Warning')}</span>
                                </div>
                                <span style="font-size: 12px; color: #64748B; font-weight: 500;">${a.timestamp || 'Recorded Incident'}</span>
                            </div>

                            <div class="alert-desc">${a.description || a.desc || 'Drilling incident logged in offset well records.'}</div>

                            <!-- Clear Parameters Meta Bar -->
                            <div class="alert-meta-bar">
                                <div class="alert-meta-chip">
                                    <i data-lucide="layers" style="width: 13px; height: 13px; color: #64748B;"></i>
                                    <span>Formation: <strong>${a.formation || 'Active Geological Horizon'}</strong></span>
                                </div>
                                <div class="alert-meta-chip">
                                    <i data-lucide="arrow-down-to-line" style="width: 13px; height: 13px; color: #64748B;"></i>
                                    <span>Depth: <strong>${a.depth || 0} m MD</strong></span>
                                </div>
                                <div class="alert-meta-chip">
                                    <i data-lucide="map-pin" style="width: 13px; height: 13px; color: #64748B;"></i>
                                    <span>Source Well: <strong>${a.wellName || a.wellId || 'Offset Rig'}</strong> (${a.field || 'Naharkatiya'})</span>
                                </div>
                                ${a.mudWeight ? `
                                    <div class="alert-meta-chip">
                                        <i data-lucide="beaker" style="width: 13px; height: 13px; color: #059669;"></i>
                                        <span>Mud Weight: <strong>${a.mudWeight} ppg</strong></span>
                                    </div>
                                ` : ''}
                                ${a.nptHours ? `
                                    <div class="alert-meta-chip">
                                        <i data-lucide="clock" style="width: 13px; height: 13px; color: #DC2626;"></i>
                                        <span>NPT Incurred: <strong>${a.nptHours} hrs</strong></span>
                                    </div>
                                ` : ''}
                            </div>

                            <!-- Clear Mitigation Box -->
                            ${a.mitigation ? `
                                <div class="hazard-clear-box mitigation-clear-box">
                                    <div class="hazard-clear-box-header">
                                        <i data-lucide="shield-alert" style="width: 14px; height: 14px; color: #2563EB;"></i>
                                        <span>Engineering Mitigation &amp; Operational Procedure:</span>
                                    </div>
                                    <div class="hazard-clear-box-body">${a.mitigation}</div>
                                </div>
                            ` : ''}

                            <!-- Clear Historical Lesson Learned Box -->
                            ${a.lesson ? `
                                <div class="hazard-clear-box lesson-clear-box">
                                    <div class="hazard-clear-box-header">
                                        <i data-lucide="book-open" style="width: 14px; height: 14px; color: #16A34A;"></i>
                                        <span>Historical Lesson Learned (Offset Precedent):</span>
                                    </div>
                                    <div class="hazard-clear-box-body">${a.lesson}</div>
                                </div>
                            ` : ''}

                            <!-- Acknowledge Footer Button -->
                            <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; padding-top: 14px; border-top: 1px solid #F1F5F9;">
                                ${!a.acknowledged ? `
                                    <button class="btn btn-primary btn-sm" style="width: auto; padding: 7px 20px; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 6px;" onclick="window.NWIS_Pages.alerts.acknowledge('${a.id}')">
                                        <i data-lucide="check" style="width: 15px; height: 15px;"></i> Acknowledge Hazard
                                    </button>
                                ` : `
                                    <span style="font-size: 12.5px; color: #15803D; background: #DCFCE7; font-weight: 600; padding: 5px 16px; border-radius: 999px; display: inline-flex; align-items: center; gap: 6px; border: 1px solid rgba(22, 163, 74, 0.2);">
                                        <i data-lucide="check-check" style="width: 15px; height: 15px;"></i> Acknowledged by Operator
                                    </span>
                                `}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;

        container.innerHTML = html;

        // Bind Live Search Input
        const searchInput = document.getElementById('alerts-search-input');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                this.searchQuery = e.target.value;
                this.render(container);
                // Keep input focused and cursor at the end
                const updatedInput = document.getElementById('alerts-search-input');
                if (updatedInput) {
                    updatedInput.focus();
                    const len = updatedInput.value.length;
                    updatedInput.setSelectionRange(len, len);
                }
            });
        }

        if (window.lucide) {
            try { lucide.createIcons(); } catch(e) {}
        }
    },

    setFilter: function(filter) {
        this.currentFilter = filter;
        const container = document.getElementById('page-content');
        if (container) this.render(container);
    },

    clearSearch: function() {
        this.searchQuery = '';
        const container = document.getElementById('page-content');
        if (container) this.render(container);
    },

    acknowledge: function(alertId) {
        const alerts = window.NWIS.alerts || [];
        const item = alerts.find(a => a.id === alertId);
        if (item) {
            item.acknowledged = true;
            if (window.NWIS_Firestore) {
                window.NWIS_Firestore.acknowledgeAlert(alertId, 'Acknowledged by Operator');
            }
            window.NWIS.utils.showToast(`Alert ${alertId} acknowledged`, 'success');
            if (window.App && typeof window.App.updateNotificationBadge === 'function') {
                window.App.updateNotificationBadge();
            }
            const container = document.getElementById('page-content');
            if (container) this.render(container);
        }
    }
};
