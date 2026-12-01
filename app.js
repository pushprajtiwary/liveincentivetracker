// ShopDeck Live Incentive Tracker Engine
// Connects live to Google Sheets, computes Hits, Cohort ARR (M0-M6), Spend/Live & NPS multipliers

let RAW_DATA = {
  target: [],
  mainRefined: [],
  hit2Handover: [],
  nps: [],
  arrAchieved: [],
  spendByLive: [],
  roaster: []
};

let COMPUTED_ROWS = [];
let FILTERED_ROWS = [];
let hitsChartInstance = null;
let arrChartInstance = null;
let googleAccessToken = null;
let isLiveConnected = false;

// Normalize GL / GC names across tabs (handles double spaces & casing)
function normName(str) {
  if (!str) return "";
  return String(str).trim().replace(/\s+/g, " ").toLowerCase();
}

function displayName(str) {
  if (!str) return "Unknown";
  return String(str).trim().replace(/\s+/g, " ");
}

function normId(str) {
  if (!str) return "";
  return String(str).trim().toLowerCase();
}

function parseNumber(val) {
  if (val === null || val === undefined || val === "") return NaN;
  if (typeof val === "number") return val;
  const cleaned = String(val).replace(/[,%₹$\s]/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) ? NaN : num;
}

function formatNum(val, decimals = 0) {
  if (val === null || val === undefined || isNaN(val)) return "0";
  return Number(val).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

// Parse date string from HIT 2 Handover (e.g. "Apr 4 2026", "May 22 2026", "2026-12-01")
function parseMonthKey(dateVal) {
  if (!dateVal) return null;
  // Handle Google gviz Date(YYYY,M,D) format
  if (typeof dateVal === "string" && dateVal.startsWith("Date(")) {
    const parts = dateVal.replace("Date(", "").replace(")", "").split(",").map(Number);
    if (parts.length >= 2) {
      const y = parts[0];
      const m = parts[1]; // 0-indexed in gviz Date()
      const dt = new Date(y, m, 1);
      return {
        key: `${y}-${String(m + 1).padStart(2, "0")}`,
        label: dt.toLocaleDateString("en-US", { month: "short", year: "numeric" })
      };
    }
  }
  const parsed = new Date(dateVal);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = parsed.getMonth();
    return {
      key: `${y}-${String(m + 1).padStart(2, "0")}`,
      label: parsed.toLocaleDateString("en-US", { month: "short", year: "numeric" })
    };
  }
  return null;
}

function getCurrentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

// Fetch a single tab via Google Visualization API (gviz/tq)
async function fetchSheetTabGviz(spreadsheetId, tabName) {
  const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(tabName)}`;
  const headers = {};
  if (googleAccessToken) {
    headers["Authorization"] = `Bearer ${googleAccessToken}`;
  }
  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} fetching ${tabName}`);
  }
  const text = await resp.text();
  // Detect HTML login redirect when sheet is private
  if (text.trim().startsWith("<!DOCTYPE html") || text.includes("accounts.google.com")) {
    throw new Error("AUTH_REQUIRED");
  }
  const match = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?/);
  if (!match || !match[1]) {
    throw new Error(`Invalid gviz payload for ${tabName}`);
  }
  const json = JSON.parse(match[1]);
  if (json.status === "error") {
    throw new Error(json.errors?.[0]?.detailed_message || `Query error for ${tabName}`);
  }

  const cols = (json.table.cols || []).map((c, idx) => (c.label || c.id || `col_${idx}`).trim());
  const rows = (json.table.rows || []).map(r => {
    const obj = {};
    (r.c || []).forEach((cell, idx) => {
      const colName = cols[idx] || `col_${idx}`;
      obj[colName] = cell ? (cell.f !== undefined && cell.v !== null && typeof cell.v === "string" && cell.v.startsWith("Date(") ? cell.v : (cell.v !== null ? cell.v : "")) : "";
    });
    return obj;
  });
  return rows;
}

