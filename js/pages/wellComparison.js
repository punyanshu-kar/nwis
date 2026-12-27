/**
 * NWIS V2.0 — Stratigraphic Well Comparison Studio
 * Visualizes cross-well formation alignment, depth-correlated hazard markers,
 * comparative engineering parameter tables, and historical NPT breakdown.
 */
window.NWIS_Pages = window.NWIS_Pages || {};

window.NWIS_Pages.wellComparison = {
    selectedWells: ['NHK-121', 'NHK-117', 'NHK-111'],

    render: function(container) {
        const allWells = (window.NWIS && window.NWIS.wells) || [];
        const wells = this.selectedWells.map(name => allWells.find(w => w.name === name || w.id === name)).filter(Boolean);

        // Problem counts by type for selected wells
        const hazardTypes = ['mud_loss', 'stuck_pipe', 'kick', 'bit_trip', 'overpressure', 'instability'];
        const hazardMeta = {
            mud_loss: { label: 'Mud Loss', color: 'rgba(245, 158, 11, 0.88)', border: '#D97706' },
            stuck_pipe: { label: 'Stuck Pipe', color: 'rgba(234, 88, 12, 0.88)', border: '#C2410C' },
            kick: { label: 'Gas Kick / Influx', color: 'rgba(239, 68, 68, 0.88)', border: '#DC2626' },
            bit_trip: { label: 'Bit Wear / Trip', color: 'rgba(16, 185, 129, 0.88)', border: '#059669' },
            overpressure: { label: 'Abnormal Pressure', color: 'rgba(139, 92, 246, 0.88)', border: '#7C3AED' },
            instability: { label: 'Wellbore Instability', color: 'rgba(14, 165, 233, 0.88)', border: '#0284C7' }
        };

        const chartDataSets = hazardTypes.map(type => {
            return {
                label: hazardMeta[type].label,
                backgroundColor: hazardMeta[type].color,
                borderColor: hazardMeta[type].border,
                borderWidth: 1.5,
                borderRadius: 6,
                borderSkipped: false,
                maxBarThickness: 28,
                data: wells.map(w => {
                    const probs = w.problems || [];
                    return probs.filter(p => p.type === type || (p.type && p.type.includes(type))).length;
                })
            };
        });

        // Compute summary metrics for executive banner
        let totalIncidents = 0;
        let totalNptSum = 0;
        const typeFrequencies = {};
        wells.forEach(w => {
            const probs = w.problems || [];
            totalIncidents += probs.length;
            totalNptSum += (w.totalNptHours || 0);
            probs.forEach(p => {
                typeFrequencies[p.type] = (typeFrequencies[p.type] || 0) + 1;
            });
        });
        let topRisk = 'Mud Loss';
        let maxFreq = 0;
        for (const [k, v] of Object.entries(typeFrequencies)) {
            if (v > maxFreq) {
                maxFreq = v;
                topRisk = (hazardMeta[k] && hazardMeta[k].label) || k.replace(/_/g, ' ');
            }
        }
        const avgNpt = wells.length > 0 ? Math.round(totalNptSum / wells.length) : 0;

        // Formation gradient lookup
        const getFormationGradient = (name, defaultColor) => {
            const n = (name || '').toLowerCase();
            if (n.includes('alluvium')) return 'linear-gradient(180deg, #BA9F7D 0%, #A58763 100%)';
            if (n.includes('dihing')) return 'linear-gradient(180deg, #DAC392 0%, #C4A86C 100%)';
            if (n.includes('namsang')) return 'linear-gradient(180deg, #91C956 0%, #7CB342 100%)';
            if (n.includes('girujan')) return 'linear-gradient(180deg, #E06F69 0%, #D4564F 100%)';
            if (n.includes('tipam')) return 'linear-gradient(180deg, #F0B84D 0%, #E8A838 100%)';
            if (n.includes('bokabil')) return 'linear-gradient(180deg, #C5BD77 0%, #AEA65F 100%)';
            if (n.includes('barail')) return 'linear-gradient(180deg, #715045 0%, #5D4037 100%)';
            if (n.includes('kopili')) return 'linear-gradient(180deg, #7B8C9C 0%, #64748B 100%)';
            if (n.includes('sylhet')) return 'linear-gradient(180deg, #A8C2D8 0%, #94A3B8 100%)';
            if (n.includes('basement') || n.includes('granite')) return 'linear-gradient(180deg, #475569 0%, #1E293B 100%)';
            return `linear-gradient(180deg, ${defaultColor || '#94A3B8'}, ${defaultColor || '#64748B'})`;
        };

        let html = `
            <style>
                .comp-card { background: #FFFFFF; border: 1px solid rgba(228, 224, 216, 0.95); border-radius: 16px; padding: 22px; box-shadow: 0 2px 8px -2px rgba(0,0,0,0.03); margin-bottom: 24px; }
                .well-pill-btn { padding: 6px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 500; cursor: pointer; border: 1px solid rgba(220, 216, 208, 0.9); background: #FFFFFF; color: #374151; transition: all 0.15s ease; box-shadow: 0 1px 2px rgba(0,0,0,0.02); }
                .well-pill-btn:hover { background: #F9FAFB; border-color: #111827; color: #111827; }
                .well-pill-btn.active { background: #111827 !important; color: #FFFFFF !important; border-color: #111827 !important; font-weight: 600 !important; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18) !important; }
                
                .col-container { display: flex; gap: 28px; align-items: flex-start; margin-top: 14px; overflow-x: auto; padding-bottom: 12px; position: relative; }
                .depth-axis-wrapper { width: 55px; height: 420px; display: flex; flex-direction: column; justify-content: space-between; font-size: 11px; font-weight: 500; color: #94A3B8; text-align: right; padding-right: 12px; border-right: 1px dashed #E2E8F0; position: relative; flex-shrink: 0; box-sizing: border-box; padding-top: 2px; padding-bottom: 2px; }
                .depth-axis-wrapper span { line-height: 1; }
                
                .well-strat-col { width: 155px; display: flex; flex-direction: column; align-items: center; flex-shrink: 0; }
                .well-strat-header { width: 100%; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 8px 10px; margin-bottom: 10px; text-align: center; }
                .col-track { width: 100%; height: 420px; border: 1px solid #CBD5E1; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; position: relative; background: #1E293B; box-shadow: 0 4px 12px -2px rgba(0,0,0,0.08); }
                
                .comp-table { width: 100%; border-collapse: collapse; font-size: 13px; text-align: left; }
                .comp-table th { background: #F9FAFB; padding: 10px 14px; font-weight: 600; color: #374151; border-bottom: 1px solid #E5E7EB; }
                .comp-table td { padding: 10px 14px; border-bottom: 1px solid #F3F4F6; color: #111827; }

                .stat-mini-pill { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 14px; display: flex; flex-direction: column; gap: 2px; }
                .stat-mini-label { font-size: 11px; font-weight: 500; color: #64748B; text-transform: uppercase; letter-spacing: 0.3px; }
                .stat-mini-val { font-size: 16px; font-weight: 700; color: #0F172A; }
                
                .comp-mid-grid { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 24px; margin-bottom: 24px; }
                @media (max-width: 1120px) { .comp-mid-grid { grid-template-columns: 1fr; } }
                @media (max-width: 900px) { .comp-grid { grid-template-columns: 1fr; } }
            </style>

            <div class="page-header" style="margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <h1 style="font-size: 24px; font-weight: 700; color: #111827; margin: 0 0 6px 0;">Stratigraphic Well Comparison</h1>
                    <p style="font-size: 14px; color: #6B7280; margin: 0;">Multi-well correlation of lithology tops, casing points, and drilling NPT</p>
                </div>
            </div>

            <!-- Well Selection Bar -->
            <div class="comp-card" style="padding: 16px 20px;">
                <div style="font-size: 12px; font-weight: 600; color: #6B7280; text-transform: uppercase; margin-bottom: 10px;">Select Wells to Compare (2–4 Wells)</div>
                <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    ${allWells.slice(0, 10).map(w => {
                        const isSel = this.selectedWells.includes(w.name);
                        return `
                            <button class="well-pill-btn ${isSel ? 'active' : ''}" onclick="window.NWIS_Pages.wellComparison.toggleWell('${w.name}')">
                                ${w.name} (${w.field})
                            </button>
                        `;
                    }).join('')}
                </div>
            </div>

            <!-- Middle Visualization: Formation Alignment & NPT Breakdown -->
            <div class="comp-mid-grid">
                <!-- Formation Columns -->
                <div class="comp-card">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
                        <div>
                            <h3 style="font-size: 15px; font-weight: 700; color: #111827; margin: 0;">Stratigraphic Formation Columns</h3>
                            <p style="font-size: 12px; color: #6B7280; margin: 2px 0 0 0;">Correlated Lithology Tops & Hazard Depths</p>
                        </div>
                        <span style="font-size: 11px; font-weight: 600; color: #475569; background: #F1F5F9; padding: 4px 10px; border-radius: 999px;">0 – 4,000m Scale</span>
                    </div>

                    <div class="col-container">
                        <!-- Depth Scale Axis -->
                        <div class="depth-axis-wrapper">
                            <span>0 m</span>
                            <span>1,000 m</span>
                            <span>2,000 m</span>
                            <span>3,000 m</span>
                            <span>4,000 m</span>
                        </div>

                        <!-- Side-by-side Columns -->
                        ${wells.map(w => {
                            const maxScale = 4000;
                            let fms = [...(w.formations || [])];
                            const lastFm = fms[fms.length - 1];
                            const tdDepth = w.totalDepth || (lastFm ? lastFm.bottom : 3465);

                            // Seamlessly append Pre-Cambrian Basement down to 4000m to eliminate bottom white gap
                            if (lastFm && lastFm.bottom < maxScale) {
                                fms.push({
                                    name: 'Pre-Cambrian Basement',
                                    top: lastFm.bottom,
                                    bottom: maxScale,
                                    lithology: 'Granitic / Metamorphic Basement Bedrock (Well TD: ' + tdDepth + 'm)',
                                    color: '#334155',
                                    isBasement: true
                                });
                            }

                            return `
                                <div class="well-strat-col">
                                    <div class="well-strat-header">
                                        <div style="font-weight: 700; font-size: 13.5px; color: #111827;">${w.name}</div>
                                        <div style="display: flex; justify-content: center; gap: 6px; align-items: center; margin-top: 3px;">
                                            <span style="font-size: 11px; color: #6B7280;">${w.field}</span>
                                            <span style="font-size: 11px; font-weight: 600; color: #2563EB;">${w.currentDepth}m</span>
                                        </div>
                                    </div>
                                    <div class="col-track">
                                        ${fms.map((f, fIdx) => {
                                            const isLast = (fIdx === fms.length - 1);
                                            const heightPx = Math.max(16, Math.round(((f.bottom - f.top) / maxScale) * 420));
                                            const grad = getFormationGradient(f.name, f.color);
                                            return `
                                                <div style="${isLast ? 'flex: 1;' : `height: ${heightPx}px;`} background: ${grad}; border-bottom: ${isLast ? 'none' : '1px solid rgba(255,255,255,0.3)'}; padding: 4px 6px; display: flex; align-items: center; justify-content: space-between; overflow: hidden; position: relative;" title="${f.name}: ${f.top}m - ${f.bottom}m (${f.lithology || ''})">
                                                    <span style="background: rgba(15, 23, 42, 0.45); backdrop-filter: blur(2px); color: #FFFFFF; padding: 1px 5px; border-radius: 4px; font-size: 9.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 95px; letter-spacing: 0.2px;">
                                                        ${f.isBasement ? 'Basement' : f.name.split('/')[0]}
                                                    </span>
                                                    <span style="font-size: 8.5px; color: rgba(255,255,255,0.9); font-weight: 500;">${f.bottom}m</span>
                                                </div>
                                            `;
                                        }).join('')}
                                        
                                        <!-- Well Total Depth Marker Line if TD < 4000m -->
                                        ${(tdDepth > 0 && tdDepth < maxScale) ? `
                                            <div style="position: absolute; top: ${Math.round((tdDepth / maxScale) * 420)}px; left: 0; right: 0; z-index: 5; pointer-events: none;" title="Total Depth: ${tdDepth}m">
                                                <div style="height: 2px; width: 100%; background: #F59E0B; box-shadow: 0 0 4px rgba(245, 158, 11, 0.8);"></div>
                                                <div style="position: absolute; left: 3px; top: -8px; background: #92400E; color: #FFFFFF; font-size: 7.5px; font-weight: 700; padding: 0px 4px; border-radius: 3px; letter-spacing: 0.2px;">
                                                    TD ${tdDepth}m
                                                </div>
                                            </div>
                                        ` : ''}

                                        <!-- Sleek Laser Incident Depth Markers -->
                                        ${(w.problems || []).map(p => {
                                            const topPx = Math.min(410, Math.round((p.depth / maxScale) * 420));
                                            const tagLabel = (p.type || 'hazard').replace(/_/g, ' ');
                                            return `
                                                <div style="position: absolute; top: ${topPx}px; left: 0; right: 0; z-index: 6; pointer-events: none;" title="${p.type}: ${p.depth}m (${p.desc || p.description || ''})">
                                                    <div style="height: 2px; width: 100%; background: #EF4444; box-shadow: 0 0 6px rgba(239, 68, 68, 0.9);"></div>
                                                    <div style="position: absolute; left: 4px; top: -9px; background: #DC2626; color: #FFFFFF; font-size: 7.5px; font-weight: 700; padding: 1px 5px; border-radius: 999px; box-shadow: 0 1px 3px rgba(0,0,0,0.3); text-transform: uppercase; pointer-events: auto; white-space: nowrap;">
                                                        ${tagLabel}
                                                    </div>
                                                </div>
                                            `;
                                        }).join('')}
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- Incident Distribution Chart -->
                <div class="comp-card">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
                        <div>
                            <h3 style="font-size: 15px; font-weight: 700; color: #111827; margin: 0;">Historical Incidents by Type</h3>
                            <p style="font-size: 12px; color: #6B7280; margin: 2px 0 0 0;">Drilling hazards and NPT frequency comparison</p>
                        </div>
                    </div>

                    <!-- Clean KPI Summary Strip -->
                    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 16px;">
                        <div class="stat-mini-pill">
                            <span class="stat-mini-label">Total Events</span>
                            <span class="stat-mini-val">${totalIncidents}</span>
                        </div>
                        <div class="stat-mini-pill">
                            <span class="stat-mini-label">Dominant Risk</span>
                            <span class="stat-mini-val" style="font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #EA580C;">${topRisk}</span>
                        </div>
                        <div class="stat-mini-pill">
                            <span class="stat-mini-label">Avg NPT</span>
                            <span class="stat-mini-val" style="color: #2563EB;">${avgNpt} <span style="font-size: 11px; font-weight: 500;">hrs</span></span>
                        </div>
                    </div>

                    <div style="height: 320px; position: relative;">
                        <canvas id="compHazardChart"></canvas>
                    </div>
                </div>
            </div>

            <!-- Bottom: Comparative Metrics Table -->
            <div class="comp-card">
                <h3 style="font-size: 15px; font-weight: 700; color: #111827; margin: 0 0 16px 0;">Technical Specification Matrix</h3>
                <div style="overflow-x: auto;">
                    <table class="comp-table">
                        <thead>
                            <tr>
                                <th>Engineering Parameter</th>
                                ${wells.map(w => `<th>${w.name} (${w.field})</th>`).join('')}
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td style="font-weight: 600; color: #4B5563;">Operational Status</td>
                                ${wells.map(w => `<td><span style="font-weight:600; color:${window.NWIS.utils.getStatusColor(w.status)}; text-transform:uppercase; font-size:11px;">${w.status}</span></td>`).join('')}
                            </tr>
                            <tr>
                                <td style="font-weight: 600; color: #4B5563;">Total Measured Depth</td>
                                ${wells.map(w => `<td>${w.totalDepth || w.currentDepth} m</td>`).join('')}
                            </tr>
                            <tr>
                                <td style="font-weight: 600; color: #4B5563;">Well Profile & Max Inclination</td>
                                ${wells.map(w => `<td>${w.profile || 'Vertical'} (${w.maxInclination || 0}° DLS)</td>`).join('')}
                            </tr>
                            <tr>
                                <td style="font-weight: 600; color: #4B5563;">Drilling Rig</td>
                                ${wells.map(w => `<td>${w.rig || 'Oil India Rig'}</td>`).join('')}
                            </tr>
                            <tr>
                                <td style="font-weight: 600; color: #4B5563;">Active Formation</td>
                                ${wells.map(w => `<td>${w.formation || 'Tipam Sandstone'}</td>`).join('')}
                            </tr>
                            <tr>
                                <td style="font-weight: 600; color: #4B5563;">Total Drilling Days</td>
                                ${wells.map(w => `<td>${w.totalDays || 65} days</td>`).join('')}
                            </tr>
                            <tr>
                                <td style="font-weight: 600; color: #4B5563;">Total NPT Incurred</td>
                                ${wells.map(w => `<td style="color:${(w.totalNptHours||0) > 80 ? '#DC2626':'#111827'}; font-weight:600;">${w.totalNptHours || 0} hrs</td>`).join('')}
                            </tr>
                            <tr>
                                <td style="font-weight: 600; color: #4B5563;">Operational Performance Score</td>
                                ${wells.map(w => `<td><span style="font-weight:700; color:${w.score > 85 ? '#166534':'#991B1B'};">${w.score || 88}/100</span></td>`).join('')}
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        container.innerHTML = html;

        // Initialize Comparison Chart with modern rounded grouped bars
        setTimeout(() => {
            const chartCanvas = document.getElementById('compHazardChart');
            if (chartCanvas && window.Chart) {
                const existingCompChart = Chart.getChart(chartCanvas);
                if (existingCompChart) existingCompChart.destroy();

                new Chart(chartCanvas, {

                    type: 'bar',
                    data: {
                        labels: wells.map(w => w.name),
                        datasets: chartDataSets
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        categoryPercentage: 0.68,
                        barPercentage: 0.85,
                        plugins: {
                            legend: {
                                position: 'bottom',
                                labels: {
                                    usePointStyle: true,
                                    pointStyle: 'circle',
                                    boxWidth: 8,
                                    boxHeight: 8,
                                    padding: 14,
                                    font: { family: 'Inter', size: 11, weight: 500 },
                                    color: '#475569'
                                }
                            },
                            tooltip: {
                                backgroundColor: 'rgba(15, 23, 42, 0.94)',
                                padding: 10,
                                cornerRadius: 8,
                                titleFont: { family: 'Inter', size: 12, weight: 600 },
                                bodyFont: { family: 'Inter', size: 11 },
                                boxPadding: 4,
                                usePointStyle: true
                            }
                        },
                        scales: {
                            x: {
                                grid: { display: false },
                                ticks: { font: { family: 'Inter', size: 12, weight: 600 }, color: '#1E293B' }
                            },
                            y: {
                                beginAtZero: true,
                                suggestedMax: 2,
                                grid: {
                                    color: 'rgba(226, 232, 240, 0.7)',
                                    borderDash: [4, 4],
                                    drawBorder: false
                                },
                                ticks: {
                                    stepSize: 1,
                                    precision: 0,
                                    font: { family: 'Inter', size: 11 },
                                    color: '#94A3B8',
                                    callback: function(value) {
                                        return Number.isInteger(value) ? value : null;
                                    }
                                },
                                title: {
                                    display: true,
                                    text: 'Recorded Incidents',
                                    font: { family: 'Inter', size: 11, weight: 500 },
                                    color: '#94A3B8',
                                    padding: { bottom: 6 }
                                }
                            }
                        }
                    }
                });
            }
        }, 80);
    },

    toggleWell: function(name) {
        if (this.selectedWells.includes(name)) {
            if (this.selectedWells.length > 2) {
                this.selectedWells = this.selectedWells.filter(w => w !== name);
            } else {
                window.NWIS.utils.showToast('Please select at least 2 wells to compare', 'warning');
                return;
            }
        } else {
            if (this.selectedWells.length < 4) {
                this.selectedWells.push(name);
            } else {
                window.NWIS.utils.showToast('Maximum 4 wells can be compared simultaneously', 'info');
                return;
            }
        }
        const container = document.getElementById('page-content');
        if (container) this.render(container);
    }
};
