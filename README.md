<div align="center">

<img src="assets/logo.svg" alt="NWIS Logo" width="56" height="56" />

# NWIS — Nearby Well Intelligence System

**Real-time drilling telemetry, offset-well GIS intelligence, and hazard look-ahead analytics for Upper Assam oilfields.**

**[Live Demo → nwis-121.web.app](https://nwis-121.web.app/)**

[![Live Demo](https://img.shields.io/badge/Live_Demo-nwis--121.web.app-2563EB?style=flat-square&logo=firebase&logoColor=white)](https://nwis-121.web.app/)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Leaflet](https://img.shields.io/badge/Leaflet-1.9.4-199900?style=flat-square&logo=leaflet&logoColor=white)
![Chart.js](https://img.shields.io/badge/Chart.js-Enabled-FF6384?style=flat-square&logo=chartdotjs&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Optional_Sync-FFCA28?style=flat-square&logo=firebase&logoColor=black)
![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)

</div>

---

## Overview

**NWIS (Nearby Well Intelligence System)** is a zero-build, browser-based drilling intelligence dashboard designed for offset-well analysis across the **Naharkatia**, **Moran**, and **Hapjan** fields in Upper Assam. It combines interactive GIS mapping, simulated eRTMAC live telemetry with look-ahead hazard alarms, stratigraphic correlation, client-side document extraction (PDF/DOCX/OCR), and pre-spud well planning.

All core libraries are bundled locally under `js/libs/` for instant loading, and **Firebase Firestore sync is completely optional** — out of the box, NWIS runs smoothly in local/offline mode using the bundled dataset and browser `localStorage`.

![NWIS Nearby Wells GIS Map Preview](docs/preview.png)

---

## Key Features

| Module | Route | Capabilities |
| :--- | :--- | :--- |
| **Dashboard** | `#home` | Executive KPIs (active rigs, measured bit depth, hazard surveillance rings), interactive field GIS map with field filters and 5 km buffer, live well switcher. |
| **Live Well Monitor** | `#live-well` | Simulated eRTMAC WITSML telemetry stream (ROP, WOB, RPM, torque, SPP, mud weight, ECD, gas, flow), borehole strata column, ±150 m look-ahead corridor matching, and 20 m / 10 m audio-visual hazard alarms. |
| **Alerts & Hazards** | `#alerts` | Multi-criteria severity filtering, live keyword search, engineering mitigation & offset lessons learned, operator acknowledgement syncing. |
| **Nearby Wells Map** | `#nearby-wells` | Interactive Leaflet GIS map with **Open Map**, **Satellite Map** (with toggleable town/boundary labels), and **Terrain** layers, automatic tile-provider fallback, geodesic proximity slider (2–50 km), deterministic hazard incident overlay, and auto-resizing canvas. |
| **Well Comparison** | `#well-comparison` | Side-by-side stratigraphic formation columns (0–4,000 m scale with TD and incident depth markers), grouped hazard frequency chart, and technical specification matrix. |
| **Ask & Search** | `#ask-search` | Instant keyword and relevance-ranked search across WCR completion narratives, DDR logs, and institutional lessons learned. |
| **Documents** | `#documents` | Client-side ingestion & NLP entity extraction for Daily Drilling Reports (DDR) and Well Completion Reports (WCR) using bundled `JSZip`, `PDF.js`, and `Tesseract.js`. |
| **Well Planning** | `#well-planning` | Pre-spud proposal builder with anti-collision proximity check, reservoir depletion warnings, IDW stratigraphy interpolation, and recommended casing & mud programs. |

---

## Dataset Summary

Bundled in [`js/data/oilIndiaData.js`](js/data/oilIndiaData.js):

- **20** wells across **3** Upper Assam fields (*Naharkatia*, *Moran*, *Hapjan*) — `3` drilling, `16` completed, `1` suspended
- **84** historical drilling events & alerts (mud loss, stuck pipe, gas kick, overpressure, bit wear/trip, instability)
- **8** master stratigraphic horizons (*Alluvium/Dihing*, *Namsang*, *Girujan Clay*, *Tipam Sandstone*, *Bokabil/Surma*, *Barail Group*, *Kopili*, *Sylhet Limestone*)

---

## Architecture

```mermaid
flowchart LR
  UI["SPA Shell (index.html + js/app.js)"] --> Pages["8 Page Modules (js/pages/*)"]
  Pages --> Engines["Client Engines (js/algorithms/*)"]
  Pages --> Data["Bundled Dataset (oilIndiaData.js)"]
  Pages --> Libs["Local Libs (Leaflet, Chart.js, PDF.js, JSZip, Tesseract, Lucide)"]
  UI --> Store["State + localStorage"]
  Store <--> FB["Optional Firebase Firestore (firestoreService.js)"]
```

---

## Project Structure

```text
nwis/
├── index.html                  # App shell, sidebar, topbar & script loader
├── firestore.rules             # Firestore security rules (for optional cloud sync)
├── assets/
│   └── logo.svg                # Application mark
├── css/
│   ├── leaflet.css             # Local Leaflet stylesheet
│   └── styles.css              # Design tokens, frosted-glass layout & components
├── docs/
│   └── preview.png             # README preview screenshot
├── js/
│   ├── app.js                  # Hash router, global state, well switcher & toasts
│   ├── algorithms/
│   │   ├── ertmacSimulator.js  # Real-time drilling & anomaly simulator
│   │   ├── nlpEngine.js        # DDR/WCR entity extraction
│   │   ├── planningEngine.js   # Anti-collision & IDW stratigraphy interpolation
│   │   ├── riskEngine.js       # Hazard risk scoring
│   │   ├── searchEngine.js     # Ranked intelligence search
│   │   └── spatialEngine.js    # Haversine distance & look-ahead corridor scan
│   ├── data/
│   │   └── oilIndiaData.js     # Bundled 20-well Upper Assam dataset
│   ├── firebase/
│   │   ├── config.example.js   # Safe Firebase config template (no real keys)
│   │   └── firestoreService.js # Optional Firestore sync with localStorage fallback
│   ├── libs/                   # Vendored local JS libraries (no CDN build step)
│   └── pages/                  # View modules for all 8 routes
├── LICENSE
└── README.md
```

---

## Getting Started

No build step or package installation is required. Serve the project with any static HTTP server:

```bash
# 1. Clone the repository
git clone https://github.com/punyanshu-kar/nwis.git
cd nwis

# 2. Start a local static server (pick any one)
npx --yes serve -l 3000 .
# or with Python:
python -m http.server 3000
```

Then open **http://localhost:3000** in your browser.

---

## Optional Firebase Setup (API Keys Stay Hidden)

No API keys or Firebase credentials are committed to this repository. By default, NWIS runs cleanly in **local/offline mode** using `localStorage`.

To enable live multi-operator Cloud Firestore synchronization:

1. Copy the template config file:
   ```bash
   cp js/firebase/config.example.js js/firebase/config.js
   ```
2. Fill in your own Firebase Web App credentials in `js/firebase/config.js`:
   ```js
   window.NWIS_FIREBASE_CONFIG = {
     apiKey: 'YOUR_FIREBASE_API_KEY',
     authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
     projectId: 'YOUR_PROJECT_ID',
     storageBucket: 'YOUR_PROJECT_ID.firebasestorage.app',
     messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
     appId: 'YOUR_FIREBASE_APP_ID',
     measurementId: 'YOUR_MEASUREMENT_ID'
   };
   ```
3. `js/firebase/config.js` is listed in `.gitignore`, so your credentials remain strictly local and are never pushed to GitHub.
4. Deploy [`firestore.rules`](firestore.rules) to your Firebase project and enable **Anonymous Auth** if you want authenticated client sessions.

> **Security Tip:** If you host a Firebase web app publicly, always configure **HTTP referrer restrictions** on the Web API key in Google Cloud Console and enforce access control through `firestore.rules`.

---

## Map Tile Fallback

The GIS views automatically adapt to network or hosting environments:

- **HTTP / HTTPS:** OpenStreetMap → Esri `World_Street_Map` fallback → Esri `World_Topo_Map` fallback
- **Satellite:** Esri `World_Imagery` + toggleable `World_Boundaries_and_Places` reference overlay
- **Local `file://`:** Automatically switches to Esri `World_Street_Map` (since OpenStreetMap blocks requests with empty referers)

---

## License

Released under the [MIT License](LICENSE).