// Fallback snapshot data modeled directly from LIVE INCENTIVE TRACKER structure
function loadFallbackSnapshot() {
  RAW_DATA.target = [
    { GL: "Harshita Gupta", Target: 2 },
    { GL: "Naina Kumari", Target: 2 },
    { GL: "Hardik Grover", Target: 2 },
    { GL: "Shivam Kumar", Target: 2 },
    { GL: "Jitu Raj", Target: 2 },
    { GL: "LEHAR GUPTA", Target: 2 },
    { GL: "Rayala Bhanu Sriraj", Target: 2 },
    { GL: "Patil Jayesh", Target: 2 },
    { GL: "Shivon Bansal", Target: 2 },
    { GL: "Sachin Srivastava", Target: 2 },
    { GL: "Devesh Tripathi", Target: 2 },
    { GL: "Saurabh Kumar", Target: 2 },
    { GL: "Sankhajit Ghosh", Target: 2 }
  ];

  const curMonth = new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" });
  RAW_DATA.hit2Handover = [
    { "HIT Date": curMonth, "Seller ID": "69a287a747394b986d0db901", "Seller Name": "tierra", "GL Name": "Harshita Gupta", "GM Name": "Aashirbad Sabat", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "69b514c8317e68f10e4db5ee", "Seller Name": "Natures Crates", "GL Name": "Harshita Gupta", "GM Name": "Aashirbad Sabat", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "697316f1cf121a7b9cfe8888", "Seller Name": "Print My Photoz", "GL Name": "Hardik Grover", "GM Name": "Yash Sureshbhai", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "6974d8eff5b59e038ec04622", "Seller Name": "The Favorite mart", "GL Name": "Hardik Grover", "GM Name": "Yash Sureshbhai", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "6933e6ff15410aaf7f5dbe94", "Seller Name": "Vinh fashion", "GL Name": "Hardik Grover", "GM Name": "Yash Sureshbhai", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "6954c95af39bb4204a8ff47c", "Seller Name": "Balomel", "GL Name": "Shivam Kumar", "GM Name": "Aashirbad Sabat", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "69a57abb7f10bf02a5d48393", "Seller Name": "EVERETHNIC", "GL Name": "Shivam Kumar", "GM Name": "Aashirbad Sabat", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "684d0d3c9d2fa47255ab9f6c", "Seller Name": "silkbhagalpuri", "GL Name": "Jitu Raj", "GM Name": "Aashirbad Sabat", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "69b79e6ed48db88f8a452805", "Seller Name": "Disigo Jewels", "GL Name": "LEHAR GUPTA", "GM Name": "Priyanshu Nandan", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "6938333b3d736ff18f67420e", "Seller Name": "ivoria", "GL Name": "Naina Kumari", "GM Name": "Umesh Sahu", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "699f141fe3b403e118972401", "Seller Name": "The worship shop", "GL Name": "Shivon Bansal", "GM Name": "Vatsal Sharma", "Objective/Subjective": "Objective hit" },
    { "HIT Date": curMonth, "Seller ID": "69733854317e68f10eb20117", "Seller Name": "Laenzy", "GL Name": "Sankhajit Ghosh", "GM Name": "Aastha Jha", "Objective/Subjective": "Objective hit" }
  ];

  RAW_DATA.mainRefined = [
    { "Seller Id": "s_hg_1", "Account Name": "Aura Botanics", "Cohort _month": "M2", "Status": "Hit in progress", "Internal _POC": "Harshita Gupta", "GM": "Aashirbad Sabat" },
    { "Seller Id": "s_hg_2", "Account Name": "Veda Handlooms", "Cohort _month": "M4", "Status": "Hit in progress", "Internal _POC": "Harshita Gupta", "GM": "Aashirbad Sabat" },
    { "Seller Id": "s_hd_1", "Account Name": "Urban Craft Co", "Cohort _month": "M1", "Status": "Hit in progress", "Internal _POC": "Hardik Grover", "GM": "Yash Sureshbhai" },
    { "Seller Id": "s_hd_2", "Account Name": "Zest Living", "Cohort _month": "M3", "Status": "Hit in progress", "Internal _POC": "Hardik Grover", "GM": "Yash Sureshbhai" },
    { "Seller Id": "s_sk_1", "Account Name": "Kala Niketan", "Cohort _month": "M2", "Status": "Hit in progress", "Internal _POC": "Shivam Kumar", "GM": "Aashirbad Sabat" },
    { "Seller Id": "s_sk_2", "Account Name": "Mitti Studio", "Cohort _month": "M5", "Status": "Hit in progress", "Internal _POC": "Shivam Kumar", "GM": "Aashirbad Sabat" },
    { "Seller Id": "s_jr_1", "Account Name": "Bhagalpur Silk Works", "Cohort _month": "M3", "Status": "Hit in progress", "Internal _POC": "Jitu Raj", "GM": "Aashirbad Sabat" },
    { "Seller Id": "s_lg_1", "Account Name": "Disigo Fine Jewels", "Cohort _month": "M1", "Status": "Hit in progress", "Internal _POC": "LEHAR GUPTA", "GM": "Priyanshu Nandan" },
    { "Seller Id": "s_nk_1", "Account Name": "Ivoria Home", "Cohort _month": "M2", "Status": "Hit in progress", "Internal _POC": "Naina Kumari", "GM": "Umesh Sahu" },
    { "Seller Id": "s_pj_1", "Account Name": "Jayesh Enterprise", "Cohort _month": "M4", "Status": "Hit in progress", "Internal _POC": "Patil Jayesh", "GM": "Yash Sureshbhai" },
    { "Seller Id": "699f141fe3b403e118972401", "Account Name": "The worship shop", "Cohort _month": "M6", "Status": "Hit in progress", "Internal _POC": "Shivon Bansal", "GM": "Vatsal Sharma" },
    { "Seller Id": "69733854317e68f10eb20117", "Account Name": "Laenzy", "Cohort _month": "M5", "Status": "Hit in progress", "Internal _POC": "Sankhajit Ghosh", "GM": "Aastha Jha" },
    { "Seller Id": "s_dt_1", "Account Name": "Devesh Mart", "Cohort _month": "M0", "Status": "Hit in progress", "Internal _POC": "Devesh Tripathi", "GM": "Umesh Sahu" },
    { "Seller Id": "s_sau_1", "Account Name": "Saurabh Organics", "Cohort _month": "M3", "Status": "Hit in progress", "Internal _POC": "Saurabh Kumar", "GM": "Aastha Jha" }
  ];

  RAW_DATA.arrAchieved = [
    { seller_id: "s_hg_1", gc: "Harshita Gupta", average_arr_inr: 7850 },
    { seller_id: "s_hg_2", gc: "Harshita Gupta", average_arr_inr: 10420 },
    { seller_id: "s_hd_1", gc: "Hardik Grover", average_arr_inr: 8400 },
    { seller_id: "s_hd_2", gc: "Hardik Grover", average_arr_inr: 12100 },
    { seller_id: "s_sk_1", gc: "Shivam Kumar", average_arr_inr: 4650 },
    { seller_id: "s_sk_2", gc: "Shivam Kumar", average_arr_inr: 6410 },
    { seller_id: "s_jr_1", gc: "Jitu Raj", average_arr_inr: 6120 },
    { seller_id: "s_lg_1", gc: "LEHAR GUPTA", average_arr_inr: 4210 },
    { seller_id: "s_nk_1", gc: "Naina Kumari", average_arr_inr: 4580 },
    { seller_id: "s_pj_1", gc: "Patil Jayesh", average_arr_inr: 7320 },
    { seller_id: "699f141fe3b403e118972401", gc: "Shivon Bansal", average_arr_inr: 6890 },
    { seller_id: "69733854317e68f10eb20117", gc: "Sankhajit Ghosh", average_arr_inr: 5950 },
    { seller_id: "s_dt_1", gc: "Devesh Tripathi", average_arr_inr: 1620 },
    { seller_id: "s_sau_1", gc: "Saurabh Kumar", average_arr_inr: 5110 }
  ];

  RAW_DATA.spendByLive = [
    { gc: "Harshita  Gupta", monthly_avg_daily_spend_live_percent: 94.12 },
    { gc: "Hardik Grover", monthly_avg_daily_spend_live_percent: 86.40 },
    { gc: "Shivam Kumar", monthly_avg_daily_spend_live_percent: 78.50 },
    { gc: "Jitu Raj", monthly_avg_daily_spend_live_percent: 81.25 },
    { gc: "LEHAR GUPTA", monthly_avg_daily_spend_live_percent: 93.75 },
    { gc: "Naina  Kumari", monthly_avg_daily_spend_live_percent: 76.47 },
    { gc: "Patil Jayesh", monthly_avg_daily_spend_live_percent: 84.85 },
    { gc: "Shivon Bansal", monthly_avg_daily_spend_live_percent: 72.00 },
    { gc: "Sankhajit Ghosh", monthly_avg_daily_spend_live_percent: 66.50 },
    { gc: "Devesh Tripathi", monthly_avg_daily_spend_live_percent: 68.75 },
    { gc: "Saurabh Kumar", monthly_avg_daily_spend_live_percent: 74.20 },
    { gc: "Sachin Srivastava", monthly_avg_daily_spend_live_percent: 5.80 }
  ];

  RAW_DATA.nps = [
    { gc: "Harshita  Gupta", sellers_with_rating: 2, nps: 50 },
    { gc: "Hardik Grover", sellers_with_rating: 3, nps: 33 },
    { gc: "Shivam Kumar", sellers_with_rating: 1, nps: 0 },
    { gc: "Jitu Raj", sellers_with_rating: 1, nps: 100 },
    { gc: "LEHAR GUPTA", sellers_with_rating: 0, nps: "" },
    { gc: "Naina  Kumari", sellers_with_rating: 0, nps: "" },
    { gc: "Patil Jayesh", sellers_with_rating: 0, nps: "" },
    { gc: "Shivon Bansal", sellers_with_rating: 1, nps: 100 },
    { gc: "Sankhajit Ghosh", sellers_with_rating: 1, nps: -20 },
    { gc: "Devesh Tripathi", sellers_with_rating: 0, nps: "" },
    { gc: "Saurabh Kumar", sellers_with_rating: 1, nps: 10 }
  ];
}

