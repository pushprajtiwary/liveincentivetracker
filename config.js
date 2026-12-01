// ShopDeck Live Incentive Tracker Configuration
window.APP_CONFIG = {
  SPREADSHEET_ID: "11gX3aZIzRUSjXj6O7cPUaq50JOpEneh6xVfCv3s4D2M",
  SHEET_URL: "https://docs.google.com/spreadsheets/d/11gX3aZIzRUSjXj6O7cPUaq50JOpEneh6xVfCv3s4D2M/edit",
  ALLOWED_DOMAINS: ["shopdeck.com", "blitzscale.co"],
  // Optional: Add Google OAuth Client ID if sheet is restricted to @shopdeck.com / @blitzscale.co
  GOOGLE_CLIENT_ID: "",
  // Auto-refresh interval in milliseconds (default: 60 seconds)
  AUTO_REFRESH_MS: 60000,
  TABS: {
    TARGET: "Target",
    MAIN_REFINED: "main sheet - refined",
    HIT_2_HANDOVER: "HIT 2 Handover",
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
  // Fallback for M7+ cohorts if encountered in Hit in progress
  DEFAULT_HIGHER_COHORT_TARGET: 7435
};
