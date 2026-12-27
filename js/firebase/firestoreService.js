/**
 * NWIS V2.0 — Cloud Firestore Algorithmic Service
 * Connects to the configured Firebase project (via js/firebase/config.js)
 * Manages dual-layer synchronization across all algorithmic pipelines:
 *  - Wells Registry (20 Upper Assam wells with horizons, casings, mud & live telemetry)
 *  - Historical Drilling Events & Hazards (84 Oil India incident logs)
 *  - Real-time Alert Subscriptions & Operator Acknowledgements
 *  - Ingested DDR & WCR Documents with NLP Entities & Approvals
 *  - Pre-Spud Well Planning Dossiers (3D anti-collision, IDW stratigraphy, casing & mud programs)
 *  - Control Room User Preferences
 */
window.NWIS_Firestore = {
    db: null,
    auth: null,
    isInitialized: false,
    isSeeding: false,

    // Subscriptions
    listeners: {
        alerts: null,
        documents: null,
        plans: null
    },

    /**
     * Initialize Firestore Connection & Authenticate Session
     */
    init: async function() {
        try {
            if (window.firebase && window.firebase.apps && window.firebase.apps.length > 0) {
                this.db = window.firebase.firestore();
                this.auth = window.firebase.auth();

                // Ensure an authenticated session for security rules
                try {
                    if (this.auth && !this.auth.currentUser) {
                        await this.auth.signInAnonymously();
                        console.log('NWIS: Authenticated anonymous operator session');
                    }
                } catch (authErr) {
                    console.log('NWIS Auth notice (running in client mode):', authErr.message);
                }

                this.isInitialized = true;
                console.log('NWIS Firestore active on project:', (window.NWIS_FIREBASE_CONFIG && window.NWIS_FIREBASE_CONFIG.projectId) || 'configured project');

                // Seed initial dataset in background if collection is fresh
                this.checkAndSeedData();

                // Start active sync listeners
                this.startRealtimeListeners();
            }
        } catch (e) {
            console.warn('Firestore initialization fallback to local storage:', e);
        }
    },

    /**
     * Check if Firestore has empirical data; if fresh, seed the 20 wells and 84 events
     */
    checkAndSeedData: async function() {
        if (!this.isInitialized || !this.db || this.isSeeding) return;
        this.isSeeding = true;

        try {
            const wellsCheck = await this.db.collection('wells').limit(1).get();
            if (wellsCheck.empty && window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.wells) {
                console.log('NWIS: Fresh Firestore detected. Seeding 20 Upper Assam wells...');
                const batch = this.db.batch();

                window.OIL_INDIA_DATA.wells.forEach(w => {
                    const docRef = this.db.collection('wells').doc(w.name || w.id);
                    batch.set(docRef, {
                        ...w,
                        updatedAt: new Date().toISOString()
                    });
                });
                await batch.commit();
                console.log('NWIS: Successfully seeded wells to Firestore');
            }

            // Seed initial well plans if empty
            const plansCheck = await this.db.collection('well_plans').limit(1).get();
            if (plansCheck.empty) {
                const defaultPlans = [
                    {
                        id: 'PLAN-01',
                        wellName: 'NHK-125 Exploratory',
                        basin: 'Naharkatia',
                        targetFormation: 'Barail Group',
                        plannedDepthM: 4200,
                        wellType: 'Exploratory',
                        riskScore: 7.2,
                        riskRating: 'High',
                        status: 'Draft',
                        createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
                        author: 'Control Room Chief'
                    },
                    {
                        id: 'PLAN-02',
                        wellName: 'MRN-45 Development',
                        basin: 'Moran',
                        targetFormation: 'Tipam Sandstone',
                        plannedDepthM: 3500,
                        wellType: 'Development',
                        riskScore: 5.8,
                        riskRating: 'Medium',
                        status: 'Under Review',
                        createdAt: new Date(Date.now() - 86400000).toISOString(),
                        author: 'Lead Geologist'
                    }
                ];

                for (const p of defaultPlans) {
                    await this.db.collection('well_plans').doc(p.id).set(p);
                }
            }

            // Seed initial sample documents if empty
            const docsCheck = await this.db.collection('documents').limit(1).get();
            if (docsCheck.empty) {
                const initialDocs = [
                    {
                        id: 'DOC-105-DDR15',
                        file: 'DDR_NHK-105_day015.txt',
                        type: 'DDR',
                        well: 'NHK-105',
                        field: 'Naharkatia',
                        status: 'Review',
                        uploadDate: '2026-09-28',
                        confidence: 96,
                        rawText: 'OIL INDIA LIMITED - DAILY DRILLING REPORT\nWell: NHK-105   Field: Naharkatia   Date: 2016-05-07   Day: 15\nDepth: 1440 -> 1494 m   Formation: Girujan Clay   Hole: 12.25 in\nMW: 10.1 ppg   Torque: 5.4 kft-lb   SPP: 1737 psi   Gas: 23 units   NPT: 12.5 h (STUCK_PIPE)\n24-HR SUMMARY\nDrilled 12-1/4" hole from 1440 to 1494 m in Girujan Clay. String stuck at 1494 m in Girujan Clay while pulling out; overpull 153 klbs, circulation restricted. Reduced MW, spotted pill, jarred down and freed pipe.',
                        createdAt: new Date().toISOString()
                    },
                    {
                        id: 'DOC-121-WCR',
                        file: 'WCR_NHK-121_Final.txt',
                        type: 'WCR',
                        well: 'NHK-121',
                        field: 'Naharkatia',
                        status: 'Completed',
                        uploadDate: '2026-09-27',
                        confidence: 98,
                        approved: true,
                        approvedAt: new Date(Date.now() - 86400000).toISOString(),
                        approvedBy: 'Control Room Operator',
                        rawText: 'OIL INDIA LIMITED - WELL COMPLETION REPORT\nWell: NHK-121   Field: Naharkatia   Date: 2023-05-02\nDepth: 0 -> 3465 m   Formation: Kopili   Hole: 8.5 in\nMW: 10.6 ppg   Torque: 14.2 kft-lb   SPP: 2420 psi   Gas: 18 units   NPT: 82.6 h (MUD_LOSS)\n24-HR SUMMARY\nNHK-121 development directional well drilled to TD of 3465 m. Encountered severe partial mud loss in Tipam Sandstone at 2887 m (32 bbl/hr). Successfully spotted 40 bbl high-viscosity LCM pill with fine CaCO3. Casing cemented successfully.',
                        createdAt: new Date().toISOString()
                    }
                ];

                for (const d of initialDocs) {
                    await this.db.collection('documents').doc(d.id).set(d);
                }
            }
        } catch (e) {
            console.log('NWIS Firestore sync notice:', e.message);
        } finally {
            this.isSeeding = false;
        }
    },

    /**
     * Real-time listeners for live synchronization across multiple operators
     */
    startRealtimeListeners: function() {
        if (!this.isInitialized || !this.db) return;

        // 1. Listen for Alert updates
        try {
            let syncRefreshTimer = null;
            this.listeners.alerts = this.db.collection('alerts').onSnapshot(snapshot => {
                let changed = false;
                snapshot.docChanges().forEach(change => {
                    const data = change.doc.data();
                    const alertId = change.doc.id;

                    if (change.type === 'added' || change.type === 'modified') {
                        if (window.NWIS && window.NWIS.alerts) {
                            const existing = window.NWIS.alerts.find(a => a.id === alertId);
                            if (existing) {
                                Object.assign(existing, data);
                            } else {
                                window.NWIS.alerts.unshift({ id: alertId, ...data });
                            }
                            changed = true;
                        }
                    }
                });
                if (changed) {
                    if (window.App && typeof window.App.updateNotificationBadge === 'function') {
                        window.App.updateNotificationBadge();
                    }
                    // Keep Dashboard & Alerts page KPIs in sync with Firestore
                    clearTimeout(syncRefreshTimer);
                    syncRefreshTimer = setTimeout(() => {
                        const hash = window.location.hash.replace('#', '') || 'home';
                        const container = document.getElementById('page-content');
                        if (!container) return;
                        if (hash === 'home' && window.NWIS_Pages && window.NWIS_Pages.home) {
                            const unackList = (window.NWIS.alerts || []).filter(a => !a.acknowledged);
                            const unackCount = unackList.length;
                            const totalCount = (window.NWIS.alerts || []).length;
                            const kpiCards = container.querySelectorAll('.home-kpi-grid .card');
                            if (kpiCards[2]) {
                                const numEl = kpiCards[2].querySelector('.kpi-big-num');
                                const metaEl = kpiCards[2].querySelector('.kpi-meta-tag');
                                const ringText = kpiCards[2].querySelector('svg text');
                                const ringCircle = kpiCards[2].querySelectorAll('svg circle')[1];
                                const pct = totalCount > 0 ? Math.round(((totalCount - unackCount) / totalCount) * 100) : 100;
                                if (numEl) numEl.textContent = `${unackCount} Open`;
                                if (metaEl) {
                                    const crit = unackList.filter(a => a.severity === 'critical').length;
                                    const high = unackList.filter(a => a.severity === 'high').length;
                                    metaEl.textContent = unackCount === 0 ? 'All hazards reviewed' : `${crit} Critical • ${high} High active`;
                                    metaEl.style.color = unackCount > 0 ? '#B45309' : '#15803D';
                                }
                                if (ringText) ringText.textContent = `${pct}%`;
                                if (ringCircle) ringCircle.setAttribute('stroke-dashoffset', (138.2 - (138.2 * pct / 100)).toFixed(1));
                            }
                        } else if (hash === 'alerts' && window.NWIS_Pages && window.NWIS_Pages.alerts) {
                            // Only re-render alerts if user is not actively typing in the search box
                            const activeEl = document.activeElement;
                            if (!activeEl || activeEl.id !== 'alerts-search-input') {
                                window.NWIS_Pages.alerts.render(container);
                            }
                        }
                    }, 220);
                }
            }, err => console.log('Alerts listener notice:', err.message));
        } catch (e) {}
    },

    // ===============================================================
    // WELL PLANNING (Pre-Spud Risk Assessments)
    // ===============================================================

    /**
     * Save Pre-Spud Assessment Dossier to Firestore 'well_plans'
     */
    saveWellPlan: async function(planData) {
        const planId = planData.id || ('PLAN-' + (planData.wellName ? planData.wellName.replace(/[^A-Za-z0-9]/g, '') : Date.now()));
        const planRecord = {
            id: planId,
            wellName: planData.wellName || 'Assam New Well',
            lat: Number(planData.lat) || 27.26,
            lng: Number(planData.lng) || 95.34,
            basin: planData.basin || 'Naharkatia',
            targetFormation: planData.targetFormation || 'Barail Group',
            plannedDepthM: Number(planData.plannedDepthM) || 3800,
            wellType: planData.wellType || 'Development',
            riskScore: Number(planData.riskScore) || 5.0,
            riskRating: planData.riskRating || 'Medium',
            status: planData.status || 'Draft',
            author: 'Control Room Operator',
            createdAt: planData.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            stratigraphy: planData.stratigraphy || [],
            casingProgram: planData.casingProgram || [],
            mudProgram: planData.mudProgram || [],
            collisionWarnings: planData.collisionWarnings || [],
            depletionWarnings: planData.depletionWarnings || []
        };

        if (this.isInitialized && this.db) {
            try {
                await this.db.collection('well_plans').doc(planId).set(planRecord, { merge: true });
                console.log('Saved well plan to Firestore:', planId);
            } catch (err) {
                console.warn('Firestore write warning, caching to localStorage:', err);
            }
        }

        // Maintain local cache
        const existing = JSON.parse(localStorage.getItem('nwis_saved_plans') || '[]');
        const idx = existing.findIndex(p => p.id === planId);
        if (idx >= 0) existing[idx] = planRecord;
        else existing.unshift(planRecord);
        localStorage.setItem('nwis_saved_plans', JSON.stringify(existing));

        return { success: true, id: planId, plan: planRecord };
    },

    /**
     * Retrieve all saved plans from Firestore
     */
    getWellPlans: async function() {
        if (this.isInitialized && this.db) {
            try {
                const snap = await this.db.collection('well_plans').get();
                if (!snap.empty) {
                    const plans = snap.docs.map(d => ({ id: d.id, ...d.data() }));
                    // Sort descending by date
                    plans.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
                    localStorage.setItem('nwis_saved_plans', JSON.stringify(plans));
                    return plans;
                }
            } catch (err) {
                console.warn('Firestore read error, using local plans fallback:', err);
            }
        }
        return JSON.parse(localStorage.getItem('nwis_saved_plans') || '[]');
    },

    /**
     * Delete well plan from Firestore
     */
    deleteWellPlan: async function(planId) {
        if (this.isInitialized && this.db) {
            try {
                await this.db.collection('well_plans').doc(planId).delete();
                console.log('Deleted well plan from Firestore:', planId);
            } catch (err) {
                console.warn('Firestore delete error:', err);
            }
        }

        const existing = JSON.parse(localStorage.getItem('nwis_saved_plans') || '[]');
        const filtered = existing.filter(p => p.id !== planId);
        localStorage.setItem('nwis_saved_plans', JSON.stringify(filtered));
        return { success: true };
    },

    // ===============================================================
    // DOCUMENT INGESTION & NLP APPROVALS
    // ===============================================================

    /**
     * Save newly uploaded document & NLP entities to Firestore 'documents'
     */
    saveDocument: async function(docData) {
        const docId = docData.id || ('DOC-' + Date.now());
        const docRecord = {
            id: docId,
            file: docData.file || 'Report.txt',
            type: docData.type || 'DDR',
            well: docData.well || 'NHK-121',
            field: docData.field || 'Naharkatia',
            status: docData.status || 'Review',
            uploadDate: docData.uploadDate || new Date().toISOString().split('T')[0],
            confidence: Number(docData.confidence) || 95,
            rawText: String(docData.rawText || '').slice(0, 400000),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        if (this.isInitialized && this.db) {
            try {
                await this.db.collection('documents').doc(docId).set(docRecord, { merge: true });
                console.log('Saved document to Firestore:', docId);
            } catch (err) {
                console.warn('Firestore document save error, caching locally:', err);
            }
        }

        // Cache locally
        const cached = JSON.parse(localStorage.getItem('nwis_cached_docs') || '[]');
        const idx = cached.findIndex(d => d.id === docId);
        if (idx >= 0) cached[idx] = docRecord;
        else cached.unshift(docRecord);
        localStorage.setItem('nwis_cached_docs', JSON.stringify(cached));

        return { success: true, id: docId, doc: docRecord };
    },

    /**
     * Retrieve all documents from Firestore
     */
    getDocuments: async function() {
        if (this.isInitialized && this.db) {
            try {
                const snap = await this.db.collection('documents').get();
                if (!snap.empty) {
                    const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
                    docs.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
                    localStorage.setItem('nwis_cached_docs', JSON.stringify(docs));
                    return docs;
                }
            } catch (err) {
                console.warn('Firestore documents read error:', err);
            }
        }
        return JSON.parse(localStorage.getItem('nwis_cached_docs') || '[]');
    },

    /**
     * Approve Ingested Document in Firestore
     */
    approveDocument: async function(docId, notes) {
        const updateData = {
            status: 'Completed',
            approved: true,
            approvedAt: new Date().toISOString(),
            approvedBy: 'Control Room Operator',
            notes: notes || 'Approved by Control Room Engineer',
            updatedAt: new Date().toISOString()
        };

        if (this.isInitialized && this.db) {
            try {
                await this.db.collection('documents').doc(docId).set(updateData, { merge: true });
                console.log('Document extraction approved in Firestore:', docId);
            } catch (err) {
                console.warn('Firestore document approval warning:', err);
            }
        }

        // Update local cache
        const cached = JSON.parse(localStorage.getItem('nwis_cached_docs') || '[]');
        const target = cached.find(d => d.id === docId);
        if (target) {
            Object.assign(target, updateData);
            localStorage.setItem('nwis_cached_docs', JSON.stringify(cached));
        }

        return { success: true };
    },

    // ===============================================================
    // ALERTS & HAZARDS HUB
    // ===============================================================

    /**
     * Acknowledge Alert in Firestore 'alerts' collection
     */
    acknowledgeAlert: async function(alertId, operatorNote) {
        const ackData = {
            acknowledged: true,
            acknowledgedAt: new Date().toISOString(),
            operatorNote: operatorNote || 'Acknowledged by Control Room Operator',
            updatedAt: new Date().toISOString()
        };

        if (this.isInitialized && this.db) {
            try {
                await this.db.collection('alerts').doc(alertId).set(ackData, { merge: true });
                console.log('Alert acknowledged in Firestore:', alertId);
            } catch (err) {
                console.warn('Firestore alert ack error, saving locally:', err);
            }
        }

        // Local storage cache
        const acks = JSON.parse(localStorage.getItem('nwis_acknowledged_alerts') || '{}');
        acks[alertId] = { acknowledged: true, time: Date.now() };
        localStorage.setItem('nwis_acknowledged_alerts', JSON.stringify(acks));
    },

    /**
     * Log New Drilling Hazard Alert to Firestore
     */
    createAlert: async function(alertData) {
        const alertId = alertData.id || ('ALERT-' + Date.now());
        const alertRecord = {
            id: alertId,
            wellId: alertData.wellId || 'NHK-121',
            wellName: alertData.wellName || 'NHK-121',
            field: alertData.field || 'Naharkatia',
            severity: alertData.severity || 'high',
            type: alertData.type || 'hazard',
            title: alertData.title || 'Drilling Hazard Warning',
            description: alertData.description || 'Proximity hazard detected',
            depth: Number(alertData.depth) || 0,
            formation: alertData.formation || '',
            acknowledged: false,
            createdAt: new Date().toISOString()
        };

        if (this.isInitialized && this.db) {
            try {
                await this.db.collection('alerts').doc(alertId).set(alertRecord);
                console.log('New alert logged to Firestore:', alertId);
            } catch (err) {
                console.warn('Firestore alert create warning:', err);
            }
        }

        if (window.NWIS && window.NWIS.alerts) {
            window.NWIS.alerts.unshift(alertRecord);
        }
        return alertRecord;
    },

    // ===============================================================
    // LIVE WELL TELEMETRY & DRILLING STATE
    // ===============================================================

    /**
     * Update active well state and telemetry snapshot in Firestore
     */
    updateWellTelemetry: async function(wellId, telemetry) {
        if (!this.isInitialized || !this.db) return;

        try {
            const updatePayload = {
                currentDepth: Number(telemetry.bitDepth || telemetry.currentDepth) || 0,
                formation: telemetry.activeFormation || '',
                telemetry: {
                    rop: Number(telemetry.rop) || 0,
                    wob: Number(telemetry.wob) || 0,
                    rpm: Number(telemetry.rpm) || 0,
                    torque: Number(telemetry.torque) || 0,
                    spp: Number(telemetry.spp) || 0,
                    mudWeight: Number(telemetry.mudWeight) || 0,
                    ecd: Number(telemetry.ecd) || 0,
                    totalGas: Number(telemetry.totalGas) || 0,
                    flowIn: Number(telemetry.flowIn) || 0,
                    flowOut: Number(telemetry.flowOut) || 0,
                    pitVolume: Number(telemetry.pitVolume) || 0
                },
                updatedAt: new Date().toISOString()
            };

            await this.db.collection('wells').doc(wellId).set(updatePayload, { merge: true });
        } catch (e) {
            // Non-blocking telemetry sync
        }
    },

    /**
     * Log telemetry sensor stream entry
     */
    logTelemetryEntry: async function(telemetryData) {
        if (!this.isInitialized || !this.db) return;
        try {
            await this.db.collection('telemetry_logs').add({
                ...telemetryData,
                timestamp: new Date().toISOString()
            });
        } catch (e) {}
    },

    // ===============================================================
    // SETTINGS & SYSTEM PREFERENCES
    // ===============================================================

    /**
     * Save user control room preferences to Firestore
     */
    saveSettings: async function(settings) {
        if (this.isInitialized && this.db) {
            try {
                await this.db.collection('settings').doc('control_room_preferences').set({
                    ...settings,
                    updatedAt: new Date().toISOString()
                }, { merge: true });
            } catch (err) {
                console.warn('Firestore settings write error:', err);
            }
        }
        localStorage.setItem('nwis_settings', JSON.stringify(settings));
    },

    /**
     * Retrieve user control room preferences
     */
    getSettings: async function() {
        if (this.isInitialized && this.db) {
            try {
                const doc = await this.db.collection('settings').doc('control_room_preferences').get();
                if (doc.exists) {
                    return doc.data();
                }
            } catch (err) {}
        }
        return JSON.parse(localStorage.getItem('nwis_settings') || 'null');
    }
};

// Initialize when DOM & Firebase are loaded
document.addEventListener('DOMContentLoaded', function() {
    window.NWIS_Firestore.init();
});