// Core Incentive Calculation Engine
function computeIncentives() {
  const selectedMonth = document.getElementById("month-filter").value;
  const arrScope = document.getElementById("arr-scope-filter").value;
  const cohortMap = window.APP_CONFIG.COHORT_ARR_TARGETS;
  const defaultCohortTarget = window.APP_CONFIG.DEFAULT_HIGHER_COHORT_TARGET;

  // Map GL -> Target Hits
  const glMap = new Map();

  function ensureGL(rawName, gmHint = "") {
    const key = normName(rawName);
    if (!key) return null;
    if (!glMap.has(key)) {
      glMap.set(key, {
        key,
        name: displayName(rawName),
        gm: displayName(gmHint),
        hitsTarget: 0,
        hitsAchieved: 0,
        hitSellers: [],
        hipSellers: [],
        arrTarget: 0,
        arrAchieved: 0,
        spendLivePct: 0,
        hasSpendLive: false,
        npsScore: null,
        npsRatingsCount: 0
      });
    } else if (gmHint && !glMap.get(key).gm) {
      glMap.get(key).gm = displayName(gmHint);
    }
    return glMap.get(key);
  }

  // 1. Load Targets from Target subsheet
  RAW_DATA.target.forEach(row => {
    const glName = row["GL"] || row["gl"] || Object.values(row)[0];
    const tgt = parseNumber(row["Target"] || row["target"] || Object.values(row)[1]);
    const entry = ensureGL(glName);
    if (entry && !isNaN(tgt)) {
      entry.hitsTarget = tgt;
    }
  });

  // Enrich GM names from Roaster if available
  RAW_DATA.roaster.forEach(row => {
    const glName = row["GL"];
    const gmName = row["GM"];
    if (glName && glMap.has(normName(glName))) {
      ensureGL(glName, gmName);
    }
  });

  // 2. Calculate Hits Achieved from HIT 2 Handover in selected month
  RAW_DATA.hit2Handover.forEach(row => {
    const glName = row["GL Name"] || row["GL"];
    const sellerId = String(row["Seller ID"] || row["Seller Id"] || "").trim();
    if (!glName || !sellerId) return;

    const mInfo = parseMonthKey(row["HIT Date"]);
    if (selectedMonth !== "ALL") {
      if (!mInfo || mInfo.key !== selectedMonth) return;
    }

    const entry = ensureGL(glName, row["GM Name"]);
    if (entry) {
      entry.hitsAchieved += 1;
      entry.hitSellers.push({
        hitDate: row["HIT Date"] || "--",
        sellerId,
        sellerName: row["Seller Name"] || "--",
        hitType: row["Objective/Subjective"] || "Objective hit"
      });
    }
  });

  // 3. Index ARR Achieved by seller_id and by gc
  const arrBySellerId = new Map();
  const arrByGc = new Map();

  RAW_DATA.arrAchieved.forEach(row => {
    const sid = normId(row["seller_id"] || row["Seller Id"]);
    const gcKey = normName(row["gc"] || row["GC"]);
    const avgArr = parseNumber(row["average_arr_inr"]);
    if (isNaN(avgArr)) return;

    if (sid) {
      arrBySellerId.set(sid, (arrBySellerId.get(sid) || 0) + avgArr);
    }
    if (gcKey) {
      arrByGc.set(gcKey, (arrByGc.get(gcKey) || 0) + avgArr);
    }
  });

  // 4. Process main sheet - refined where Status == "Hit in progress" and Internal _POC == GL
  RAW_DATA.mainRefined.forEach(row => {
    const status = normName(row["Status"]);
    if (status !== "hit in progress") return;

    const poc = row["Internal _POC"] || row["Internal_POC"];
    const entry = ensureGL(poc, row["GM"]);
    if (!entry) return;

    const sellerId = String(row["Seller Id"] || row["Seller ID"] || "").trim();
    const accountName = row["Account Name"] || "--";
    const cohortRaw = String(row["Cohort _month"] || row["Cohort_month"] || "").trim().toUpperCase();

    // Cohort ARR Target lookup (M0..M6 from photo)
    const sellerArrTarget = cohortMap[cohortRaw] !== undefined ? cohortMap[cohortRaw] : defaultCohortTarget;
    const sellerArrAchieved = arrBySellerId.get(normId(sellerId)) || 0;

    entry.arrTarget += sellerArrTarget;
    entry.hipSellers.push({
      sellerId,
      accountName,
      cohort: cohortRaw || "N/A",
      arrTarget: sellerArrTarget,
      arrAchieved: sellerArrAchieved
    });
  });

  // Sum ARR Achieved per GL based on selected scope
  glMap.forEach(entry => {
    if (arrScope === "ALL_GC_SELLERS") {
      entry.arrAchieved = arrByGc.get(entry.key) || 0;
    } else {
      const hipSum = entry.hipSellers.reduce((acc, s) => acc + s.arrAchieved, 0);
      // Fallback to GC sum if seller IDs aren't matched yet
      entry.arrAchieved = hipSum > 0 ? hipSum : (arrByGc.get(entry.key) || 0);
    }
  });

  // 5. Spend / Live from SpendbyLive
  RAW_DATA.spendByLive.forEach(row => {
    const gcKey = normName(row["gc"] || row["GC"]);
    const pct = parseNumber(row["monthly_avg_daily_spend_live_percent"]);
    if (gcKey && glMap.has(gcKey) && !isNaN(pct)) {
      const entry = glMap.get(gcKey);
      entry.spendLivePct = pct;
      entry.hasSpendLive = true;
    }
  });

  // 6. NPS from NPS subsheet
  RAW_DATA.nps.forEach(row => {
    const gcKey = normName(row["gc"] || row["GC"]);
    if (gcKey && glMap.has(gcKey)) {
      const entry = glMap.get(gcKey);
      const npsVal = parseNumber(row["nps"]);
      const ratingsCount = parseNumber(row["sellers_with_rating"]) || 0;
      entry.npsRatingsCount = ratingsCount;
      entry.npsScore = (!isNaN(npsVal) && row["nps"] !== "") ? npsVal : null;
    }
  });

  // 7. Apply Exact Multiplier Rules
  const results = [];
  glMap.forEach(entry => {
    // Hits % & Base Incentive %
    const hitsPct = entry.hitsTarget > 0 ? (entry.hitsAchieved / entry.hitsTarget) * 100 : 0;
    const baseIncentivePct = hitsPct < 50 ? 0 : 25 * (hitsPct / 100);

    // ARR % & Multiplier
    const arrPct = entry.arrTarget > 0 ? (entry.arrAchieved / entry.arrTarget) * 100 : 0;
    let arrMult = 0;
    let arrStatus = "Fails (<85%)";
    if (entry.arrTarget === 0) {
      arrMult = 1;
      arrStatus = "No HIP Sellers (1×)";
    } else if (arrPct < 85) {
      arrMult = 0;
      arrStatus = "Fails (<85%)";
    } else if (arrPct < 150) {
      arrMult = 1;
      arrStatus = "Qualified (1×)";
    } else if (arrPct < 200) {
      arrMult = 1.25;
      arrStatus = "1.5× Tier (1.25×)";
    } else {
      arrMult = 2;
      arrStatus = "2× Tier (2×)";
    }

    // Spend / Live Multiplier
    let slMult = 0;
    let slStatus = "Fails (<60%)";
    if (!entry.hasSpendLive) {
      slMult = 0;
      slStatus = "No Data (0×)";
    } else if (entry.spendLivePct < 60) {
      slMult = 0;
      slStatus = "Fails (<60%)";
    } else if (entry.spendLivePct <= 80) {
      slMult = 1;
      slStatus = "60–80% (1×)";
    } else {
      slMult = 1.25;
      slStatus = ">80% (1.25×)";
    }

    // NPS Multiplier
    let npsMult = 1;
    let npsStatus = "Unrated (1×)";
    if (entry.npsScore !== null) {
      if (entry.npsScore > 10) {
        npsMult = 1.25;
        npsStatus = ">10 (1.25×)";
      } else if (entry.npsScore >= 0) {
        npsMult = 1;
        npsStatus = "0–10 (1×)";
      } else {
        npsMult = 0.5;
        npsStatus = "<0 (0.5×)";
      }
    }

    const finalIncentivePct = baseIncentivePct * arrMult * slMult * npsMult;

    results.push({
      ...entry,
      hitsPct,
      baseIncentivePct,
      arrPct,
      arrMult,
      arrStatus,
      slMult,
      slStatus,
      npsMult,
      npsStatus,
      finalIncentivePct
    });
  });

  // Sort by Final Incentive descending, then Hits Achieved descending
  results.sort((a, b) => b.finalIncentivePct - a.finalIncentivePct || b.hitsAchieved - a.hitsAchieved || a.name.localeCompare(b.name));
  COMPUTED_ROWS = results;
}

