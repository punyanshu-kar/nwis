/**
 * NWIS V2.0 — Core Application Architecture
 * Global State, Routing, Firestore Sync, UI Interactions, and Algorithmic Pipelines
 */
window.NWIS_Pages = window.NWIS_Pages || {};

// Initialize Master State from Oil India Historical Datasets
const defaultWells = (window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.wells) || [
  { id: 'NHK-121', name: 'NHK-121', code: 'W007', field: 'Naharkatiya', status: 'drilling', currentDepth: 3465, targetDepth: 3465, formation: 'Tipam Sandstone', lat: 27.25705, lng: 95.32916, score: 92, scoreBadge: 'Good', scoreClass: 'badge-good' }
];

const defaultAlerts = (window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.alerts) || [];

window.NWIS = {
  activeWellId: 'NHK-121',
  radius: 15,
  wells: defaultWells,
  alerts: defaultAlerts,
  
  settings: {
    telemetryRate: 1,
    units: 'metric',
    audioAlert: true,
    mapTheme: 'osm',
    autoScan: true
  },
  
  formations: (window.OIL_INDIA_DATA && window.OIL_INDIA_DATA.formationsMaster) || [
    { name: 'Alluvium/Dihing', top: 0, bottom: 250, color: '#C4A882' },
    { name: 'Namsang', top: 250, bottom: 920, color: '#E8C872' },
    { name: 'Girujan Clay', top: 920, bottom: 1700, color: '#8B7355' },
    { name: 'Tipam Sandstone', top: 1700, bottom: 2250, color: '#DAA520' },
    { name: 'Bokabil/Surma', top: 2250, bottom: 2650, color: '#BDB76B' },
    { name: 'Barail Group', top: 2650, bottom: 3300, color: '#CD853F' },
    { name: 'Kopili', top: 3300, bottom: 3500, color: '#696969' },
    { name: 'Sylhet Limestone', top: 3500, bottom: 3800, color: '#B0C4DE' }
  ]
};

NWIS.utils = {
  formatNumber: function(n) {
    if (n === null || n === undefined || isNaN(n)) return '0';
    return Number(n).toLocaleString(undefined, { maximumFractionDigits: 1 });
  },

  formatDepth: function(m) {
    if (m === null || m === undefined || isNaN(m)) return '0 m';
    if (NWIS.settings.units === 'imperial') {
      return Math.round(Number(m) * 3.28084).toLocaleString() + ' ft';
    }
    return Math.round(Number(m)).toLocaleString() + ' m';
  },

  getStatusColor: function(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'drilling') return '#22C55E';
    if (s === 'completed') return '#4F7DF3';
    if (s === 'suspended') return '#F59E0B';
    return '#9CA3AF';
  },

  getSeverityBadge: function(severity) {
    const sev = String(severity || '').toLowerCase();
    const colors = {
      critical: { bg: '#FEE2E2', color: '#DC2626' },
      high: { bg: '#FFEDD5', color: '#EA580C' },
      medium: { bg: '#FEF3C7', color: '#D97706' },
      low: { bg: '#DBEAFE', color: '#2563EB' }
    };
    const c = colors[sev] || colors.low;
    return `<span class="badge" style="background:${c.bg};color:${c.color};padding:3px 8px;border-radius:12px;font-size:0.75rem;font-weight:600;text-transform:uppercase;">${sev}</span>`;
  },

  showToast: function(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:99999;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;max-width:calc(100vw - 32px);';
      document.body.appendChild(container);
    }

    // Keep at most 2 toasts visible so rapid actions never stack over the UI
    while (container.children.length >= 2) {
      container.firstElementChild.remove();
    }
    
    const toast = document.createElement('div');
    const colors = {
      info: { bg: '#FFFFFF', color: '#111827', border: '#4F7DF3', icon: 'info' },
      success: { bg: '#FFFFFF', color: '#111827', border: '#22C55E', icon: 'check-circle' },
      warning: { bg: '#FFFFFF', color: '#111827', border: '#F59E0B', icon: 'alert-triangle' },
      error: { bg: '#FFFFFF', color: '#111827', border: '#EF4444', icon: 'alert-circle' }
    };
    const c = colors[type] || colors.info;
    
    toast.style.cssText = `background:${c.bg};color:${c.color};border-left:4px solid ${c.border};border:1px solid #E5E7EB;border-left-width:4px;border-left-color:${c.border};padding:12px 18px;border-radius:8px;box-shadow:0 10px 25px rgba(0,0,0,0.1);font-family:Inter,sans-serif;font-size:0.875rem;font-weight:500;opacity:0;transform:translateY(12px);transition:all 0.3s cubic-bezier(0.16, 1, 0.3, 1);pointer-events:auto;display:flex;align-items:center;gap:10px;`;
    toast.innerHTML = `<span>${message}</span>`;
    
    container.appendChild(toast);
    requestAnimationFrame(() => {
      toast.style.opacity = '1';
      toast.style.transform = 'translateY(0)';
    });
    
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(12px)';
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  },

  getActiveWell: function() {
    return NWIS.wells.find(w => w.id === NWIS.activeWellId || w.name === NWIS.activeWellId) || NWIS.wells[0];
  }
};

