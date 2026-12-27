/**
 * NWIS V2.0 — AI Ask & Search Engine (RAG Intelligence)
 * Semantic search and keyword matching across Oil India WCR completion reports,
 * DDR daily telemetry narratives, and institutional lessons learned.
 */
window.NWIS_Pages = window.NWIS_Pages || {};

window.NWIS_Pages.askSearch = {
    lastQuery: '',

    render: function(container) {
        let html = `
            <style>
                .search-hero { background: #FFFFFF; border: 1px solid rgba(228, 224, 216, 0.95); border-radius: 16px; padding: 22px 24px; box-shadow: 0 4px 16px -2px rgba(30, 25, 15, 0.04); margin-bottom: 24px; }
                .search-input-box { display: flex; gap: 10px; align-items: center; background: #FFFFFF; border: 1px solid rgba(220, 216, 208, 0.95); border-radius: 999px; padding: 6px 8px 6px 16px; transition: all 0.2s; }
                .search-input-box:focus-within { border-color: #111827; box-shadow: 0 4px 16px -2px rgba(0, 0, 0, 0.1); }
                .search-input-box input { border: none; outline: none; background: transparent; width: 100%; font-size: 13.5px; color: #111827; }
                
                .result-card { background: #FFFFFF; border: 1px solid rgba(228, 224, 216, 0.95); border-radius: 16px; padding: 20px 22px; margin-bottom: 14px; box-shadow: 0 2px 8px -2px rgba(0,0,0,0.03); transition: all 0.2s; }
                .result-card:hover { border-color: #111827; box-shadow: 0 6px 18px rgba(0,0,0,0.07); }
                
                .badge-src { font-size: 11px; font-weight: 600; text-transform: uppercase; padding: 2px 8px; border-radius: 4px; }
                
                .search-layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 24px; align-items: start; }
                @media (max-width: 1080px) { .search-layout { grid-template-columns: 1fr; } }
            </style>

            <div class="page-header" style="margin-bottom: 20px;">
                <h1 style="font-size: 24px; font-weight: 700; color: #111827; margin: 0 0 6px 0;">Drilling Intelligence &amp; Search</h1>
                <p style="font-size: 14px; color: #6B7280; margin: 0;">Query historical completion reports, daily drilling logs, and proven hazard mitigations</p>
            </div>

            <!-- Search Hero Card -->
            <div class="search-hero">
                <div class="search-input-box">
                    <i data-lucide="search" style="color: #6B7280; width: 18px; height: 18px; flex-shrink: 0;"></i>
                    <input type="text" id="search-input" placeholder="Search drilling intelligence, formations, or incidents..." value="${this.lastQuery || ''}" onkeydown="if(event.key==='Enter') window.NWIS_Pages.askSearch.executeSearch()">
                    <button class="btn btn-primary btn-sm" id="search-btn" style="width: auto; margin: 0; padding: 8px 18px;" onclick="window.NWIS_Pages.askSearch.executeSearch()">Search</button>
                </div>
            </div>

            <!-- Main Results Layout -->
            <div class="search-layout">
                <!-- Left: Results Stream -->
                <div id="search-results-stream">
                    <!-- Populated dynamically -->
                </div>

                <!-- Right: Trending Topics & Knowledge Categories -->
                <div>
                    <div style="background: #FFF; border: 1px solid #E5E7EB; border-radius: 12px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); margin-bottom: 20px;">
                        <h3 style="font-size: 14px; font-weight: 700; color: #111827; margin: 0 0 12px 0;">Trending Topics This Week</h3>
                        <div style="display: flex; flex-direction: column; gap: 8px; font-size: 13px;">
                            <a href="#" onclick="window.NWIS_Pages.askSearch.runPreset('Tipam Sandstone LCM'); return false;" style="color: #4F7DF3; text-decoration: none;">Tipam Sandstone LCM Treatment (28 queries)</a>
                            <a href="#" onclick="window.NWIS_Pages.askSearch.runPreset('Girujan Clay swelling'); return false;" style="color: #4F7DF3; text-decoration: none;">KCl-Polymer for Girujan Clay (22 queries)</a>
                            <a href="#" onclick="window.NWIS_Pages.askSearch.runPreset('Barail gas kick'); return false;" style="color: #4F7DF3; text-decoration: none;">Barail Coalbed Gas Control (19 queries)</a>
                            <a href="#" onclick="window.NWIS_Pages.askSearch.runPreset('Torque stick slip'); return false;" style="color: #4F7DF3; text-decoration: none;">Stick-slip Mitigation at 3,000m (14 queries)</a>
                        </div>
                    </div>

                    <div style="background: #FFF; border: 1px solid #E5E7EB; border-radius: 12px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.03);">
                        <h3 style="font-size: 14px; font-weight: 700; color: #111827; margin: 0 0 12px 0;">Knowledge Repositories</h3>
                        <div style="font-size: 12px; color: #6B7280; display: flex; flex-direction: column; gap: 8px;">
                            <div style="display: flex; justify-content: space-between;"><span>Well Completion Reports (WCR)</span><span style="font-weight: 600; color: #111827;">20 Reports</span></div>
                            <div style="display: flex; justify-content: space-between;"><span>Daily Drilling Reports (DDR)</span><span style="font-weight: 600; color: #111827;">1,343 Logs</span></div>
                            <div style="display: flex; justify-content: space-between;"><span>Historical Incident Memory</span><span style="font-weight: 600; color: #111827;">84 Events</span></div>
                            <div style="display: flex; justify-content: space-between;"><span>Mud Programs &amp; Casing Tallies</span><span style="font-weight: 600; color: #111827;">160 Programs</span></div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        container.innerHTML = html;

        if (window.lucide) {
            try { lucide.createIcons(); } catch(e) {}
        }

        // Initialize results or show clean initial prompt
        setTimeout(() => {
            this.executeSearch();
        }, 50);
    },

    runPreset: function(query) {
        const input = document.getElementById('search-input');
        if (input) {
            input.value = query;
            this.executeSearch();
        }
    },

    executeSearch: function() {
        const input = document.getElementById('search-input');
        const q = input ? input.value.trim() : (this.lastQuery || '');
        this.lastQuery = q;

        const resultsContainer = document.getElementById('search-results-stream');
        if (!resultsContainer) return;

        if (!q) {
            resultsContainer.innerHTML = `
                <div style="background: #FFF; border: 1px solid #E5E7EB; border-radius: 12px; padding: 40px 24px; text-align: center; color: #6B7280;">
                    <i data-lucide="search" style="width: 36px; height: 36px; color: #9CA3AF; margin-bottom: 12px;"></i>
                    <h3 style="font-size: 16px; font-weight: 600; color: #111827; margin: 0 0 6px 0;">Search Drilling Knowledge Base</h3>
                    <p style="font-size: 13px; color: #6B7280; max-width: 480px; margin: 0 auto 16px auto; line-height: 1.5;">Type keywords or operational questions above to query offset completion reports, telemetry narratives, and mitigations.</p>
                    <div style="display: flex; gap: 8px; justify-content: center; flex-wrap: wrap;">
                        <button class="pill-toggle" onclick="window.NWIS_Pages.askSearch.runPreset('mud loss')">Mud Loss</button>
                        <button class="pill-toggle" onclick="window.NWIS_Pages.askSearch.runPreset('stuck pipe')">Stuck Pipe</button>
                        <button class="pill-toggle" onclick="window.NWIS_Pages.askSearch.runPreset('gas kick')">Gas Kick</button>
                        <button class="pill-toggle" onclick="window.NWIS_Pages.askSearch.runPreset('Tipam Sandstone')">Tipam Sandstone</button>
                    </div>
                </div>
            `;
            if (window.lucide) {
                try { lucide.createIcons(); } catch(e) {}
            }
            return;
        }

        const results = window.NWIS_SearchEngine.query(q);

        if (results.length === 0) {
            resultsContainer.innerHTML = `
                <div style="background: #FFF; border: 1px solid #E5E7EB; border-radius: 12px; padding: 40px; text-align: center; color: #6B7280;">
                    <i data-lucide="search-x" style="width: 40px; height: 40px; color: #9CA3AF; margin-bottom: 12px;"></i>
                    <h3 style="font-size: 16px; font-weight: 600; color: #111827; margin: 0 0 6px 0;">No matching records found</h3>
                    <p style="font-size: 13px; margin: 0;">Try searching for generic terms like "mud loss", "stuck pipe", "Tipam", or "casing".</p>
                </div>
            `;
            if (window.lucide) {
                try { lucide.createIcons(); } catch(e) {}
            }
            return;
        }

        resultsContainer.innerHTML = `
            <div style="font-size: 13px; color: #6B7280; margin-bottom: 14px;">
                Found <strong>${results.length}</strong> matching intelligence records for "${q}"
            </div>
            ${results.slice(0, 10).map(r => {
                const isLesson = r.source === 'Lessons Learned';
                return `
                    <div class="result-card">
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
                            <span class="badge-src" style="${isLesson ? 'background:#DCFCE7;color:#166534;' : 'background:#EFF6FF;color:#1D4ED8;'}">
                                ${r.source}
                            </span>
                            <div style="display: flex; align-items: center; gap: 6px;">
                                <div style="width: 60px; height: 6px; background: #E5E7EB; border-radius: 3px; overflow: hidden;">
                                    <div style="width: ${r.score}%; height: 100%; background: #4F7DF3;"></div>
                                </div>
                                <span style="font-size: 11px; font-weight: 600; color: #4F7DF3;">${r.score}% Match</span>
                            </div>
                        </div>

                        <h3 style="font-size: 15px; font-weight: 700; color: #111827; margin: 0 0 6px 0;">${r.title}</h3>
                        <p style="font-size: 13px; color: #4B5563; line-height: 1.5; margin: 0 0 10px 0;">${r.excerpt}</p>

                        <div style="display: flex; gap: 14px; font-size: 12px; color: #6B7280; margin-bottom: 8px; flex-wrap: wrap;">
                            <span><strong>Well:</strong> ${r.sourceWell}</span>
                            <span><strong>Field:</strong> ${r.field}</span>
                            ${r.depth_m ? `<span><strong>Depth:</strong> ${r.depth_m} m</span>` : ''}
                            ${r.formation ? `<span><strong>Formation:</strong> ${r.formation}</span>` : ''}
                        </div>

                        ${r.mitigation ? `
                            <div style="background: #F8FAFC; border: 1px solid #DBEAFE; padding: 8px 12px; border-radius: 6px; font-size: 12px; color: #1E3A8A; margin-top: 6px;">
                                <strong>Engineering Action:</strong> ${r.mitigation}
                            </div>
                        ` : ''}
                    </div>
                `;
            }).join('')}
        `;

        if (window.lucide) {
            try { lucide.createIcons(); } catch(e) {}
        }
    }
};