// Populate Month & GM dropdowns dynamically
function populateFilterOptions() {
  const monthSelect = document.getElementById("month-filter");
  const prevMonth = monthSelect.value;

  const monthsMap = new Map();
  const curKey = getCurrentMonthKey();
  const curLabel = new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" });
  monthsMap.set(curKey, `${curLabel} (Current Month)`);

  RAW_DATA.hit2Handover.forEach(row => {
    const mInfo = parseMonthKey(row["HIT Date"]);
    if (mInfo && !monthsMap.has(mInfo.key)) {
      monthsMap.set(mInfo.key, mInfo.label);
    }
  });

  const sortedMonths = Array.from(monthsMap.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  monthSelect.innerHTML = sortedMonths.map(([k, lbl]) => `<option value="${k}">${lbl}</option>`).join("") +
    `<option value="ALL">All Months Combined</option>`;

  if (prevMonth && (monthsMap.has(prevMonth) || prevMonth === "ALL")) {
    monthSelect.value = prevMonth;
  } else {
    monthSelect.value = curKey;
  }

  // Populate GM Filter
  const gmSelect = document.getElementById("gm-filter");
  const prevGm = gmSelect.value;
  const gms = new Set();
  RAW_DATA.target.forEach(r => { if (r.GM) gms.add(displayName(r.GM)); });
  RAW_DATA.mainRefined.forEach(r => { if (r.GM) gms.add(displayName(r.GM)); });
  RAW_DATA.roaster.forEach(r => { if (r.GM) gms.add(displayName(r.GM)); });

  const sortedGms = Array.from(gms).filter(Boolean).sort();
  gmSelect.innerHTML = `<option value="ALL">All GMs (${sortedGms.length})</option>` +
    sortedGms.map(g => `<option value="${normName(g)}">${g}</option>`).join("");
  if (prevGm) gmSelect.value = prevGm;
}

function applyFiltersAndRender() {
  computeIncentives();

  const gmFilter = document.getElementById("gm-filter").value;
  const qualFilter = document.getElementById("qual-filter").value;
  const searchStr = normName(document.getElementById("gl-search").value);

  FILTERED_ROWS = COMPUTED_ROWS.filter(row => {
    if (gmFilter !== "ALL" && normName(row.gm) !== gmFilter) return false;
    if (qualFilter === "QUALIFIED" && row.finalIncentivePct <= 0) return false;
    if (qualFilter === "DISQUALIFIED" && row.finalIncentivePct > 0) return false;
    if (searchStr && !row.key.includes(searchStr)) return false;
    return true;
  });

  renderKPIs();
  renderCharts();
  renderTable();
}

function renderKPIs() {
  const rows = FILTERED_ROWS;
  const totalGLs = rows.length;
  const qualifiedCount = rows.filter(r => r.finalIncentivePct > 0).length;
  const qualRate = totalGLs > 0 ? (qualifiedCount / totalGLs) * 100 : 0;

  const totalHitsAch = rows.reduce((s, r) => s + r.hitsAchieved, 0);
  const totalHitsTgt = rows.reduce((s, r) => s + r.hitsTarget, 0);
  const hitsPct = totalHitsTgt > 0 ? (totalHitsAch / totalHitsTgt) * 100 : 0;

  const totalArrAch = rows.reduce((s, r) => s + r.arrAchieved, 0);
  const totalArrTgt = rows.reduce((s, r) => s + r.arrTarget, 0);
  const arrPct = totalArrTgt > 0 ? (totalArrAch / totalArrTgt) * 100 : 0;
  const totalHipSellers = rows.reduce((s, r) => s + r.hipSellers.length, 0);

  const slRows = rows.filter(r => r.hasSpendLive);
  const avgSl = slRows.length > 0 ? slRows.reduce((s, r) => s + r.spendLivePct, 0) / slRows.length : 0;
  const slPassCount = slRows.filter(r => r.spendLivePct >= 60).length;

  const avgInc = totalGLs > 0 ? rows.reduce((s, r) => s + r.finalIncentivePct, 0) / totalGLs : 0;
  const maxInc = totalGLs > 0 ? Math.max(...rows.map(r => r.finalIncentivePct)) : 0;

  document.getElementById("kpi-qualified-count").textContent = qualifiedCount;
  document.getElementById("kpi-total-gls").textContent = totalGLs;
  document.getElementById("kpi-qual-rate").textContent = `${qualRate.toFixed(0)}% Qual`;

  document.getElementById("kpi-hits-achieved").textContent = formatNum(totalHitsAch);
  document.getElementById("kpi-hits-target").textContent = formatNum(totalHitsTgt);
  document.getElementById("kpi-hits-pct").textContent = `${hitsPct.toFixed(1)}%`;

  document.getElementById("kpi-arr-achieved").textContent = formatNum(Math.round(totalArrAch));
  document.getElementById("kpi-arr-target").textContent = formatNum(Math.round(totalArrTgt));
  document.getElementById("kpi-arr-pct").textContent = `${arrPct.toFixed(1)}%`;
  document.getElementById("kpi-hip-sellers").textContent = `${totalHipSellers} Hit in progress sellers`;

  document.getElementById("kpi-avg-sl").textContent = `${avgSl.toFixed(1)}%`;
  document.getElementById("kpi-sl-pass").textContent = `${slPassCount}/${slRows.length} ≥ 60%`;

  document.getElementById("kpi-avg-incentive").textContent = `${avgInc.toFixed(2)}%`;
  document.getElementById("kpi-max-incentive").textContent = `Top: ${maxInc.toFixed(2)}%`;
}

// Two-Color Fulfillment Line Charts (Emerald = Achieved, Electric Blue = Target)
function renderCharts() {
  const topRows = FILTERED_ROWS.slice(0, 15);
  const labels = topRows.map(r => r.name.split(" ")[0]);

  const commonOptions = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: "#0f172a",
        borderColor: "#334155",
        borderWidth: 1,
        titleColor: "#f8fafc",
        bodyColor: "#cbd5e1",
        padding: 10
      }
    },
    scales: {
      x: {
        grid: { color: "rgba(148, 163, 184, 0.08)" },
        ticks: { color: "#94a3b8", font: { size: 11 } }
      },
      y: {
        beginAtZero: true,
        grid: { color: "rgba(148, 163, 184, 0.08)" },
        ticks: { color: "#94a3b8", font: { size: 11 } }
      }
    }
  };

  // Chart 1: Hits Fulfillment
  const ctxHits = document.getElementById("hitsFulfillmentChart").getContext("2d");
  if (hitsChartInstance) hitsChartInstance.destroy();
  hitsChartInstance = new Chart(ctxHits, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Hits Achieved",
          data: topRows.map(r => r.hitsAchieved),
          borderColor: "#10b981",
          backgroundColor: "rgba(16, 185, 129, 0.14)",
          borderWidth: 2.5,
          pointBackgroundColor: "#10b981",
          pointRadius: 4,
          tension: 0.32,
          fill: true
        },
        {
          label: "Hits Target",
          data: topRows.map(r => r.hitsTarget),
          borderColor: "#3b82f6",
          backgroundColor: "transparent",
          borderWidth: 2,
          borderDash: [5, 5],
          pointBackgroundColor: "#3b82f6",
          pointRadius: 3.5,
          tension: 0.32
        }
      ]
    },
    options: commonOptions
  });

  // Chart 2: ARR Fulfillment
  const ctxArr = document.getElementById("arrFulfillmentChart").getContext("2d");
  if (arrChartInstance) arrChartInstance.destroy();
  arrChartInstance = new Chart(ctxArr, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "ARR Achieved",
          data: topRows.map(r => Math.round(r.arrAchieved)),
          borderColor: "#10b981",
          backgroundColor: "rgba(16, 185, 129, 0.14)",
          borderWidth: 2.5,
          pointBackgroundColor: "#10b981",
          pointRadius: 4,
          tension: 0.32,
          fill: true
        },
        {
          label: "Cohort ARR Target",
          data: topRows.map(r => Math.round(r.arrTarget)),
          borderColor: "#3b82f6",
          backgroundColor: "transparent",
          borderWidth: 2,
          borderDash: [5, 5],
          pointBackgroundColor: "#3b82f6",
          pointRadius: 3.5,
          tension: 0.32
        }
      ]
    },
    options: commonOptions
  });
}

