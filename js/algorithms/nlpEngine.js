/**
 * NWIS NLP Document Ingestion & Parameter Extraction Engine
 * Enterprise-grade multi-format drilling report parser (DOCX, PDF, TXT, CSV, LOG, JSON)
 * Features:
 *  - Native client-side DOCX unzipping via JSZip (extracts word/document.xml without binary artifacts)
 *  - Native client-side PDF text extraction via PDF.js
 *  - Generic Entity Recognition for all basins and fields (Assam, Barmer, Cambay, KG Basin, Mumbai Offshore, etc.)
 *  - Hierarchical extraction: Well Identity, Subsurface Geology, Drilling Mechanics & Fluids, Casings, Operations Timeline, and Hazard Intelligence
 */

window.NWIS_NLPEngine = {
    // Known formations across Indian basins & global oilfields
    knownFormations: [
        // Assam-Arakan Basin
        "Alluvium", "Dihing", "Namsang", "Girujan Clay", "Tipam Sandstone", "Tipam",
        "Bokabil", "Surma", "Barail Group", "Barail Coal/Shale", "Barail", "Kopili",
        "Sylhet Limestone", "Tura Sandstone", "Disang", "Jaintia", "Renji", "Jenam",
        // Barmer / Rajasthan Basin
        "Fatehgarh Sandstone", "Fatehgarh", "Barmer Hill", "Dharvi Dungar", "Thumbli",
        // Cambay Basin
        "Kalol", "Ankleshwar", "Olpad", "Hazira", "Tarapur", "Babaguru",
        // Krishna-Godavari (KG) & Cauvery
        "Ravva", "Raghavapuram", "Gollapalli", "Tirupati", "Bhuvanagiri", "Nannilam",
        // Generic Lithological Formations
        "Sandstone", "Limestone", "Shale", "Dolomite", "Siltstone", "Coal Seam", "Basement"
    ],

    knownFields: [
        "Naharkatia", "Moran", "Hapjan", "Digboi", "Geleki", "Rudrasagar", "Lakwa",
        "Borholla", "Khoraghat", "Barmer", "Mangala", "Bhagyam", "Aishwarya",
        "Cambay", "Ankleshwar", "Gandhar", "Kalol", "Mumbai High", "Heera", "Ratna",
        "Panna-Mukta", "Ravva", "KG-D6", "Cauvery", "Tripura"
    ],

    eventTypes: [
        { 
            type: "mud_loss", 
            label: "Mud Loss / Lost Circulation", 
            regex: /(?:mud|circulation)\s*loss(?:es)?|lost\s+(?:circulation|returns)|partial\s+loss|total\s+loss|seepage\s+loss|LCM\s+(?:pill|treatment|spotted)|losses\s+in/i,
            severity: "high"
        },
        { 
            type: "kick", 
            label: "Gas Kick / Well Control", 
            regex: /\bkick\b|well\s+control|pit\s+gain|gas\s+influx|shut[\s-]?in|kill\s+(?:mud|weight)|driller'?s?\s+method|wait\s*(?:and|&)\s*weight/i,
            severity: "critical"
        },
        { 
            type: "stuck_pipe", 
            label: "Stuck Pipe / Differential", 
            regex: /stuck\s+pipe|differential(?:ly)?\s+stuck|mechanical(?:ly)?\s+stuck|pack[\s-]?off|overpull|jarring|pipe\s+stuck/i,
            severity: "high"
        },
        { 
            type: "overpressure", 
            label: "Abnormal Overpressure", 
            regex: /over[\s-]?pressure[d]?|abnormal(?:ly)?\s+pressure|pore\s+pressure|EMW\s+above|pressure\s+ramp|d[\s-]?exponent\s+(?:deviation|trend)/i,
            severity: "high"
        },
        { 
            type: "torque_spike", 
            label: "High Torque / Drag / Tight Hole", 
            regex: /torque\s+(?:spike|increase|fluctuation|erratic)|high\s+torque|tight\s+(?:spot|hole|pull)|excessive\s+drag/i,
            severity: "medium"
        },
        { 
            type: "wellbore_instability", 
            label: "Wellbore Instability / Cavings", 
            regex: /shale\s+(?:sloughing|instability|caving)|borehole\s+(?:collapse|instability)|splintery\s+cavings|caving[s]?/i,
            severity: "medium"
        },
        { 
            type: "bit_trip", 
            label: "Bit Trip / Dull Grade", 
            regex: /bit\s+trip|pooh\s+to\s+change\s+bit|bit\s+dull[\s-]?graded|worn\s+bit/i,
            severity: "low"
        }
    ],

    /**
     * Extract clean text from DOCX array buffer using JSZip
     */
    extractTextFromDocx: async function(arrayBuffer) {
        if (!window.JSZip) {
            throw new Error("JSZip library not loaded");
        }
        const zip = await window.JSZip.loadAsync(arrayBuffer);
        const docXmlFile = zip.file("word/document.xml");
        if (!docXmlFile) {
            throw new Error("Invalid docx: word/document.xml not found");
        }
        const docXml = await docXmlFile.async("text");

        // Parse paragraphs and table rows
        const paragraphs = docXml.split(/<\/w:p>/);
        const lines = [];
        for (const p of paragraphs) {
            const matches = [...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)];
            const text = matches.map(m => m[1]).join('');
            if (text.trim()) {
                lines.push(text.trim());
            }
        }
        return lines.join('\n');
    },

    /**
     * Extract clean text from PDF array buffer using PDF.js
     */
    extractTextFromPdf: async function(arrayBuffer) {
        if (!window.pdfjsLib) {
            throw new Error("PDF.js library not loaded");
        }
        if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/libs/pdf.worker.min.js';
        }
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
        const pdf = await loadingTask.promise;
        const textParts = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            const pageStr = content.items.map(item => item.str).join(' ');
            if (pageStr.trim()) textParts.push(pageStr.trim());
        }
        return textParts.join('\n\n');
    },

    /**
     * Extract clean text from image file or blob using in-browser Tesseract.js OCR
     */
    extractTextFromImage: async function(fileOrBlob, progressCallback) {
        if (!window.Tesseract) {
            throw new Error("Tesseract.js OCR engine not loaded");
        }
        
        try {
            const loggerConfig = (progressCallback && typeof progressCallback === 'function') 
                ? {
                    logger: m => {
                        if (m.status === 'recognizing text' && m.progress !== undefined) {
                            progressCallback(Math.round(m.progress * 100));
                        }
                    }
                }
                : {};

            const result = await window.Tesseract.recognize(fileOrBlob, 'eng', loggerConfig);
            if (result && result.data && typeof result.data.text === 'string') {
                return result.data.text;
            }
            return '';
        } catch (err) {
            console.error('Tesseract OCR error:', err);
            throw err;
        }
    },

    /**
     * Parse unstructured report text and extract structured oilfield entities
     */
    parseReport: function(text, filename = '') {
        if (!text || typeof text !== 'string') {
            return null;
        }

        // Clean out potential binary or corrupt characters
        let cleanText = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').trim();

        const extracted = {
            wellName: null,
            fieldName: null,
            basinName: null,
            operator: null,
            rig: null,
            reportType: null,
            date: null,
            dayNumber: null,
            spudDate: null,
            completionDate: null,
            currentDepth: null,
            previousDepth: null,
            intervalDrilled: null,
            targetDepth: null,
            holeSize: null,
            formation: null,
            formationTops: [],
            mudWeight: null,
            mudType: null,
            torque: null,
            spp: null,
            rop: null,
            wob: null,
            rpm: null,
            flowRate: null,
            gas: null,
            casings: [],
            nptHours: 0,
            nptType: null,
            summary: '',
            nextOperations: '',
            lessonsLearned: '',
            detectedEvents: [],
            confidenceScore: 0
        };

        let scoredFields = 0;
        const totalFields = 10;

        // 1. REPORT TYPE DETECTION
        if (/DAILY\s+DRILLING\s+REPORT|\bDDR\b/i.test(cleanText) || /DDR/i.test(filename)) {
            extracted.reportType = "DDR (Daily Drilling Report)";
        } else if (/WELL\s+COMPLETION\s+REPORT|\bWCR\b/i.test(cleanText) || /WCR/i.test(filename)) {
            extracted.reportType = "WCR (Well Completion Report)";
        } else if (/MUD\s+REPORT/i.test(cleanText)) {
            extracted.reportType = "Daily Mud Report";
        } else {
            extracted.reportType = "Drilling Operations Log";
        }

        // 2. WELLBORE IDENTIFIER
        const wellMatch = cleanText.match(/(?:Well|Wellbore|Well\s*Name|Well\s*No|Well\s*#|UWI)\s*[:=\-]\s*([A-Za-z0-9\-_\/]+)/i);
        if (wellMatch && wellMatch[1].trim().length > 1) {
            extracted.wellName = wellMatch[1].trim().toUpperCase();
            scoredFields++;
        } else {
            // General well pattern (e.g., Alpha-12H, NHK-105, MRN-40, HPJ-13, BOG-02, WELL-1)
            const genericWell = cleanText.match(/\b([A-Z]{2,6}[-\s]?[0-9]{1,4}[A-Za-z0-9\-]*)\b/);
            if (genericWell) {
                extracted.wellName = genericWell[1].trim().toUpperCase();
                scoredFields++;
            } else if (filename) {
                // Extract from filename
                const fnMatch = filename.match(/([A-Za-z0-9]+-[A-Za-z0-9]+)/);
                if (fnMatch) {
                    extracted.wellName = fnMatch[1].toUpperCase();
                    scoredFields++;
                }
            }
        }

        // 3. FIELD & BASIN NAME
        const fieldMatch = cleanText.match(/(?:Field|Field\s*Name)\s*[:=\-]\s*([A-Za-z0-9\s\-_\/]+?)(?=\s{2,}|\n|Date|Well|Basin|Block|Day|Depth|Report|$)/i);
        if (fieldMatch && fieldMatch[1].trim()) {
            extracted.fieldName = fieldMatch[1].trim().replace(/\s+Field$/i, '');
            scoredFields++;
        }

        const basinMatch = cleanText.match(/(?:Basin|Sub-Basin)\s*[:=\-]\s*([A-Za-z0-9\s\-_\/]+?)(?=\s{2,}|\n|Date|Well|Field|Block|$)/i);
        if (basinMatch && basinMatch[1].trim()) {
            extracted.basinName = basinMatch[1].trim();
        }

        // Check known fields if not matched
        if (!extracted.fieldName) {
            for (const f of this.knownFields) {
                if (new RegExp('\\b' + f + '\\b', 'i').test(cleanText)) {
                    extracted.fieldName = f;
                    scoredFields++;
                    break;
                }
            }
        }

        // Infer basin if known
        if (!extracted.basinName && extracted.fieldName) {
            const fLower = extracted.fieldName.toLowerCase();
            if (['naharkatia', 'moran', 'hapjan', 'digboi', 'geleki', 'rudrasagar', 'lakwa', 'borholla'].includes(fLower)) {
                extracted.basinName = 'Upper Assam Basin';
            } else if (['barmer', 'mangala', 'bhagyam', 'aishwarya'].includes(fLower)) {
                extracted.basinName = 'Barmer Basin';
            } else if (['cambay', 'ankleshwar', 'gandhar', 'kalol'].includes(fLower)) {
                extracted.basinName = 'Cambay Basin';
            } else if (['mumbai high', 'heera', 'ratna', 'panna-mukta'].includes(fLower)) {
                extracted.basinName = 'Western Offshore';
            } else if (['ravva', 'kg-d6'].includes(fLower)) {
                extracted.basinName = 'Krishna-Godavari Basin';
            }
        }

        // 4. OPERATOR & RIG
        const opMatch = cleanText.match(/(?:Operator|Company|Client)\s*[:=]\s*([A-Za-z0-9\s\-&]+?)(?=\s{2,}|\n|Well|Date|$)/i);
        if (opMatch) extracted.operator = opMatch[1].trim();
        else if (/OIL\s*&?\s*GAS\s+OPERATOR/i.test(cleanText)) extracted.operator = 'Oil & Gas Exploration Co.';
        else if (/OIL\s+INDIA\s+LIMITED/i.test(cleanText)) extracted.operator = 'Oil India Limited';
        else if (/\bONGC\b/i.test(cleanText)) extracted.operator = 'Oil and Natural Gas Corporation (ONGC)';
        else if (/VEDANTA|CAIRN/i.test(cleanText)) extracted.operator = 'Cairn Oil & Gas (Vedanta)';

        const rigMatch = cleanText.match(/(?:Rig|Rig\s*No|Rig\s*Name)\s*[:=\-]\s*([A-Za-z0-9\s\-#]+?)(?=\s{2,}|\n|Well|Date|$)/i);
        if (rigMatch) extracted.rig = rigMatch[1].trim();

        // 5. REPORT DATE & OPERATIONAL DAYS
        const dateMatch = cleanText.match(/(?:Report\s*Date|Date)\s*[:=\-]\s*([0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}-[A-Za-z]{3}-[0-9]{4}|[0-9]{2}\/[0-9]{2}\/[0-9]{4})/i);
        if (dateMatch) {
            extracted.date = dateMatch[1];
            scoredFields++;
        }

        const dayMatch = cleanText.match(/\bDay\s*[:#\-]?\s*(\d+)\b/i) || cleanText.match(/in\s+(\d+)\s+days/i);
        if (dayMatch) {
            extracted.dayNumber = parseInt(dayMatch[1]);
        }

        const spudMatch = cleanText.match(/spudded\s+(?:on\s+)?([0-9]{1,2}-[A-Za-z]{3}-[0-9]{4}|[0-9]{4}-[0-9]{2}-[0-9]{2})/i);
        if (spudMatch) extracted.spudDate = spudMatch[1];

        // 6. DRILLING DEPTHS & INTERVALS
        const depthIntervalMatch = cleanText.match(/Depth\s*[:=\-]?\s*(\d+(?:\.\d+)?)\s*(?:->|-|to)\s*(\d+(?:\.\d+)?)\s*m/i) ||
                                  cleanText.match(/drilled\s+(?:.*?)\s*from\s*(\d+(?:\.\d+)?)\s*to\s*(\d+(?:\.\d+)?)\s*m/i);
        if (depthIntervalMatch) {
            extracted.previousDepth = parseFloat(depthIntervalMatch[1]);
            extracted.currentDepth = parseFloat(depthIntervalMatch[2]);
            extracted.intervalDrilled = Math.round((extracted.currentDepth - extracted.previousDepth) * 10) / 10;
            scoredFields++;
        } else {
            const singleDepth = cleanText.match(/(?:Current\s+Depth|Depth|MD)\s*[:=\-]?\s*(\d+(?:\.\d+)?)\s*m/i);
            if (singleDepth) {
                extracted.currentDepth = parseFloat(singleDepth[1]);
                scoredFields++;
            }
        }

        const tdMatch = cleanText.match(/(?:TD|Total\s+Depth|Target\s+Depth)\s*(?:of|:|=)?\s*(\d+(?:\.\d+)?)\s*m/i);
        if (tdMatch) {
            extracted.targetDepth = parseFloat(tdMatch[1]);
        }

        // 7. PENETRATED FORMATION & STRATIGRAPHY
        const fmExplicit = cleanText.match(/Formation\s*[:=\-]\s*([A-Za-z0-9\s\-\/]+?)(?=\s{2,}|\n|Hole|Depth|MW|SPP|Hole:|$)/i);
        if (fmExplicit && fmExplicit[1].trim()) {
            extracted.formation = fmExplicit[1].trim();
            scoredFields++;
        } else {
            for (const fm of this.knownFormations) {
                if (new RegExp('\\b' + fm + '\\b', 'i').test(cleanText)) {
                    extracted.formation = fm;
                    scoredFields++;
                    break;
                }
            }
        }

        // Formation Tops in WCR (e.g. "Alluvium 0 m; Namsang 340 m; Girujan Clay 986 m...")
        const topsMatch = cleanText.match(/Formation\s+tops(?:\s*\(.*?\))?\s*:\s*([^.]+?)(?=\.\s+[A-Z]|\n|$)/i);
        if (topsMatch) {
            const topsRaw = topsMatch[1];
            const items = topsRaw.split(/[,;]/);
            for (const item of items) {
                const parts = item.match(/([A-Za-z0-9\s\-\/]+?)\s+(\d+(?:\.\d+)?)\s*m/i);
                if (parts) {
                    extracted.formationTops.push({
                        formation: parts[1].trim(),
                        depth: parseFloat(parts[2])
                    });
                }
            }
        }

        // 8. HOLE SECTION / BIT SIZE
        const holeMatch = cleanText.match(/Hole\s*(?:Size)?\s*[:=\-]\s*([0-9\.\/]+)\s*(?:in|")/i) ||
                          cleanText.match(/(\d+(?:[\/\-]\d+\/\d+)?)\s*[\"″]\s*hole/i);
        if (holeMatch) {
            extracted.holeSize = holeMatch[1] + '"';
        }

        // 9. MUD PROPERTIES & FLUID MECHANICS
        const mwMatch = cleanText.match(/(?:MW|Mud\s*Weight|Density)\s*[:=\-]?\s*([0-9\.]+)\s*(?:ppg|sg|g\/cc|lb\/gal)?/i);
        if (mwMatch) {
            extracted.mudWeight = parseFloat(mwMatch[1]);
            scoredFields++;
        }

        const mudTypeMatch = cleanText.match(/\b(KCl-Polymer|Bentonite-polymer|Spud\s+mud|Lignosulfonate|WBM|OBM|SBM|Water-based|Oil-based)\b/i);
        if (mudTypeMatch) {
            extracted.mudType = mudTypeMatch[1];
        }

        // Mechanical parameters
        const torqueMatch = cleanText.match(/Torque\s*[:=\-]?\s*([0-9\.]+)\s*(?:kft-lb|ft-lb|kN-m)?/i);
        if (torqueMatch) extracted.torque = parseFloat(torqueMatch[1]);

        const sppMatch = cleanText.match(/(?:SPP|Standpipe\s*Pressure)\s*[:=\-]?\s*([0-9]+)\s*(?:psi|bar)?/i);
        if (sppMatch) extracted.spp = parseInt(sppMatch[1]);

        const ropMatch = cleanText.match(/ROP\s*[:=\-]?\s*([0-9\.]+)\s*(?:m\/hr|ft\/hr)?/i);
        if (ropMatch) extracted.rop = parseFloat(ropMatch[1]);

        const wobMatch = cleanText.match(/WOB\s*[:=\-]?\s*([0-9\.]+)\s*(?:klbs|tonne|tons)?/i);
        if (wobMatch) extracted.wob = parseFloat(wobMatch[1]);

        const rpmMatch = cleanText.match(/RPM\s*[:=\-]?\s*([0-9]+)/i);
        if (rpmMatch) extracted.rpm = parseInt(rpmMatch[1]);

        const flowMatch = cleanText.match(/(?:Flow|Pump\s*Rate)\s*[:=\-]?\s*([0-9]+)\s*(?:gpm|lpm|bbl\/min)?/i);
        if (flowMatch) extracted.flowRate = parseInt(flowMatch[1]);

        const gasMatch = cleanText.match(/Gas\s*[:=\-]?\s*([0-9]+(?:\.[0-9]+)?)\s*(?:units|%|ppm)?/i);
        if (gasMatch) extracted.gas = parseFloat(gasMatch[1]);

        // 10. CASING PROGRAM
        const casingPattern = /(\d+(?:[\/\-]\d+\/\d+)?)\s*[\"″]\s*(?:([A-Za-z0-9\-]+)\s+)?(?:set|at)\s+(\d+(?:\.\d+)?)\s*m/gi;
        let cMatch;
        while ((cMatch = casingPattern.exec(cleanText)) !== null) {
            extracted.casings.push({
                size: cMatch[1] + '"',
                grade: cMatch[2] || 'Standard',
                depth: parseFloat(cMatch[3])
            });
        }

        // 11. NON-PRODUCTIVE TIME (NPT)
        const nptMatch = cleanText.match(/NPT\s*[:=\-]?\s*([0-9\.]+)\s*(?:h|hrs)?(?:\s*\(([A-Za-z0-9_]+)\))?/i) ||
                         cleanText.match(/(\d+(?:\.\d+)?)\s*hours?\s+of\s+NPT/i);
        if (nptMatch) {
            extracted.nptHours = parseFloat(nptMatch[1]);
            extracted.nptType = nptMatch[2] || (extracted.nptHours > 0 ? 'Operational Downtime' : 'None');
            scoredFields++;
        }

        // 12. SUMMARY & 24-HR OPERATIONS NARRATIVE
        const summaryMatch = cleanText.match(/24-HR\s+SUMMARY[\s\S]*?(?=NEXT\s+24\s+HR|GENERAL\s+SUMMARY|$)/i) ||
                             cleanText.match(/GENERAL\s+SUMMARY[\s\S]*?(?=GEOLOGY\s+SUMMARY|DRILLING\s+SUMMARY|$)/i);
        if (summaryMatch) {
            extracted.summary = summaryMatch[0].replace(/^(?:24-HR\s+SUMMARY|GENERAL\s+SUMMARY)/i, '').trim();
            scoredFields++;
        } else {
            // Clean fallback: take first 300 readable characters, clean punctuation
            const cleanedSnippet = cleanText.split('\n').filter(l => l.trim().length > 10).slice(0, 3).join(' ');
            extracted.summary = cleanedSnippet ? cleanedSnippet.slice(0, 260) : 'Operations summary recorded in report archive.';
        }

        // Next operations
        const nextMatch = cleanText.match(/NEXT\s+24\s+HR[\s\S]*?$/i);
        if (nextMatch) {
            extracted.nextOperations = nextMatch[0].replace(/^NEXT\s+24\s+HR/i, '').trim();
        }

        // Lessons Learned
        const lessonsMatch = cleanText.match(/LESSONS\s+LEARNED[\s\S]*?(?=RECOMMENDATIONS|$)/i);
        if (lessonsMatch) {
            extracted.lessonsLearned = lessonsMatch[0].replace(/^LESSONS\s+LEARNED/i, '').trim();
        }

        // 13. HAZARD EVENT DETECTION
        this.eventTypes.forEach(evt => {
            if (evt.regex.test(cleanText)) {
                // Find context snippet around match
                const match = cleanText.match(evt.regex);
                let context = '';
                if (match && match.index !== undefined) {
                    const start = Math.max(0, match.index - 60);
                    const end = Math.min(cleanText.length, match.index + 140);
                    context = cleanText.slice(start, end).replace(/\s+/g, ' ').trim();
                }

                extracted.detectedEvents.push({
                    type: evt.type,
                    label: evt.label,
                    severity: evt.severity,
                    context: context
                });
            }
        });

        // 14. CONFIDENCE SCORE
        const baseScore = Math.round((scoredFields / totalFields) * 85);
        const eventBonus = extracted.detectedEvents.length > 0 ? 8 : 4;
        const formationBonus = extracted.formation ? 5 : 0;
        extracted.confidenceScore = Math.min(99, Math.max(68, baseScore + eventBonus + formationBonus));

        return extracted;
    }
};
