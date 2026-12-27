/**
 * NWIS V2.0 — Pre-Spud Well Planning & Anti-Collision Studio
 * Evaluates proposed well coordinates against all offset wells,
 * performs IDW stratigraphy interpolation, detects reservoir depletion sinks,
 * and generates AI casing programs with Cloud Firestore persistence.
 */
window.NWIS_Pages = window.NWIS_Pages || {};

window.NWIS_Pages.wellPlanning = {
    isFormOpen: false,
    currentAssessment: null,

    render: function(container) {
        let savedPlans = JSON.parse(localStorage.getItem('nwis_saved_plans') || '[]');
        if (!savedPlans || savedPlans.length === 0) {
            savedPlans = [
                { id: 'PLAN-01', wellName: 'NHK-125 Exploratory', plannedDepthM: 4200, targetFormation: 'Barail Group', riskScore: 7.2, riskRating: 'High', status: 'Draft' },
                { id: 'PLAN-02', wellName: 'MRN-45 Development', plannedDepthM: 3500, targetFormation: 'Tipam Sandstone', riskScore: 5.8, riskRating: 'Medium', status: 'Under Review' }
            ];
        }

        // Asynchronously sync from Firestore
        if (window.NWIS_Firestore) {
            window.NWIS_Firestore.getWellPlans().then(plans => {
                if (plans && plans.length > 0) {
                    const gridEl = document.getElementById('active-plans-grid');
                    if (gridEl) {
                        gridEl.innerHTML = this.renderPlanCards(plans);
                        if (window.lucide) try { lucide.createIcons(); } catch(e) {}
                    }
                }
            }).catch(() => {});
        }

        let html = `
            <style>
                .plan-card { background: #FFFFFF; border: 1px solid rgba(228, 224, 216, 0.95); border-radius: 16px; padding: 24px; box-shadow: 0 4px 16px -2px rgba(30, 25, 15, 0.04); margin-bottom: 24px; }
                .plan-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px; }
                .plan-item { background: #FFFFFF; border: 1px solid rgba(228, 224, 216, 0.9); border-radius: 14px; padding: 20px; transition: all 0.2s; box-shadow: 0 1px 3px rgba(0,0,0,0.02); }
                .plan-item:hover { border-color: #111827; box-shadow: 0 4px 14px rgba(0,0,0,0.06); }
                
                .form-group { margin-bottom: 14px; }
                .form-group label { display: block; font-size: 12px; font-weight: 600; color: #4B5563; margin-bottom: 4px; }
                .form-control { width: 100%; padding: 8px 12px; border: 1px solid rgba(220, 216, 208, 0.95); border-radius: 10px; font-size: 13px; color: #111827; outline: none; background: #FFF; box-sizing: border-box; }
                .form-control:focus { border-color: #111827; box-shadow: 0 0 0 3px rgba(17, 24, 39, 0.08); }
                
                .result-box { background: #FFFFFF; border: 1px solid rgba(228, 224, 216, 0.95); border-radius: 16px; padding: 24px; margin-top: 24px; box-shadow: 0 4px 16px -2px rgba(30, 25, 15, 0.04); }
                
                @media (max-width: 800px) { .plan-grid { grid-template-columns: 1fr; } }
            </style>

            <div class="page-header" style="margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;">
                <div>
                    <h1 style="font-size: 24px; font-weight: 700; color: #111827; margin: 0 0 6px 0;">Pre-Spud Well Planning</h1>
                    <p style="font-size: 14px; color: #6B7280; margin: 0;">Anti-collision scanning, reservoir depletion analysis, and AI drilling program synthesis</p>
                </div>
                <button class="btn btn-primary" style="width: auto; white-space: nowrap; flex-shrink: 0; padding: 10px 18px; display: inline-flex; align-items: center; gap: 6px;" onclick="window.NWIS_Pages.wellPlanning.toggleForm()">
                    <i data-lucide="plus" style="width: 16px; height: 16px;"></i> ${this.isFormOpen ? 'Close Form' : 'New Well Plan'}
                </button>
            </div>

            <!-- Existing Plans Section -->
            <div class="plan-card">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                    <h3 style="font-size: 15px; font-weight: 700; color: #111827; margin: 0;">Active Pre-Spud Projects</h3>
                </div>
                <div class="plan-grid" id="active-plans-grid">
                    ${this.renderPlanCards(savedPlans)}
                </div>
            </div>

            <!-- New Well Plan Assessment Form -->
            <div id="new-plan-form-card" class="plan-card" style="display: ${this.isFormOpen ? 'block' : 'none'};">
                <h3 style="font-size: 16px; font-weight: 700; color: #111827; margin: 0 0 18px 0;">Design New Well Proposal</h3>
                <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px;">
                    <div>
                        <div class="form-group">
                            <label>Well Proposal Identifier</label>
                            <input type="text" id="plan-well-name" class="form-control" value="NHK-126-STEP">
                        </div>
                        <div class="form-group">
                            <label>Surface Latitude (Decimal Degrees)</label>
                            <input type="number" id="plan-lat" class="form-control" step="0.0001" value="27.2600">
                        </div>
                        <div class="form-group">
                            <label>Surface Longitude (Decimal Degrees)</label>
                            <input type="number" id="plan-lng" class="form-control" step="0.0001" value="95.3400">
                        </div>
                        <div class="form-group">
                            <label>Hydrocarbon Basin / Field</label>
                            <select id="plan-basin" class="form-control">
                                <option value="Naharkatia" selected>Naharkatia Field</option>
                                <option value="Moran">Moran Field</option>
                                <option value="Hapjan">Hapjan Field</option>
                            </select>
                        </div>
                    </div>

                    <div>
                        <div class="form-group">
                            <label>Planned Total Depth (Measured Meters)</label>
                            <input type="number" id="plan-depth" class="form-control" value="3650">
                        </div>
                        <div class="form-group">
                            <label>Target Stratigraphic Horizon</label>
                            <select id="plan-target-fm" class="form-control">
                                <option value="Tipam Sandstone">Tipam Sandstone (Oil Reservoir)</option>
                                <option value="Barail Group" selected>Barail Group (Gas/Condensate)</option>
                                <option value="Kopili">Kopili Formation</option>
                                <option value="Sylhet Limestone">Sylhet Limestone</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label>Wellbore Profile</label>
                            <select id="plan-profile" class="form-control">
                                <option value="Directional (J-type)" selected>Directional (J-type)</option>
                                <option value="Vertical">Vertical</option>
                                <option value="S-type">S-type Profile</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label>Well Classification</label>
                            <select id="plan-type" class="form-control">
                                <option value="Development" selected>Development / Infill</option>
                                <option value="Exploratory">Exploratory / Wildcat</option>
                                <option value="Appraisal">Step-out Appraisal</option>
                            </select>
                        </div>
                    </div>
                </div>

                <div style="display: flex; justify-content: flex-end; gap: 12px; margin-top: 18px; padding-top: 14px; border-top: 1px solid #F3F4F6;">
                    <button class="btn btn-secondary btn-sm" style="width: auto;" onclick="window.NWIS_Pages.wellPlanning.toggleForm()">Cancel</button>
                    <button class="btn btn-primary btn-sm" style="width: auto;" onclick="window.NWIS_Pages.wellPlanning.runAssessment()">
                        <i data-lucide="cpu" style="width: 14px; height: 14px;"></i> Generate AI Risk Assessment
                    </button>
                </div>
            </div>

            <!-- AI Assessment Dossier Results Container -->
            <div id="assessment-results-container"></div>
        `;

        container.innerHTML = html;

        if (window.lucide) {
            try { lucide.createIcons(); } catch(e) {}
        }
    },

    toggleForm: function() {
        this.isFormOpen = !this.isFormOpen;
        const formCard = document.getElementById('new-plan-form-card');
        if (formCard) formCard.style.display = this.isFormOpen ? 'block' : 'none';
    },

    runAssessment: function() {
        const wellName = document.getElementById('plan-well-name').value;
        const lat = parseFloat(document.getElementById('plan-lat').value);
        const lng = parseFloat(document.getElementById('plan-lng').value);
        const plannedDepthM = parseFloat(document.getElementById('plan-depth').value);
        const targetFormation = document.getElementById('plan-target-fm').value;
        const wellType = document.getElementById('plan-type').value;

        const resultsContainer = document.getElementById('assessment-results-container');
        resultsContainer.innerHTML = '<div style="padding: 30px; text-align: center; color: #4F7DF3;"><div class="spinner"></div><p>Executing anti-collision scan &amp; IDW formation interpolation...</p></div>';

        setTimeout(() => {
            const assessment = window.NWIS_PlanningEngine.assessProject({
                wellName, lat, lng, targetFormation, plannedDepthM, wellType
            });
            this.currentAssessment = assessment;
            this.renderAssessmentResults(resultsContainer, assessment);
        }, 500);
    },

    quickLoad: function(name, depth, fm) {
        const resultsContainer = document.getElementById('assessment-results-container');
        const assessment = window.NWIS_PlanningEngine.assessProject({
            wellName: name,
            lat: 27.265,
            lng: 95.345,
            targetFormation: fm,
            plannedDepthM: depth,
            wellType: 'Development'
        });
        this.currentAssessment = assessment;
        this.renderAssessmentResults(resultsContainer, assessment);
        resultsContainer.scrollIntoView({ behavior: 'smooth' });
    },

    renderAssessmentResults: function(container, a) {
        container.innerHTML = `
            <div class="result-box">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; border-bottom: 1px solid #E5E7EB; padding-bottom: 16px;">
                    <div>
                        <div style="font-size: 11px; font-weight: 700; color: #4F7DF3; text-transform: uppercase;">AI Pre-Spud Risk Dossier</div>
                        <h2 style="font-size: 20px; font-weight: 700; color: #111827; margin: 4px 0;">${a.wellName} — Pre-Spud Assessment</h2>
                        <div style="font-size: 13px; color: #6B7280;">Surface Coord: [${a.lat.toFixed(4)}, ${a.lng.toFixed(4)}] | Target: ${a.targetFormation} (${a.plannedDepthM} m)</div>
                    </div>
                    <div style="text-align: right;">
                        <span style="font-size: 24px; font-weight: 800; color: ${a.riskScore > 7.0 ? '#DC2626' : '#D97706'};">${a.riskScore}/10</span>
                        <div style="font-size: 12px; font-weight: 600; color: ${a.riskScore > 7.0 ? '#DC2626' : '#D97706'};">${a.riskRating.toUpperCase()} RISK PROFILE</div>
                    </div>
                </div>

                <!-- Anti-Collision & Interference Warnings -->
                <div style="margin-bottom: 24px;">
                    <h4 style="font-size: 14px; font-weight: 700; color: #111827; margin: 0 0 10px 0;">Offset Well Interference &amp; Anti-Collision Scan</h4>
                    ${a.collisionWarnings.length > 0 ? a.collisionWarnings.map(cw => `
                        <div style="background: #FEE2E2; border: 1px solid #FCA5A5; padding: 12px 16px; border-radius: 8px; font-size: 13px; color: #991B1B; margin-bottom: 8px;">
                            <strong>${cw.risk}:</strong> ${cw.recommendation}
                        </div>
                    `).join('') : '<div style="background:#F0FDF4;border:1px solid #86EFAC;padding:10px 14px;border-radius:8px;font-size:13px;color:#166534;margin-bottom:8px;">Anti-collision scan verified: No offset wellbore within 500m radius.</div>'}

                    ${a.depletionWarnings.length > 0 ? a.depletionWarnings.map(dw => `
                        <div style="background: #FEF3C7; border: 1px solid #FCD34D; padding: 12px 16px; border-radius: 8px; font-size: 13px; color: #92400E; margin-bottom: 8px;">
                            <strong>${dw.risk}:</strong> ${dw.recommendation}
                        </div>
                    `).join('') : ''}
                </div>

                <!-- IDW Stratigraphic Prognosis Table -->
                <div style="margin-bottom: 24px;">
                    <h4 style="font-size: 14px; font-weight: 700; color: #111827; margin: 0 0 10px 0;">IDW Interpolated Stratigraphic Prognosis</h4>
                    <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
                        <thead>
                            <tr style="background: #F9FAFB; border-bottom: 1px solid #E5E7EB; text-align: left;">
                                <th style="padding: 8px 12px;">Formation</th>
                                <th style="padding: 8px 12px;">Top Depth (m)</th>
                                <th style="padding: 8px 12px;">Bottom Depth (m)</th>
                                <th style="padding: 8px 12px;">Thickness (m)</th>
                                <th style="padding: 8px 12px;">Confidence</th>
                                <th style="padding: 8px 12px;">Geological Hazard</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${a.stratigraphy.map(s => `
                                <tr style="border-bottom: 1px solid #F3F4F6;">
                                    <td style="padding: 8px 12px; font-weight: 600;"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${s.color};margin-right:6px;"></span>${s.name}</td>
                                    <td style="padding: 8px 12px;">${s.top} m</td>
                                    <td style="padding: 8px 12px;">${s.bottom} m</td>
                                    <td style="padding: 8px 12px;">${s.thickness} m</td>
                                    <td style="padding: 8px 12px; color: #22C55E; font-weight: 600;">${s.confidencePct}%</td>
                                    <td style="padding: 8px 12px; color: #B45309;">${s.knownRisk || 'Routine drilling'}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>

                <!-- AI Casing & Mud Schedules -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 24px;">
                    <div>
                        <h4 style="font-size: 14px; font-weight: 700; color: #111827; margin: 0 0 10px 0;">Recommended Casing Seats</h4>
                        <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
                            <tbody>
                                ${a.casingProgram.map(c => `
                                    <tr style="border-bottom: 1px solid #F3F4F6;">
                                        <td style="padding: 8px; font-weight: 600;">${c.type} (${c.size})</td>
                                        <td style="padding: 8px; color: #1D4ED8; font-weight: 600;">@ ${c.setDepth} m</td>
                                        <td style="padding: 8px; color: #6B7280; font-size: 11px;">${c.reason}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>

                    <div>
                        <h4 style="font-size: 14px; font-weight: 700; color: #111827; margin: 0 0 10px 0;">Recommended Mud Program</h4>
                        <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
                            <tbody>
                                ${a.mudProgram.map(m => `
                                    <tr style="border-bottom: 1px solid #F3F4F6;">
                                        <td style="padding: 8px; font-weight: 600;">${m.section}</td>
                                        <td style="padding: 8px; color: #166534; font-weight: 600;">${m.mw}</td>
                                        <td style="padding: 8px; color: #6B7280; font-size: 11px;">${m.remarks}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div style="display: flex; justify-content: flex-end; gap: 10px; border-top: 1px solid #E5E7EB; padding-top: 16px;">
                    <button class="btn btn-secondary btn-sm" style="width: auto;" onclick="window.print()">
                        <i data-lucide="printer" style="width: 14px; height: 14px;"></i> Export PDF Dossier
                    </button>
                    <button class="btn btn-primary btn-sm" style="width: auto;" onclick="window.NWIS_Pages.wellPlanning.savePlan()">
                        <i data-lucide="bookmark-check" style="width: 14px; height: 14px;"></i> Save Assessment Plan
                    </button>
                </div>
            </div>
        `;

        if (window.lucide) {
            try { lucide.createIcons(); } catch(e) {}
        }
    },

    renderPlanCards: function(plans) {
        if (!plans || plans.length === 0) {
            return '<div style="grid-column: 1 / -1; padding: 24px; text-align: center; color: #6B7280; font-size: 13px;">No pre-spud project dossiers saved yet. Click "New Well Plan" above to assess one.</div>';
        }

        return plans.map(p => `
            <div class="plan-item" id="plan-card-${p.id}">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
                    <div>
                        <div style="font-weight: 700; font-size: 15px; color: #111827;">${p.wellName}</div>
                        <span style="font-size: 11px; color: #6B7280;">Target: ${p.targetFormation} (${p.plannedDepthM} m TD)</span>
                    </div>
                    <span style="font-size: 12px; font-weight: 700; color: ${p.riskScore > 7.0 ? '#DC2626' : '#D97706'};">
                        Risk ${p.riskScore}/10
                    </span>
                </div>
                <div style="display: flex; justify-content: space-between; font-size: 12px; color: #4B5563; margin-bottom: 12px;">
                    <span>Status: <strong>${p.status || 'Draft'}</strong></span>
                    <span style="color: #9CA3AF; font-size: 11px;">${p.createdAt ? new Date(p.createdAt).toLocaleDateString() : 'Recent'}</span>
                </div>
                <div style="display: flex; gap: 8px;">
                    <button class="btn btn-secondary btn-sm" style="flex: 1;" onclick="window.NWIS_Pages.wellPlanning.quickLoad('${p.wellName}', ${p.plannedDepthM}, '${p.targetFormation}')">
                        Review AI Dossier
                    </button>
                    <button class="btn btn-secondary btn-sm" style="width: auto; padding: 6px 10px; color: #DC2626;" title="Delete Project" onclick="window.NWIS_Pages.wellPlanning.deletePlan('${p.id}')">
                        <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                    </button>
                </div>
            </div>
        `).join('');
    },

    savePlan: async function() {
        if (!this.currentAssessment) return;
        if (window.NWIS_Firestore) {
            await window.NWIS_Firestore.saveWellPlan(this.currentAssessment);
            window.NWIS.utils.showToast(`Pre-spud plan '${this.currentAssessment.wellName}' saved successfully`, 'success');
            const container = document.getElementById('page-content');
            if (container) this.render(container);
        }
    },

    deletePlan: async function(planId) {
        if (!confirm('Are you sure you want to delete this well plan?')) return;
        if (window.NWIS_Firestore) {
            await window.NWIS_Firestore.deleteWellPlan(planId);
            window.NWIS.utils.showToast(`Well plan ${planId} deleted successfully`, 'info');
            const cardEl = document.getElementById(`plan-card-${planId}`);
            if (cardEl) cardEl.remove();
        }
    }
};