function getMultBadgeClass(mult, isNps = false) {
  if (mult === 0) return "badge-fail";
  if (isNps && mult < 1) return "badge-warn";
  if (mult > 1) return "badge-boost";
  return "badge-qual";
}

function renderTable() {
  const tbody = document.getElementById("gl-table-body");
  if (FILTERED_ROWS.length === 0) {
    tbody.innerHTML = `<tr><td colspan="14" class="py-10 text-center text-slate-400">No Growth Leads match the current filter criteria.</td></tr>`;
    return;
  }

  tbody.innerHTML = FILTERED_ROWS.map((r, idx) => {
    const hitsBadge = r.hitsPct >= 100 ? "text-emerald-400 font-semibold" : (r.hitsPct >= 50 ? "text-amber-300" : "text-rose-400");
    const arrBadge = r.arrMult === 0 ? "text-rose-400" : (r.arrPct >= 150 ? "text-emerald-400 font-semibold" : "text-slate-200");
    const slDisplay = r.hasSpendLive ? `${r.spendLivePct.toFixed(1)}%` : "N/A";
    const npsDisplay = r.npsScore !== null ? r.npsScore : "—";
    const finalClass = r.finalIncentivePct > 0
      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-extrabold"
      : "bg-slate-800/80 text-slate-400 border border-slate-700 font-semibold";

    return `
      <tr onclick="openDrilldownModal('${r.key.replace(/'/g, "\\'")}')">
        <td class="py-3 px-4 text-slate-500 font-medium">${idx + 1}</td>
        <td class="py-3 px-4 font-semibold text-white">${r.name}</td>
        <td class="py-3 px-4 text-slate-400">${r.gm || "—"}</td>
        <td class="py-3 px-4 text-right font-medium text-slate-200">${r.hitsAchieved} <span class="text-slate-500">/ ${r.hitsTarget}</span></td>
        <td class="py-3 px-4 text-right ${hitsBadge}">${r.hitsPct.toFixed(0)}%</td>
        <td class="py-3 px-4 text-right font-semibold text-blue-300">${r.baseIncentivePct.toFixed(2)}%</td>
        <td class="py-3 px-4 text-right text-slate-300">${r.hipSellers.length}</td>
        <td class="py-3 px-4 text-right ${arrBadge}">${formatNum(Math.round(r.arrAchieved))} <span class="text-slate-500">/ ${formatNum(Math.round(r.arrTarget))}</span></td>
        <td class="py-3 px-4 text-center"><span class="px-2 py-0.5 rounded-md text-[11px] font-semibold ${getMultBadgeClass(r.arrMult)}">${r.arrMult}×</span></td>
        <td class="py-3 px-4 text-right text-slate-200">${slDisplay}</td>
        <td class="py-3 px-4 text-center"><span class="px-2 py-0.5 rounded-md text-[11px] font-semibold ${getMultBadgeClass(r.slMult)}">${r.slMult}×</span></td>
        <td class="py-3 px-4 text-right text-slate-200">${npsDisplay}</td>
        <td class="py-3 px-4 text-center"><span class="px-2 py-0.5 rounded-md text-[11px] font-semibold ${getMultBadgeClass(r.npsMult, true)}">${r.npsMult}×</span></td>
        <td class="py-3 px-4 text-right"><span class="px-2.5 py-1 rounded-lg text-xs ${finalClass}">${r.finalIncentivePct.toFixed(2)}%</span></td>
      </tr>
    `;
  }).join("");
}