const App = {
  init: function() {
    this.syncDatasets();
    this.loadSettings();
    this.cacheDOM();
    this.populateWellSelector();
    this.bindEvents();
    this.initRouter();
    this.updateNotificationBadge();
    
    if (window.lucide) {
      try { lucide.createIcons(); } catch(e) {}
    }
  },

  syncDatasets: function() {
    if (window.OIL_INDIA_DATA) {
      NWIS.wells = window.OIL_INDIA_DATA.wells || NWIS.wells;
      NWIS.alerts = window.OIL_INDIA_DATA.alerts || NWIS.alerts;
      NWIS.formations = window.OIL_INDIA_DATA.formationsMaster || NWIS.formations;

      // Filter out invalid/empty alerts (e.g. depth === 0 with no description or title)
      NWIS.alerts = NWIS.alerts.filter(a => a && (a.title || a.description || a.type) && (a.depth !== 0 || a.title));

      // Check stored acknowledgements from localStorage
      const storedAcks = JSON.parse(localStorage.getItem('nwis_acknowledged_alerts') || '{}');
      NWIS.alerts.forEach((a, idx) => {
        if (storedAcks[a.id] !== undefined) {
          a.acknowledged = storedAcks[a.id].acknowledged;
        } else {
          // By default: all high severity and first 12 alerts are UNACKNOWLEDGED active hazards
          if (a.severity === 'high' || a.severity === 'critical' || idx < 12) {
            a.acknowledged = false;
          } else {
            a.acknowledged = true;
          }
        }
      });
    }
  },

  cacheDOM: function() {
    this.sidebar = document.getElementById('sidebar');
    this.sidebarCollapseBtn = document.getElementById('sidebar-collapse-btn');
    this.pageContent = document.getElementById('page-content');
    
    // Check saved collapsed state
    const isCollapsed = localStorage.getItem('sidebar-collapsed') === 'true';
    if (this.sidebar) {
      this.sidebar.classList.toggle('collapsed', isCollapsed);
    }
    document.body.classList.toggle('sidebar-collapsed', isCollapsed);
    
    this.wellSelector = document.getElementById('active-well-select');
    this.bellBtn = document.getElementById('bell-btn');
    this.notifPanel = document.getElementById('notif-panel');
    this.markAllReadBtn = document.getElementById('mark-all-read');
    
    this.topbarSearchChunk = document.getElementById('topbar-search-chunk');
    this.topbarBreadcrumbChunk = document.getElementById('topbar-breadcrumb-chunk');
    this.topbarPageLabel = document.getElementById('topbar-page-label');
    this.createReportBtn = document.getElementById('create-report-btn');
  },

  populateWellSelector: function() {
    if (!this.wellSelector) return;
    this.wellSelector.innerHTML = NWIS.wells.map(w => {
      const isSelected = (w.id === NWIS.activeWellId || w.name === NWIS.activeWellId);
      const statusLabel = w.status === 'drilling' ? 'Drilling' : (w.status === 'suspended' ? 'Suspended' : 'Completed');
      return `<option value="${w.id || w.name}" ${isSelected ? 'selected' : ''}>${w.name} (${statusLabel})</option>`;
    }).join('');
  },

  loadSettings: function() {
    const saved = localStorage.getItem('nwis_settings');
    if (saved) {
      try {
        NWIS.settings = { ...NWIS.settings, ...JSON.parse(saved) };
      } catch (e) {}
    }
    
    const savedWell = localStorage.getItem('nwis_active_well');
    if (savedWell) {
      NWIS.activeWellId = savedWell;
    }
  },

  saveSettings: function() {
    localStorage.setItem('nwis_settings', JSON.stringify(NWIS.settings));
    if (window.NWIS_Firestore) {
      window.NWIS_Firestore.saveSettings(NWIS.settings);
    }
    NWIS.utils.showToast('System preferences saved and synchronized', 'success');
  },

  updateNotificationBadge: function() {
    const unackAlerts = NWIS.alerts.filter(a => !a.acknowledged);
    const unackCount = unackAlerts.length;
    const badge = document.querySelector('.notif-badge');
    if (badge) {
      badge.textContent = unackCount;
      badge.style.display = unackCount > 0 ? 'flex' : 'none';
    }
    const navBadge = document.querySelector('.nav-badge');
    if (navBadge) {
      navBadge.textContent = unackCount;
      if (unackCount > 0) {
        navBadge.classList.remove('hidden');
        navBadge.style.display = '';
      } else {
        navBadge.classList.add('hidden');
        navBadge.style.display = 'none';
      }
    }

    // Keep notification dropdown list synced with real unacknowledged alerts
    const notifList = document.querySelector('#notif-panel .notif-list');
    if (notifList) {
      if (unackCount === 0) {
        notifList.innerHTML = `
          <div class="notif-item" style="justify-content:center;padding:20px 14px;color:#6B7280;font-size:12.5px;">
            <span>All hazard alerts acknowledged</span>
          </div>
        `;
      } else {
        notifList.innerHTML = unackAlerts.slice(0, 4).map(a => {
          const sev = (a.severity || 'medium').toLowerCase();
          const title = a.title || a.name || (a.type ? a.type.replace(/_/g, ' ') : 'Drilling Alert');
          const well = a.wellName || a.wellId || 'Offset Well';
          const depth = a.depth ? ` at ${a.depth}m` : '';
          return `
            <div class="notif-item" style="cursor:pointer;" onclick="window.location.hash='#alerts'; document.getElementById('notif-panel')?.classList.add('hidden');">
              <span class="notif-dot ${sev}"></span>
              <div class="notif-content">
                <p><strong>${title}</strong> — ${well}${depth}</p>
                <span class="time">${a.formation || a.field || 'Active Watch'}</span>
              </div>
            </div>
          `;
        }).join('');
      }
    }
  },

  setActiveWell: function(wellId, opts = {}) {
    NWIS.activeWellId = wellId;
    try { localStorage.setItem('nwis_active_well', wellId); } catch(e) {}
    if (this.wellSelector) {
      this.wellSelector.value = wellId;
    }
    if (window.NWIS_ERTMAC && window.NWIS_ERTMAC.state) {
      window.NWIS_ERTMAC.state.wellId = wellId;
    }
    if (!opts.silent) {
      NWIS.utils.showToast(`Switched active well to ${wellId}`, 'info');
    }
  },

  bindEvents: function() {
    // 1. Firebase-Style Bottom Collapse Button
    if (this.sidebarCollapseBtn) {
      this.sidebarCollapseBtn.addEventListener('click', () => this.toggleSidebar());
    }
    const brandLogoBtn = document.getElementById('brand-logo-btn');
    if (brandLogoBtn) {
      brandLogoBtn.addEventListener('click', () => {
        if (this.sidebar && this.sidebar.classList.contains('collapsed')) {
          this.toggleSidebar();
        }
      });
    }

    // 2. Active Well Selector Change
    if (this.wellSelector) {
      this.wellSelector.addEventListener('change', (e) => {
        this.setActiveWell(e.target.value);
        this.route();
      });
    }

    // 3. Notification Dropdown Toggle
    if (this.bellBtn && this.notifPanel) {
      this.bellBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.notifPanel.classList.toggle('hidden');
      });

      document.addEventListener('click', (e) => {
        if (!this.notifPanel.contains(e.target) && e.target !== this.bellBtn) {
          this.notifPanel.classList.add('hidden');
        }
      });
    }

    // 4. Mark all read
    if (this.markAllReadBtn) {
      this.markAllReadBtn.addEventListener('click', (e) => {
        e.preventDefault();
        NWIS.alerts.forEach(a => {
          if (!a.acknowledged) {
            a.acknowledged = true;
            if (window.NWIS_Firestore) {
              window.NWIS_Firestore.acknowledgeAlert(a.id, 'Batch acknowledged by Control Room Operator');
            }
          }
        });
        this.updateNotificationBadge();
        NWIS.utils.showToast('All alerts marked as acknowledged', 'success');
        if (this.notifPanel) this.notifPanel.classList.add('hidden');
        this.route();
      });
    }

    // 5. Global Search Shortcut (Cmd/Ctrl + K)
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        const searchInput = document.getElementById('global-search');
        if (searchInput) searchInput.focus();
      }
    });

    const searchInput = document.getElementById('global-search');
    if (searchInput) {
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && searchInput.value.trim().length > 0) {
          window.location.hash = '#ask-search';
          setTimeout(() => {
            const pageSearch = document.getElementById('search-input');
            if (pageSearch) {
              pageSearch.value = searchInput.value.trim();
              const searchBtn = document.getElementById('search-btn');
              if (searchBtn) searchBtn.click();
            }
          }, 300);
        }
      });
    }

    // 6. Create Report Button
    const reportBtn = document.getElementById('create-report-btn');
    if (reportBtn) {
      reportBtn.addEventListener('click', () => {
        window.location.hash = '#documents';
      });
    }
  },

  toggleSidebar: function() {
    if (this.sidebar) {
      const isCollapsed = this.sidebar.classList.toggle('collapsed');
      document.body.classList.toggle('sidebar-collapsed', isCollapsed);
      try {
        localStorage.setItem('sidebar-collapsed', isCollapsed ? 'true' : 'false');
      } catch(e) {}

      if (this.sidebarCollapseBtn) {
        this.sidebarCollapseBtn.setAttribute('title', isCollapsed ? 'Expand sidebar' : 'Collapse sidebar');
        this.sidebarCollapseBtn.setAttribute('aria-label', isCollapsed ? 'Expand sidebar' : 'Collapse sidebar');
      }

      // Invalidate active Leaflet maps to adjust for the new canvas width
      setTimeout(() => {
        if (window.NWIS_Pages && window.NWIS_Pages.home && window.NWIS_Pages.home.map) {
          try { window.NWIS_Pages.home.map.invalidateSize(); } catch(e) {}
        }
        if (window.NWIS_Pages && window.NWIS_Pages.nearbyWells && window.NWIS_Pages.nearbyWells.map) {
          try { window.NWIS_Pages.nearbyWells.map.invalidateSize(); } catch(e) {}
        }
      }, 260);
    }
  },

  initRouter: function() {
    window.addEventListener('hashchange', () => this.route());
    this.route();
  },

  route: function() {
    const hash = window.location.hash.replace('#', '') || 'home';
    const pageMap = {
      'home': 'home',
      'live-well': 'liveWell',
      'alerts': 'alerts',
      'nearby-wells': 'nearbyWells',
      'well-comparison': 'wellComparison',
      'ask-search': 'askSearch',
      'well-planning': 'wellPlanning',
      'documents': 'documents'
    };
    
    const pageName = pageMap[hash] || 'home';

    // Toggle Search Chunk vs Breadcrumb Title Chunk
    // Search is ONLY shown on Home screen; other screens show the clean navigation breadcrumb
    const pageLabels = {
      'home': 'Dashboard',
      'live-well': 'Live Well Monitor',
      'alerts': 'Hazard & Risk Alerts',
      'nearby-wells': 'Nearby Wells Map',
      'well-comparison': 'Well Comparison & Offsets',
      'ask-search': 'Ask & Search Engine',
      'well-planning': 'Well Planning & Risk',
      'documents': 'Document Intelligence'
    };

    if (hash === 'home' || !hash) {
      if (this.topbarSearchChunk) this.topbarSearchChunk.style.display = 'flex';
      if (this.topbarBreadcrumbChunk) this.topbarBreadcrumbChunk.style.display = 'none';
      if (this.createReportBtn) this.createReportBtn.style.display = 'inline-flex';
    } else {
      if (this.topbarSearchChunk) this.topbarSearchChunk.style.display = 'none';
      if (this.topbarBreadcrumbChunk) {
        this.topbarBreadcrumbChunk.style.display = 'flex';
        if (this.topbarPageLabel) {
          this.topbarPageLabel.textContent = pageLabels[hash] || hash;
        }
      }
      if (this.createReportBtn) this.createReportBtn.style.display = 'none';
    }
    
    // Update sidebar navigation active links
    document.querySelectorAll('.nav-item').forEach(item => {
      const pageAttr = item.getAttribute('data-page');
      if (pageAttr === hash || (hash === 'home' && pageAttr === 'home')) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });

    // Clean up any active Leaflet maps & observers when navigating away
    if (pageName !== 'home' && window.NWIS_Pages && window.NWIS_Pages.home && typeof window.NWIS_Pages.home.cleanupMap === 'function') {
      window.NWIS_Pages.home.cleanupMap();
    }
    if (pageName !== 'nearbyWells' && window.NWIS_Pages && window.NWIS_Pages.nearbyWells && typeof window.NWIS_Pages.nearbyWells.cleanupMap === 'function') {
      window.NWIS_Pages.nearbyWells.cleanupMap();
    }

    // Render container with smooth fade transition
    if (this.pageContent) {
      this.pageContent.style.opacity = '0';
      setTimeout(() => {
        if (window.NWIS_Pages && window.NWIS_Pages[pageName] && typeof window.NWIS_Pages[pageName].render === 'function') {
          window.NWIS_Pages[pageName].render(this.pageContent);
        } else {
          this.pageContent.innerHTML = `
            <div style="padding:40px;text-align:center;color:#6B7280;">
              <h2>Loading ${pageName}...</h2>
            </div>
          `;
        }
        
        if (window.lucide) {
          try { lucide.createIcons(); } catch(e) {}
        }
        this.pageContent.style.opacity = '1';
      }, 150);
    }
  }
};

window.App = App;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function() {
    App.init();
  });
} else {
  App.init();
}

