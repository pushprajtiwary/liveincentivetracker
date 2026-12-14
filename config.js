// 1-5K Live Monthly Metrics Tracker Configuration
window.APP_CONFIG = {
  SPREADSHEET_ID: "11gX3aZIzRUSjXj6O7cPUaq50JOpEneh6xVfCv3s4D2M",
  ALLOWED_DOMAINS: ["shopdeck.com", "blitzscale.co"],
  // Optional: Add Google OAuth Client ID if sheet is restricted to @shopdeck.com / @blitzscale.co
  GOOGLE_CLIENT_ID: "",
  // Auto-refresh interval in milliseconds (default: 60 seconds)
  AUTO_REFRESH_MS: 60000,
  // Default reporting month (November 2026)
  DEFAULT_MONTH_KEY: "2026-11",
  TABS: {
    TARGET: "Target",
    MAIN_REFINED: "main sheet - refined",
    HITS_MOVED_TO_REVENUE: "Hits & Moved to Revenue",
    HIT_2_HANDOVER: "HIT 2 Handover",
    HIT2_ALT: "HIT2",
    NPS: "NPS",
    ARR_ACHIEVED: "ARR Achieved",
    SPEND_BY_LIVE: "SpendbyLive",
    ROASTER: "Roaster"
  },
  // Cohort-wise daily average ARR target (numeric, no currency symbols)
  COHORT_ARR_TARGETS: {
    M0: 1859,
    M1: 4035,
    M2: 4960,
    M3: 5824,
    M4: 6647,
    M5: 6971,
    M6: 7435
  },
  // Fallback for M7+ cohorts if encountered
  DEFAULT_HIGHER_COHORT_TARGET: 7435
};