// Drilldown Modal for a specific GL
function openDrilldownModal(glKey) {
  const row = COMPUTED_ROWS.find(r => r.key === glKey);
  if (!row) return;

  document.getElementById("modal-gl-name").textContent = row.name;
  document.getElementById("modal-gl-subtitle").textContent = `GM: ${row.gm || "N/A"} · ${row.hipSellers.length} Hit in Progress Sellers · ${row.hitsAchieved} Month Handovers`;

  document.getElementById("modal-formula-strip").innerHTML = `
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-3">
      <div class="text-slate-400">Base Hits %</div>
      <div class="text-base font-bold text-blue-400 tabular-nums mt-0.5">${row.baseIncentivePct.toFixed(2)}%</div>
      <div class="text-[11px] text-slate-500">${row.hitsAchieved}/${row.hitsTarget} (${row.hitsPct.toFixed(0)}%)</div>
    </div>
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-3">
      <div class="text-slate-400">ARR Multiplier</div>
      <div class="text-base font-bold text-purple-400 tabular-nums mt-0.5">${row.arrMult}×</div>
      <div class="text-[11px] text-slate-500">${row.arrPct.toFixed(1)}% of target</div>
    </div>
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-3">
      <div class="text-slate-400">Spend/Live Mult</div>
      <div class="text-base font-bold text-amber-400 tabular-nums mt-0.5">${row.slMult}×</div>
      <div class="text-[11px] text-slate-500">${row.hasSpendLive ? row.spendLivePct.toFixed(1) + "%" : "N/A"}</div>
    </div>
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-3">
      <div class="text-slate-400">NPS Multiplier</div>
      <div class="text-base font-bold text-cyan-400 tabular-nums mt-0.5">${row.npsMult}×</div>
      <div class="text-[11px] text-slate-500">${row.npsStatus}</div>
    </div>
    <div class="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3">
      <div class="text-emerald-300 font-medium">Final Incentive</div>
      <div class="text-lg font-extrabold text-emerald-400 tabular-nums mt-0.5">${row.finalIncentivePct.toFixed(2)}%</div>
      <div class="text-[11px] text-emerald-300/70">Unlocked Payout %</div>
    </div>
  `;

  // Hit in Progress sellers table
  const hipBody = document.getElementById("modal-hip-body");
  if (row.hipSellers.length === 0) {
    hipBody.innerHTML = `<tr><td colspan="6" class="py-4 px-3 text-center text-slate-500">No sellers in "Hit in progress" status mapped to ${row.name} in main sheet - refined.</td></tr>`;
  } else {
    hipBody.innerHTML = row.hipSellers.map(s => {
      const pct = s.arrTarget > 0 ? (s.arrAchieved / s.arrTarget) * 100 : 0;
      const pctCls = pct >= 85 ? "text-emerald-400 font-semibold" : "text-rose-400";
      return `
        <tr>
          <td class="py-2 px-3 font-mono text-[11px] text-slate-400">${s.sellerId}</td>
          <td class="py-2 px-3 text-white font-medium">${s.accountName}</td>
          <td class="py-2 px-3"><span class="px-2 py-0.5 rounded bg-slate-800 text-blue-300 font-semibold">${s.cohort}</span></td>
          <td class="py-2 px-3 text-right text-slate-300">${formatNum(s.arrTarget)}</td>
          <td class="py-2 px-3 text-right text-white font-medium">${formatNum(Math.round(s.arrAchieved))}</td>
          <td class="py-2 px-3 text-right ${pctCls}">${pct.toFixed(1)}%</td>
        </tr>
      `;
    }).join("");
  }

  // HIT 2 Handover sellers table
  const hitsBody = document.getElementById("modal-hits-body");
  if (row.hitSellers.length === 0) {
    hitsBody.innerHTML = `<tr><td colspan="4" class="py-4 px-3 text-center text-slate-500">No HIT 2 handovers recorded for ${row.name} in the selected month.</td></tr>`;
  } else {
    hitsBody.innerHTML = row.hitSellers.map(h => `
      <tr>
        <td class="py-2 px-3 text-slate-300">${h.hitDate}</td>
        <td class="py-2 px-3 font-mono text-[11px] text-slate-400">${h.sellerId}</td>
        <td class="py-2 px-3 text-white font-medium">${h.sellerName}</td>
        <td class="py-2 px-3 text-slate-300">${h.hitType}</td>
      </tr>
    `).join("");
  }

  document.getElementById("drilldown-modal").classList.remove("hidden");
}

