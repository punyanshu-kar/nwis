/**
 * NWIS RAG Knowledge Retrieval & Search Engine
 * Replicates backend/app/services/rag_service.py & knowledge_service.py
 * Performs semantic scoring and keyword ranking over Oil India WCRs,
 * daily drilling incident logs, and institutional drilling lessons.
 */
window.NWIS_SearchEngine = {
    /**
     * Search alias
     */
    search: function(queryString, categoryFilter) {
        return this.query(queryString, categoryFilter);
    },

    /**
     * Search the complete drilling intelligence repository
     */
    query: function(queryString, categoryFilter) {
        if (!queryString || queryString.trim().length === 0) {
            return [];
        }

        const queryLower = queryString.toLowerCase().trim();
        const terms = queryLower.split(/\s+/).filter(t => t.length > 1);

        const allEvents = (window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.events) || [];
        const allWells = (window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.wells) || [];

        const results = [];

        // 1. Search Historical Incidents & Lessons Learned
        allEvents.forEach(e => {
            const well = allWells.find(w => w.code === e.well_id) || { name: e.well_id, field: 'Upper Assam' };
            const fullText = `${e.event_type} ${e.formation} ${e.description} ${e.cause} ${e.mitigation} ${e.lesson_learned} ${well.name} ${well.field}`.toLowerCase();

            let score = 0;
            terms.forEach(term => {
                if (fullText.includes(term)) {
                    score += 20;
                    if (e.formation && e.formation.toLowerCase().includes(term)) score += 30;
                    if (e.event_type && e.event_type.toLowerCase().includes(term)) score += 25;
                    if (e.lesson_learned && e.lesson_learned.toLowerCase().includes(term)) score += 25;
                }
            });

            if (score > 0) {
                results.push({
                    id: e.event_id,
                    title: `${e.event_type.replace(/_/g, ' ')} in ${e.formation} (${well.name})`,
                    source: 'Lessons Learned',
                    sourceWell: well.name,
                    field: well.field,
                    formation: e.formation,
                    depth_m: e.depth_m,
                    excerpt: e.lesson_learned || e.mitigation || e.description,
                    mitigation: e.mitigation,
                    cause: e.cause,
                    score: Math.min(99, Math.round(score + 10))
                });
            }
        });

        // 2. Search Well Completion Summaries
        allWells.forEach(w => {
            const wellSummary = `${w.name} ${w.field} ${w.type} ${w.rig} total depth ${w.totalDepth}m formation ${w.formation}`.toLowerCase();
            let score = 0;
            terms.forEach(term => {
                if (wellSummary.includes(term)) score += 20;
            });

            if (score > 0) {
                results.push({
                    id: `WCR-${w.name}`,
                    title: `Well Completion Report — ${w.name} (${w.field})`,
                    source: 'Well Report',
                    sourceWell: w.name,
                    field: w.field,
                    formation: w.formation,
                    depth_m: w.totalDepth,
                    excerpt: `Well drilled by ${w.rig} to total depth of ${w.totalDepth}m in ${w.totalDays} days. Logged ${w.nEvents} drilling events and ${w.totalNptHours} hours of NPT.`,
                    mitigation: 'Refer to full geological petrophysical log and casing tally in archive.',
                    cause: 'Drilling summary report',
                    score: Math.min(95, Math.round(score))
                });
            }
        });

        // 3. Search Ingested Documents & Historical Archives
        const allDocs = (window.NWIS_Pages && window.NWIS_Pages.documents && window.NWIS_Pages.documents.docsList) || [];
        allDocs.forEach(d => {
            const docText = `${d.file} ${d.well} ${d.field || ''} ${d.type || ''} ${d.incidentType || ''} ${d.rawText || ''}`.toLowerCase();
            let score = 0;
            terms.forEach(term => {
                if (docText.includes(term)) {
                    score += 22;
                    if (d.well && d.well.toLowerCase().includes(term)) score += 30;
                    if (d.incidentType && d.incidentType.toLowerCase().includes(term)) score += 25;
                    if (d.field && d.field.toLowerCase().includes(term)) score += 20;
                }
            });

            if (score > 0) {
                // Avoid duplicating if already present in results by ID
                if (!results.some(r => r.id === d.id)) {
                    results.push({
                        id: d.id,
                        title: `${d.file} (${d.well} • ${d.field || 'Assam'})`,
                        source: d.isHistorical ? 'Historical Archive' : 'Ingested Report',
                        sourceWell: d.well,
                        field: d.field || 'Naharkatia',
                        formation: d.incidentType || 'Drilling Log',
                        depth_m: null,
                        excerpt: (d.rawText || '').slice(0, 180).replace(/\n+/g, ' ') + '...',
                        mitigation: d.incidentType ? `Historical Precedent for ${d.incidentType} documented in ${d.file}.` : 'Full report available in Document Management Studio.',
                        cause: d.type || 'Field Report',
                        score: Math.min(99, Math.round(score + 15))
                    });
                }
            }
        });

        // Sort by relevance score descending
        return results.sort((a, b) => b.score - a.score);
    }
};