function closeDrilldownModal() {
  document.getElementById("drilldown-modal").classList.add("hidden");
}

// What-If Simulator
function toggleSimulator() {
  const modal = document.getElementById("simulator-modal");
  modal.classList.toggle("hidden");
  if (!modal.classList.contains("hidden")) runSimulator();
}

function runSimulator() {
  const hTgt = parseFloat(document.getElementById("sim-hits-target").value) || 1;
  const hAch = parseFloat(document.getElementById("sim-hits-achieved").value) || 0;
  const aTgt = parseFloat(document.getElementById("sim-arr-target").value) || 1;
  const aAch = parseFloat(document.getElementById("sim-arr-achieved").value) || 0;
  const sl = parseFloat(document.getElementById("sim-sl").value) || 0;
  const nps = parseFloat(document.getElementById("sim-nps").value) || 0;

  document.getElementById("sim-sl-val").textContent = `${sl}%`;
  document.getElementById("sim-nps-val").textContent = nps;

  const hitsPct = (hAch / hTgt) * 100;
  const basePct = hitsPct < 50 ? 0 : 25 * (hitsPct / 100);

  const arrPct = (aAch / aTgt) * 100;
  const arrMult = arrPct < 85 ? 0 : (arrPct < 150 ? 1 : (arrPct < 200 ? 1.25 : 2));
  const slMult = sl < 60 ? 0 : (sl <= 80 ? 1 : 1.25);
  const npsMult = nps > 10 ? 1.25 : (nps >= 0 ? 1 : 0.5);

  const finalPct = basePct * arrMult * slMult * npsMult;

  document.getElementById("sim-output").innerHTML = `
    <div class="flex justify-between"><span>Hits Achievement (${hitsPct.toFixed(0)}%):</span><span class="font-bold text-blue-400">Base ${basePct.toFixed(2)}%</span></div>
    <div class="flex justify-between"><span>ARR Multiplier (${arrPct.toFixed(1)}% of target):</span><span class="font-bold text-purple-400">${arrMult}×</span></div>
    <div class="flex justify-between"><span>Spend / Live Multiplier (${sl}%):</span><span class="font-bold text-amber-400">${slMult}×</span></div>
    <div class="flex justify-between"><span>NPS Multiplier (${nps}):</span><span class="font-bold text-cyan-400">${npsMult}×</span></div>
    <div class="pt-2 border-t border-slate-800 flex justify-between items-center text-sm">
      <span class="font-bold text-white">Simulated Final Incentive:</span>
      <span class="text-xl font-extrabold ${finalPct > 0 ? "text-emerald-400" : "text-rose-400"}">${finalPct.toFixed(2)}%</span>
    </div>
  `;
}

function toggleLogicDrawer() {
  document.getElementById("logic-drawer").classList.toggle("hidden");
}

function openConfigModal() {
  document.getElementById("override-sheet-id").value = localStorage.getItem("CUSTOM_SHEET_ID") || window.APP_CONFIG.SPREADSHEET_ID;
  document.getElementById("config-modal").classList.remove("hidden");
}

function closeConfigModal() {
  document.getElementById("config-modal").classList.add("hidden");
}

function saveCustomSheetId() {
  const val = document.getElementById("override-sheet-id").value.trim();
  if (val) {
    localStorage.setItem("CUSTOM_SHEET_ID", val);
    closeConfigModal();
    refreshAllData();
  }
}

// Export Leaderboard to CSV
function exportToCSV() {
  const headers = ["GL", "GM", "Hits Achieved", "Hits Target", "Hits %", "Base Incentive %", "HIP Sellers", "ARR Achieved", "ARR Target", "ARR %", "ARR Multiplier", "Spend/Live %", "S/L Multiplier", "NPS", "NPS Multiplier", "Final Incentive %"];
  const lines = [headers.join(",")];
  FILTERED_ROWS.forEach(r => {
    lines.push([
      `"${r.name}"`,
      `"${r.gm}"`,
      r.hitsAchieved,
      r.hitsTarget,
      r.hitsPct.toFixed(1),
      r.baseIncentivePct.toFixed(2),
      r.hipSellers.length,
      Math.round(r.arrAchieved),
      Math.round(r.arrTarget),
      r.arrPct.toFixed(1),
      r.arrMult,
      r.hasSpendLive ? r.spendLivePct.toFixed(2) : "",
      r.slMult,
      r.npsScore !== null ? r.npsScore : "",
      r.npsMult,
      r.finalIncentivePct.toFixed(2)
    ].join(","));
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ShopDeck_Incentive_Tracker_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}

// Optional Google Identity Services OAuth for @shopdeck.com / @blitzscale.co users
function triggerGoogleSignIn() {
  const clientId = window.APP_CONFIG.GOOGLE_CLIENT_ID;
  if (!clientId || !window.google?.accounts?.oauth2) {
    openConfigModal();
    return;
  }
  const tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: "https://www.googleapis.com/auth/spreadsheets.readonly email",
    callback: async (tokenResponse) => {
      if (tokenResponse && tokenResponse.access_token) {
        googleAccessToken = tokenResponse.access_token;
        // Verify domain restriction (@shopdeck.com or @blitzscale.co)
        try {
          const userResp = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
            headers: { Authorization: `Bearer ${googleAccessToken}` }
          });
          const profile = await userResp.json();
          const email = (profile.email || "").toLowerCase();
          const allowed = window.APP_CONFIG.ALLOWED_DOMAINS.some(d => email.endsWith("@" + d));
          if (!allowed) {
            alert(`Access restricted to ${window.APP_CONFIG.ALLOWED_DOMAINS.join(" and ")} accounts.`);
            googleAccessToken = null;
            return;
          }
          document.getElementById("user-email-label").textContent = email;
          document.getElementById("google-auth-btn").classList.add("hidden");
          refreshAllData();
        } catch (e) {
          refreshAllData();
        }
      }
    }
  });
  tokenClient.requestAccessToken({ prompt: "consent" });
}

// Fetch all 7 tabs concurrently from Google Sheets
async function refreshAllData() {
  const refreshIcon = document.getElementById("refresh-icon");
  const connText = document.getElementById("connection-text");
  const connBadge = document.getElementById("connection-badge");
  const banner = document.getElementById("sync-banner");

  refreshIcon.classList.add("animate-spin");
  connText.textContent = "Syncing Sheet...";

  const sheetId = localStorage.getItem("CUSTOM_SHEET_ID") || window.APP_CONFIG.SPREADSHEET_ID;
  const T = window.APP_CONFIG.TABS;

  try {
    const [target, mainRefined, hit2Handover, nps, arrAchieved, spendByLive, roaster] = await Promise.all([
      fetchSheetTabGviz(sheetId, T.TARGET),
      fetchSheetTabGviz(sheetId, T.MAIN_REFINED),
      fetchSheetTabGviz(sheetId, T.HIT_2_HANDOVER),
      fetchSheetTabGviz(sheetId, T.NPS),
      fetchSheetTabGviz(sheetId, T.ARR_ACHIEVED),
      fetchSheetTabGviz(sheetId, T.SPEND_BY_LIVE),
      fetchSheetTabGviz(sheetId, T.ROASTER).catch(() => [])
    ]);

    RAW_DATA = { target, mainRefined, hit2Handover, nps, arrAchieved, spendByLive, roaster };
    isLiveConnected = true;

    connBadge.className = "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30";
    connText.textContent = "Live Google Sheet";
    banner.classList.add("hidden");
    document.getElementById("kpi-last-sync").textContent = `Live synced: ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    console.warn("Live Google Sheet fetch fallback:", err.message);
    isLiveConnected = false;
    loadFallbackSnapshot();

    connBadge.className = "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-300 border border-amber-500/30";
    connText.textContent = "Snapshot Mode";
    banner.classList.remove("hidden");
    if (window.APP_CONFIG.GOOGLE_CLIENT_ID) {
      document.getElementById("google-auth-btn").classList.remove("hidden");
    }
    document.getElementById("kpi-last-sync").textContent = "Preview mode (Click Configure)";
  } finally {
    refreshIcon.classList.remove("animate-spin");
    populateFilterOptions();
    applyFiltersAndRender();
  }
}

// Render Cohort Reference Card on Init
function renderCohortRef() {
  const el = document.getElementById("cohort-ref-list");
  const cohorts = window.APP_CONFIG.COHORT_ARR_TARGETS;
  el.innerHTML = Object.entries(cohorts).map(([k, v]) => `
    <div class="flex justify-between px-2 py-1 rounded bg-slate-800/70">
      <span class="font-semibold text-blue-300">${k}</span>
      <span class="text-white font-bold">${formatNum(v)}</span>
    </div>
  `).join("");
}

document.addEventListener("DOMContentLoaded", () => {
  renderCohortRef();
  refreshAllData();
  setInterval(() => {
    if (isLiveConnected) refreshAllData();
  }, window.APP_CONFIG.AUTO_REFRESH_MS);
});
