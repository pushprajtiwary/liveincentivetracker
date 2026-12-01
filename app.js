// 1-5K Live Monthly Metrics Tracker Engine
// Primary GL <-> GM and Seller ID <-> GL mapping via Roaster subsheet.
// Includes full ascending/descending column sorting on the Growth Lead Incentive Leaderboard.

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
let spendLiveChartInstance = null;
let arrChartInstance = null;
let googleAccessToken = null;
let isLiveConnected = false;

// Leaderboard Sort State
let TABLE_SORT = {
  key: "finalIncentivePct",
  dir: "desc" // "asc" | "desc"
};

const SORT_LABELS = {
  name: "GL (Roaster)",
  gm: "GM / Team",
  hitsAchieved: "Hits Achieved",
  hitsPct: "Hits %",
  baseIncentivePct: "Base %",
  roasterSellers: "Roaster Sellers",
  arrAchieved: "ARR Achieved",
  arrMult: "ARR Mult",
  spendLivePct: "Spend/Live",
  slMult: "S/L Mult",
  npsScore: "NPS",
  npsMult: "NPS Mult",
  finalIncentivePct: "Final Incentive"
};

// Normalize GL / GC / GM names across tabs (handles double spaces & casing)
function normName(str) {
  if (!str) return "";
  return String(str).trim().replace(/\s+/g, " ").toLowerCase();
}

function displayName(str) {
  if (!str) return "";
  return String(str).trim().replace(/\s+/g, " ");
}

function normId(str) {
  if (!str) return "";
  return String(str).trim().toLowerCase();
}

// Resilient column getter
function getCol(row, candidates, fallbackIndex = -1) {
  if (!row) return "";
  for (const name of candidates) {
    if (row[name] !== undefined && row[name] !== null && String(row[name]).trim() !== "") {
      return row[name];
    }
  }
  const normalizedCandidates = candidates.map(c => normName(c).replace(/_/g, " "));
  for (const [k, v] of Object.entries(row)) {
    if (k.startsWith("__col_")) continue;
    const nk = normName(k).replace(/_/g, " ");
    if (normalizedCandidates.includes(nk) && v !== undefined && v !== null && String(v).trim() !== "") {
      return v;
    }
  }
  if (fallbackIndex >= 0 && row[`__col_${fallbackIndex}`] !== undefined) {
    return row[`__col_${fallbackIndex}`];
  }
  return "";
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

// Parse date string from HIT 2 Handover
function parseMonthKey(dateVal) {
  if (!dateVal) return null;
  if (typeof dateVal === "string" && dateVal.startsWith("Date(")) {
    const parts = dateVal.replace("Date(", "").replace(")", "").split(",").map(Number);
    if (parts.length >= 2) {
      const y = parts[0];
      const m = parts[1];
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

function getCohortArrTarget(cohortRaw) {
  if (!cohortRaw) return 0;
  const clean = String(cohortRaw).trim().toUpperCase();
  if (window.APP_CONFIG.COHORT_ARR_TARGETS[clean] !== undefined) {
    return window.APP_CONFIG.COHORT_ARR_TARGETS[clean];
  }
  const mMatch = clean.match(/^M(\d+)$/);
  if (mMatch && parseInt(mMatch[1], 10) > 6) {
    return window.APP_CONFIG.DEFAULT_HIGHER_COHORT_TARGET;
  }
  return 0;
}

const HEADER_TOKENS = new Set([
  "seller id", "seller_id", "seller name", "gl", "gm", "target",
  "account name", "cohort _month", "cohort_month", "status", "internal _poc",
  "hit_week", "hit date", "gl name", "gm name", "gc", "nps",
  "arr_sum_current_month", "average_arr_inr", "assigned_accounts",
  "monthly_avg_daily_spend_live_percent"
]);

// Fetch a single tab via Google Visualization API (gviz/tq)
async function fetchSheetTabGviz(spreadsheetId, tabName) {
  const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(tabName)}`;
  const headers = {};
  if (googleAccessToken) {
    headers["Authorization"] = `Bearer ${googleAccessToken}`;
  }
  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} fetching ${tabName}`);
  }
  const text = await resp.text();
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

  const rawCols = json.table.cols || [];
  let rawRows = json.table.rows || [];
  let colNames = rawCols.map(c => (c.label || "").trim());

  if (rawRows.length > 0) {
    const firstRowVals = (rawRows[0].c || []).map(cell =>
      cell && cell.v !== null ? String(cell.v).trim().toLowerCase() : ""
    );
    const row0IsHeader = firstRowVals.some(v => HEADER_TOKENS.has(v));
    const missingLabels = colNames.every(lbl => !lbl);

    if (missingLabels || row0IsHeader) {
      colNames = rawCols.map((c, idx) => {
        const cellVal = rawRows[0].c && rawRows[0].c[idx] && rawRows[0].c[idx].v !== null
          ? String(rawRows[0].c[idx].v).trim()
          : "";
        return cellVal || colNames[idx] || c.id || `col_${idx}`;
      });
      rawRows = rawRows.slice(1);
    }
  }

  colNames = colNames.map((name, idx) => name || rawCols[idx]?.id || `col_${idx}`);

  const rows = rawRows.map(r => {
    const obj = {};
    (r.c || []).forEach((cell, idx) => {
      const colName = colNames[idx] || `col_${idx}`;
      const val = cell
        ? (cell.f !== undefined && cell.v !== null && typeof cell.v === "string" && cell.v.startsWith("Date(")
            ? cell.v
            : (cell.v !== null ? cell.v : ""))
        : "";
      obj[colName] = val;
      obj[`__col_${idx}`] = val;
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

  RAW_DATA.roaster = [
    { "Seller Id": "68d4dc36317e68f10ea3cfc9", "Seller Name": "Timeless beauty secrets", GL: "Harshita Gupta", GM: "Aashirbad Sabat" },
    { "Seller Id": "69a287a747394b986d0db901", "Seller Name": "tierra", GL: "Harshita Gupta", GM: "Aashirbad Sabat" },
    { "Seller Id": "69284d44bfa1a3612fb6b797", "Seller Name": "Shoppers Duniya", GL: "Hardik Grover", GM: "Yash Sureshbhai" },
    { "Seller Id": "6933e6ff15410aaf7f5dbe94", "Seller Name": "Vinh fashion", GL: "Hardik Grover", GM: "Yash Sureshbhai" },
    { "Seller Id": "6954c95af39bb4204a8ff47c", "Seller Name": "Balomel", GL: "Shivam Kumar", GM: "Aashirbad Sabat" },
    { "Seller Id": "684d0d3c9d2fa47255ab9f6c", "Seller Name": "silkbhagalpuri", GL: "Jitu Raj", GM: "Aashirbad Sabat" },
    { "Seller Id": "69b79e6ed48db88f8a452805", "Seller Name": "Disigo Jewels", GL: "LEHAR GUPTA", GM: "Priyanshu Nandan" },
    { "Seller Id": "6938333b3d736ff18f67420e", "Seller Name": "ivoria", GL: "Naina Kumari", GM: "Umesh Sahu" },
    { "Seller Id": "699f141fe3b403e118972401", "Seller Name": "The worship shop", GL: "Shivon Bansal", GM: "Vatsal Sharma" },
    { "Seller Id": "69733854317e68f10eb20117", "Seller Name": "Laenzy", GL: "Sankhajit Ghosh", GM: "Aastha Jha" }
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
    { "HIT Date": curMonth, "Seller ID": "6938333b3d736ff18f67420e", "Seller Name": "ivoria", "GL Name": "Naina Kumari", "GM Name": "Umesh Sahu", "Objective/Subjective": "Objective hit" }
  ];

  RAW_DATA.mainRefined = [
    { "Seller Id": "68d4dc36317e68f10ea3cfc9", "Account Name": "Timeless beauty secrets", "Cohort _month": "M2", "Status": "Hit in progress", "Internal _POC": "Harshita Gupta" },
    { "Seller Id": "69a287a747394b986d0db901", "Account Name": "tierra", "Cohort _month": "M4", "Status": "Hit in progress", "Internal _POC": "Harshita Gupta" },
    { "Seller Id": "69284d44bfa1a3612fb6b797", "Account Name": "Shoppers Duniya", "Cohort _month": "M1", "Status": "Hit in progress", "Internal _POC": "Hardik Grover" },
    { "Seller Id": "6933e6ff15410aaf7f5dbe94", "Account Name": "Vinh fashion", "Cohort _month": "M3", "Status": "Hit in progress", "Internal _POC": "Hardik Grover" },
    { "Seller Id": "6954c95af39bb4204a8ff47c", "Account Name": "Balomel", "Cohort _month": "M2", "Status": "Hit in progress", "Internal _POC": "Shivam Kumar" },
    { "Seller Id": "684d0d3c9d2fa47255ab9f6c", "Account Name": "silkbhagalpuri", "Cohort _month": "M3", "Status": "Hit in progress", "Internal _POC": "Jitu Raj" },
    { "Seller Id": "69b79e6ed48db88f8a452805", "Account Name": "Disigo Jewels", "Cohort _month": "M1", "Status": "Hit in progress", "Internal _POC": "LEHAR GUPTA" },
    { "Seller Id": "6938333b3d736ff18f67420e", "Account Name": "ivoria", "Cohort _month": "M2", "Status": "Hit in progress", "Internal _POC": "Naina Kumari" },
    { "Seller Id": "699f141fe3b403e118972401", "Account Name": "The worship shop", "Cohort _month": "M6", "Status": "Hit in progress", "Internal _POC": "Shivon Bansal" },
    { "Seller Id": "69733854317e68f10eb20117", "Account Name": "Laenzy", "Cohort _month": "M5", "Status": "Hit in progress", "Internal _POC": "Sankhajit Ghosh" }
  ];

  RAW_DATA.arrAchieved = [
    { seller_id: "68d4dc36317e68f10ea3cfc9", gc: "Harshita Gupta", average_arr_inr: 7850 },
    { seller_id: "69a287a747394b986d0db901", gc: "Harshita Gupta", average_arr_inr: 10420 },
    { seller_id: "69284d44bfa1a3612fb6b797", gc: "Hardik Grover", average_arr_inr: 8400 },
    { seller_id: "6933e6ff15410aaf7f5dbe94", gc: "Hardik Grover", average_arr_inr: 12100 },
    { seller_id: "6954c95af39bb4204a8ff47c", gc: "Shivam Kumar", average_arr_inr: 4650 },
    { seller_id: "684d0d3c9d2fa47255ab9f6c", gc: "Jitu Raj", average_arr_inr: 6120 },
    { seller_id: "69b79e6ed48db88f8a452805", gc: "LEHAR GUPTA", average_arr_inr: 4210 },
    { seller_id: "6938333b3d736ff18f67420e", gc: "Naina Kumari", average_arr_inr: 4580 },
    { seller_id: "699f141fe3b403e118972401", gc: "Shivon Bansal", average_arr_inr: 6890 },
    { seller_id: "69733854317e68f10eb20117", gc: "Sankhajit Ghosh", average_arr_inr: 5950 }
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
    { gc: "Saurabh Kumar", monthly_avg_daily_spend_live_percent: 74.20 }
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
  const currentMonthKey = getCurrentMonthKey();

  const glMap = new Map();
  const roasterSellerToGl = new Map();
  const roasterGlToGm = new Map();
  const mainPocToGm = new Map();

  RAW_DATA.mainRefined.forEach(row => {
    const pocKey = normName(getCol(row, ["Internal _POC", "Internal_POC", "Internal POC", "GL"], 5));
    const gmDisp = displayName(getCol(row, ["GM", "GM Name"], 6));
    if (pocKey && gmDisp && normName(gmDisp) !== "gm" && !mainPocToGm.has(pocKey)) {
      mainPocToGm.set(pocKey, gmDisp);
    }
  });

  function ensureGL(rawName, gmHint = "") {
    const key = normName(rawName);
    if (!key || key === "gl" || key === "internal _poc" || key === "internal_poc" || key === "gc") return null;
    const resolvedGm = roasterGlToGm.get(key) || displayName(gmHint) || mainPocToGm.get(key) || "";
    if (!glMap.has(key)) {
      glMap.set(key, {
        key,
        name: displayName(rawName),
        gm: resolvedGm,
        hitsTarget: 0,
        hitsAchieved: 0,
        hitSellers: [],
        roasterSellers: [],
        arrTarget: 0,
        arrAchieved: 0,
        spendLivePct: 0,
        hasSpendLive: false,
        npsScore: null,
        npsRatingsCount: 0
      });
    } else if (resolvedGm && !glMap.get(key).gm) {
      glMap.get(key).gm = resolvedGm;
    }
    return glMap.get(key);
  }

  // 0. Build primary GL & GM mapping from Roaster subsheet
  RAW_DATA.roaster.forEach(row => {
    const rawSellerId = String(getCol(row, ["Seller Id", "Seller ID"], 0)).trim();
    const sidNorm = normId(rawSellerId);
    if (sidNorm === "seller id") return;

    const glRaw = getCol(row, ["GL", "GL Name", "Internal _POC", "GC"], 2);
    const gmRaw = getCol(row, ["GM", "GM Name", "Team"], 3);
    const glKey = normName(glRaw);
    const gmDisp = displayName(gmRaw);

    if (glKey && glKey !== "gl" && gmDisp && normName(gmDisp) !== "gm") {
      if (!roasterGlToGm.has(glKey)) {
        roasterGlToGm.set(glKey, gmDisp);
      }
    }
    if (sidNorm && glKey && glKey !== "gl") {
      roasterSellerToGl.set(sidNorm, {
        glKey,
        glName: displayName(glRaw),
        gmName: roasterGlToGm.get(glKey) || gmDisp
      });
    }
    if (glKey && glKey !== "gl") {
      ensureGL(glRaw, roasterGlToGm.get(glKey) || gmDisp);
    }
  });

  // 1. Load Targets from Target subsheet
  RAW_DATA.target.forEach(row => {
    const glName = getCol(row, ["GL", "gl"], 0);
    const tgt = parseNumber(getCol(row, ["Target", "target"], 1));
    const entry = ensureGL(glName);
    if (entry && !isNaN(tgt)) {
      entry.hitsTarget = tgt;
    }
  });

  // 2. Calculate Hits Achieved from HIT 2 Handover in Current Month
  RAW_DATA.hit2Handover.forEach(row => {
    const rawSellerId = String(getCol(row, ["Seller ID", "Seller Id"], 2)).trim();
    const sidNorm = normId(rawSellerId);
    if (!sidNorm || sidNorm === "seller id") return;

    const mInfo = parseMonthKey(getCol(row, ["HIT Date"], 1));
    if (!mInfo || mInfo.key !== currentMonthKey) return;

    const roasterMatch = roasterSellerToGl.get(sidNorm);
    const resolvedGlName = roasterMatch ? roasterMatch.glName : getCol(row, ["GL Name", "GL"], 4);
    const resolvedGmName = roasterMatch ? roasterMatch.gmName : getCol(row, ["GM Name", "GM"], 5);
    if (!resolvedGlName) return;

    const entry = ensureGL(resolvedGlName, resolvedGmName);
    if (entry) {
      entry.hitsAchieved += 1;
      entry.hitSellers.push({
        hitDate: getCol(row, ["HIT Date"], 1) || "--",
        sellerId: rawSellerId,
        sellerName: getCol(row, ["Seller Name"], 3) || "--",
        hitType: getCol(row, ["Objective/Subjective"], 13) || "Objective hit"
      });
    }
  });

  // 3. Process ARR Achieved subsheet (average_arr_inr)
  const arrBySellerId = new Map();
  const arrByGlKey = new Map();
  const seenArrSellerPairs = new Set();

  RAW_DATA.arrAchieved.forEach((row, idx) => {
    const sid = normId(getCol(row, ["seller_id", "Seller Id", "Seller ID"], 0));
    if (sid === "seller_id" || sid === "seller id") return;

    const gcRaw = getCol(row, ["gc", "GC", "GL", "Internal _POC"], 1);
    const avgArr = parseNumber(getCol(row, ["average_arr_inr", "Average ARR INR", "average arr inr"], 4));
    if (isNaN(avgArr)) return;

    if (sid) {
      arrBySellerId.set(sid, (arrBySellerId.get(sid) || 0) + avgArr);
    }

    const gcKeyFromCol = normName(gcRaw);
    const roasterMatch = sid ? roasterSellerToGl.get(sid) : null;
    const resolvedGlKey = (gcKeyFromCol && gcKeyFromCol !== "gc")
      ? gcKeyFromCol
      : (roasterMatch ? roasterMatch.glKey : "");

    if (resolvedGlKey) {
      const dedupKey = sid ? `${resolvedGlKey}::${sid}` : `${resolvedGlKey}::row_${idx}`;
      if (!seenArrSellerPairs.has(dedupKey)) {
        seenArrSellerPairs.add(dedupKey);
        arrByGlKey.set(resolvedGlKey, (arrByGlKey.get(resolvedGlKey) || 0) + avgArr);
      }
    }
  });

  // 4. Index main sheet - refined by Seller Id to retrieve Cohort _month & Status
  const mainRefinedBySellerId = new Map();
  RAW_DATA.mainRefined.forEach(row => {
    const sid = normId(getCol(row, ["Seller Id", "Seller ID"], 0));
    if (!sid || sid === "seller id") return;
    mainRefinedBySellerId.set(sid, {
      cohort: String(getCol(row, ["Cohort _month", "Cohort_month", "Cohort month"], 3)).trim().toUpperCase(),
      status: String(getCol(row, ["Status"], 4)).trim(),
      accountName: String(getCol(row, ["Account Name"], 1)).trim(),
      internalPoc: String(getCol(row, ["Internal _POC", "Internal_POC"], 5)).trim()
    });
  });

  // 5. Calculate ARR Target: Sum cohort ARR target (M0-M6) for all sellers tagged under each GL in Roaster
  const seenRoasterPairs = new Set();
  RAW_DATA.roaster.forEach(row => {
    const rawSellerId = String(getCol(row, ["Seller Id", "Seller ID"], 0)).trim();
    const sidNorm = normId(rawSellerId);
    if (!sidNorm || sidNorm === "seller id") return;

    const mainInfo = mainRefinedBySellerId.get(sidNorm) || {};
    const glRaw = getCol(row, ["GL", "GL Name", "Internal _POC"], 2) || mainInfo.internalPoc;
    const gmRaw = getCol(row, ["GM", "GM Name"], 3);
    const entry = ensureGL(glRaw, gmRaw);
    if (!entry) return;

    const pairKey = `${entry.key}::${sidNorm}`;
    if (seenRoasterPairs.has(pairKey)) return;
    seenRoasterPairs.add(pairKey);

    const sellerName = String(getCol(row, ["Seller Name"], 1) || mainInfo.accountName || "--").trim();
    const cohortRaw = mainInfo.cohort || "";
    const statusRaw = mainInfo.status || "Not in Main Sheet";

    const sellerArrTarget = getCohortArrTarget(cohortRaw);
    const sellerArrAchieved = arrBySellerId.get(sidNorm) || 0;

    entry.arrTarget += sellerArrTarget;
    entry.roasterSellers.push({
      sellerId: rawSellerId,
      sellerName,
      status: statusRaw,
      cohort: cohortRaw || "N/A",
      arrTarget: sellerArrTarget,
      arrAchieved: sellerArrAchieved
    });
  });

  glMap.forEach(entry => {
    const gcSum = arrByGlKey.get(entry.key) || 0;
    const roasterSellerSum = entry.roasterSellers.reduce((acc, s) => acc + s.arrAchieved, 0);
    entry.arrAchieved = gcSum > 0 ? gcSum : roasterSellerSum;
  });

  // 6. Spend / Live from SpendbyLive
  RAW_DATA.spendByLive.forEach(row => {
    const gcKey = normName(getCol(row, ["gc", "GC", "GL"], 0));
    const pct = parseNumber(getCol(row, ["monthly_avg_daily_spend_live_percent"], 3));
    if (gcKey && glMap.has(gcKey) && !isNaN(pct)) {
      const entry = glMap.get(gcKey);
      entry.spendLivePct = pct;
      entry.hasSpendLive = true;
    }
  });

  // 7. NPS from NPS subsheet
  RAW_DATA.nps.forEach(row => {
    const gcKey = normName(getCol(row, ["gc", "GC", "GL"], 0));
    if (gcKey && glMap.has(gcKey)) {
      const entry = glMap.get(gcKey);
      const rawNps = getCol(row, ["nps", "NPS"], 6);
      const npsVal = parseNumber(rawNps);
      const ratingsCount = parseNumber(getCol(row, ["sellers_with_rating"], 2)) || 0;
      entry.npsRatingsCount = ratingsCount;
      entry.npsScore = (!isNaN(npsVal) && String(rawNps).trim() !== "") ? npsVal : null;
    }
  });

  // 8. Apply Exact Multiplier Rules
  const results = [];
  glMap.forEach(entry => {
    if (!entry.gm && roasterGlToGm.has(entry.key)) {
      entry.gm = roasterGlToGm.get(entry.key);
    }

    const hitsPct = entry.hitsTarget > 0 ? (entry.hitsAchieved / entry.hitsTarget) * 100 : 0;
    const baseIncentivePct = hitsPct < 50 ? 0 : 25 * (hitsPct / 100);

    const arrPct = entry.arrTarget > 0 ? (entry.arrAchieved / entry.arrTarget) * 100 : 0;
    let arrMult = 0;
    let arrStatus = "Fails (<85%)";
    if (entry.arrTarget === 0) {
      arrMult = 0;
      arrStatus = "No Cohort Target (0×)";
    } else if (arrPct < 85) {
      arrMult = 0;
      arrStatus = "Fails (<85%)";
    } else if (arrPct < 150) {
      arrMult = 1;
      arrStatus = "85% – 149.9% (1×)";
    } else if (arrPct < 200) {
      arrMult = 1.25;
      arrStatus = "(150%) – 199.9% (1.25×)";
    } else {
      arrMult = 2;
      arrStatus = "≥ 2× (200%+) (2×)";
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
      slStatus = "60% – 80% (1×)";
    } else {
      slMult = 1.25;
      slStatus = "> 80% (1.25×)";
    }

    // NPS Multiplier
    let npsMult = 1;
    let npsStatus = "Unrated (1×)";
    if (entry.npsScore !== null) {
      if (entry.npsScore > 10) {
        npsMult = 1.25;
        npsStatus = "> 10 (1.25×)";
      } else if (entry.npsScore >= 0) {
        npsMult = 1;
        npsStatus = "0 – 10 (1×)";
      } else {
        npsMult = 0.5;
        npsStatus = "< 0 (0.5×)";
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

  COMPUTED_ROWS = results;
}

// Column Sorting Logic for Leaderboard
function toggleTableSort(sortKey) {
  if (TABLE_SORT.key === sortKey) {
    TABLE_SORT.dir = TABLE_SORT.dir === "asc" ? "desc" : "asc";
  } else {
    TABLE_SORT.key = sortKey;
    // Default ascending for text columns (GL, GM), descending for numeric metrics
    TABLE_SORT.dir = (sortKey === "name" || sortKey === "gm") ? "asc" : "desc";
  }
  updateSortHeaderUI();
  sortFilteredRows();
  renderTable();
}

function updateSortHeaderUI() {
  document.querySelectorAll(".sortable-th").forEach(th => {
    const key = th.getAttribute("data-sort-key");
    const ind = document.getElementById(`sort-ind-${key}`);
    if (key === TABLE_SORT.key) {
      th.classList.add("sort-active");
      if (ind) ind.textContent = TABLE_SORT.dir === "asc" ? "▲" : "▼";
    } else {
      th.classList.remove("sort-active");
      if (ind) ind.textContent = "⇅";
    }
  });

  const statusEl = document.getElementById("table-sort-status");
  if (statusEl) {
    const label = SORT_LABELS[TABLE_SORT.key] || TABLE_SORT.key;
    const dirText = TABLE_SORT.dir === "asc" ? "Asc" : "Desc";
    statusEl.textContent = `Sorted by: ${label} (${dirText})`;
  }
}

function getSortValue(row, key) {
  switch (key) {
    case "name":
      return (row.name || "").toLowerCase();
    case "gm":
      return (row.gm || "").toLowerCase();
    case "roasterSellers":
      return row.roasterSellers.length;
    case "spendLivePct":
      return row.hasSpendLive ? row.spendLivePct : -Infinity;
    case "npsScore":
      return row.npsScore !== null ? row.npsScore : -Infinity;
    default:
      return typeof row[key] === "number" ? row[key] : 0;
  }
}

function sortFilteredRows() {
  const { key, dir } = TABLE_SORT;
  const mult = dir === "asc" ? 1 : -1;

  FILTERED_ROWS.sort((a, b) => {
    const valA = getSortValue(a, key);
    const valB = getSortValue(b, key);

    // Keep missing/unrated metrics (-Infinity) at the bottom regardless of asc/desc
    if (valA === -Infinity && valB === -Infinity) return a.name.localeCompare(b.name);
    if (valA === -Infinity) return 1;
    if (valB === -Infinity) return -1;

    if (typeof valA === "string" && typeof valB === "string") {
      if (!valA && !valB) return a.name.localeCompare(b.name);
      if (!valA) return 1;
      if (!valB) return -1;
      const cmp = valA.localeCompare(valB);
      return cmp !== 0 ? cmp * mult : a.name.localeCompare(b.name);
    }

    if (valA !== valB) {
      return (valA - valB) * mult;
    }
    return a.name.localeCompare(b.name);
  });
}

// Populate Current Month, GM/Team (from Roaster), and GL dropdown options
function populateFilterOptions() {
  const monthSelect = document.getElementById("month-filter");
  const curKey = getCurrentMonthKey();
  const curLabel = new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" });
  monthSelect.innerHTML = `<option value="${curKey}">${curLabel} (Current Month)</option>`;
  monthSelect.value = curKey;

  computeIncentives();

  const gmSelect = document.getElementById("gm-filter");
  const prevGm = gmSelect.value;
  const gmMap = new Map();
  COMPUTED_ROWS.forEach(r => {
    if (r.gm) {
      const k = normName(r.gm);
      if (!gmMap.has(k)) gmMap.set(k, r.gm);
    }
  });
  const sortedGms = Array.from(gmMap.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  gmSelect.innerHTML = `<option value="ALL">All GMs (${sortedGms.length})</option>` +
    sortedGms.map(([k, lbl]) => `<option value="${k}">${lbl}</option>`).join("");
  if (prevGm && (prevGm === "ALL" || gmMap.has(prevGm))) {
    gmSelect.value = prevGm;
  } else {
    gmSelect.value = "ALL";
  }

  populateGlDropdown();
}

function populateGlDropdown() {
  const gmFilter = document.getElementById("gm-filter").value;
  const glSelect = document.getElementById("gl-filter");
  const prevGl = glSelect.value;

  const glCandidates = COMPUTED_ROWS
    .filter(r => gmFilter === "ALL" || normName(r.gm) === gmFilter)
    .sort((a, b) => a.name.localeCompare(b.name));

  glSelect.innerHTML = `<option value="ALL">All GLs (${glCandidates.length})</option>` +
    glCandidates.map(r => `<option value="${r.key}">${r.name}</option>`).join("");

  if (prevGl && (prevGl === "ALL" || glCandidates.some(r => r.key === prevGl))) {
    glSelect.value = prevGl;
  } else {
    glSelect.value = "ALL";
  }
}

function onGmFilterChange() {
  populateGlDropdown();
  applyFiltersAndRender();
}

function applyFiltersAndRender() {
  computeIncentives();

  const gmFilter = document.getElementById("gm-filter").value;
  const glFilter = document.getElementById("gl-filter").value;
  const qualFilter = document.getElementById("qual-filter").value;

  FILTERED_ROWS = COMPUTED_ROWS.filter(row => {
    if (gmFilter !== "ALL" && normName(row.gm) !== gmFilter) return false;
    if (glFilter !== "ALL" && row.key !== glFilter) return false;
    if (qualFilter === "QUALIFIED" && row.finalIncentivePct <= 0) return false;
    if (qualFilter === "DISQUALIFIED" && row.finalIncentivePct > 0) return false;
    return true;
  });

  sortFilteredRows();
  updateSortHeaderUI();
  renderKPIs();
  renderCharts();
  renderTable();
}

function renderKPIs() {
  const rows = FILTERED_ROWS;
  const totalGLs = rows.length;

  const totalHitsAch = rows.reduce((s, r) => s + r.hitsAchieved, 0);
  const totalHitsTgt = rows.reduce((s, r) => s + r.hitsTarget, 0);
  const hitsPct = totalHitsTgt > 0 ? (totalHitsAch / totalHitsTgt) * 100 : 0;

  const totalArrAch = rows.reduce((s, r) => s + r.arrAchieved, 0);
  const totalArrTgt = rows.reduce((s, r) => s + r.arrTarget, 0);
  const arrPct = totalArrTgt > 0 ? (totalArrAch / totalArrTgt) * 100 : 0;
  const totalRoasterSellers = rows.reduce((s, r) => s + r.roasterSellers.length, 0);

  const slRows = rows.filter(r => r.hasSpendLive);
  const avgSl = slRows.length > 0 ? slRows.reduce((s, r) => s + r.spendLivePct, 0) / slRows.length : 0;
  const slPassCount = slRows.filter(r => r.spendLivePct >= 60).length;

  const npsRows = rows.filter(r => r.npsScore !== null);
  const avgNps = npsRows.length > 0 ? npsRows.reduce((s, r) => s + r.npsScore, 0) / npsRows.length : null;
  const npsBoostCount = npsRows.filter(r => r.npsScore > 10).length;
  const totalRatedSellers = npsRows.reduce((s, r) => s + (r.npsRatingsCount || 0), 0);

  const avgInc = totalGLs > 0 ? rows.reduce((s, r) => s + r.finalIncentivePct, 0) / totalGLs : 0;
  const maxInc = totalGLs > 0 ? Math.max(...rows.map(r => r.finalIncentivePct)) : 0;

  document.getElementById("kpi-hits-achieved").textContent = formatNum(totalHitsAch);
  document.getElementById("kpi-hits-target").textContent = formatNum(totalHitsTgt);
  document.getElementById("kpi-hits-pct").textContent = `${hitsPct.toFixed(1)}%`;

  document.getElementById("kpi-arr-achieved").textContent = formatNum(Math.round(totalArrAch));
  document.getElementById("kpi-arr-target").textContent = formatNum(Math.round(totalArrTgt));
  document.getElementById("kpi-arr-pct").textContent = `${arrPct.toFixed(1)}%`;
  document.getElementById("kpi-roaster-sellers").textContent = `${totalRoasterSellers} Roaster sellers mapped`;

  document.getElementById("kpi-avg-sl").textContent = `${avgSl.toFixed(1)}%`;
  document.getElementById("kpi-sl-pass").textContent = `${slPassCount}/${slRows.length} ≥ 60%`;

  const avgNpsEl = document.getElementById("kpi-avg-nps");
  if (avgNps !== null) {
    avgNpsEl.textContent = avgNps.toFixed(1);
    avgNpsEl.className = avgNps > 10
      ? "text-2xl font-extrabold text-cyan-400"
      : (avgNps >= 0 ? "text-2xl font-extrabold text-white" : "text-2xl font-extrabold text-rose-400");
    document.getElementById("kpi-nps-boost").textContent = `${npsBoostCount}/${npsRows.length} > 10`;
    document.getElementById("kpi-nps-rated-label").textContent = `${totalRatedSellers} rated sellers`;
  } else {
    avgNpsEl.textContent = "—";
    avgNpsEl.className = "text-2xl font-extrabold text-slate-400";
    document.getElementById("kpi-nps-boost").textContent = "0 rated";
    document.getElementById("kpi-nps-rated-label").textContent = "no ratings yet";
  }

  document.getElementById("kpi-avg-incentive").textContent = `${avgInc.toFixed(2)}%`;
  document.getElementById("kpi-max-incentive").textContent = `Top: ${maxInc.toFixed(2)}%`;
}

// Horizontal Chart Slider & Drag-to-Scroll Helpers
function syncChartSliderState(wrapperId, sliderId, labelId, totalCount) {
  const wrapper = document.getElementById(wrapperId);
  const slider = document.getElementById(sliderId);
  const label = document.getElementById(labelId);
  if (!wrapper || !slider || !label) return;

  const maxScroll = Math.max(0, wrapper.scrollWidth - wrapper.clientWidth);
  if (maxScroll <= 2 || totalCount === 0) {
    slider.value = 0;
    slider.disabled = true;
    label.textContent = totalCount > 0 ? `All ${totalCount} GLs` : "0 GLs";
  } else {
    slider.disabled = false;
    const pct = (wrapper.scrollLeft / maxScroll) * 100;
    slider.value = Math.round(pct);
    const visibleRatio = wrapper.clientWidth / wrapper.scrollWidth;
    const visibleCount = Math.max(1, Math.round(totalCount * visibleRatio));
    const startIdx = Math.min(totalCount - visibleCount + 1, Math.floor((wrapper.scrollLeft / maxScroll) * (totalCount - visibleCount)) + 1);
    const endIdx = Math.min(totalCount, startIdx + visibleCount - 1);
    label.textContent = `${startIdx}–${endIdx} of ${totalCount} GLs`;
  }
}

function onChartSliderInput(wrapperId, sliderVal) {
  const wrapper = document.getElementById(wrapperId);
  if (!wrapper) return;
  const maxScroll = Math.max(0, wrapper.scrollWidth - wrapper.clientWidth);
  wrapper.scrollLeft = (parseFloat(sliderVal) / 100) * maxScroll;
}

function nudgeChartScroll(wrapperId, deltaPx) {
  const wrapper = document.getElementById(wrapperId);
  if (!wrapper) return;
  wrapper.scrollBy({ left: deltaPx, behavior: "smooth" });
}

function bindChartScrollInteractions(wrapperId, sliderId, labelId, getCountFn) {
  const wrapper = document.getElementById(wrapperId);
  if (!wrapper || wrapper.dataset.bound === "1") return;
  wrapper.dataset.bound = "1";

  wrapper.addEventListener("scroll", () => {
    syncChartSliderState(wrapperId, sliderId, labelId, getCountFn());
  });

  let isDown = false;
  let startX = 0;
  let startScrollLeft = 0;
  wrapper.addEventListener("mousedown", (e) => {
    isDown = true;
    startX = e.pageX - wrapper.offsetLeft;
    startScrollLeft = wrapper.scrollLeft;
  });
  window.addEventListener("mouseup", () => { isDown = false; });
  wrapper.addEventListener("mouseleave", () => { isDown = false; });
  wrapper.addEventListener("mousemove", (e) => {
    if (!isDown) return;
    e.preventDefault();
    const x = e.pageX - wrapper.offsetLeft;
    const walk = (x - startX) * 1.3;
    wrapper.scrollLeft = startScrollLeft - walk;
  });
}

// Render Both Interactive Sliding Two-Color Line Charts across ALL GLs
function renderCharts() {
  const chartRows = [...FILTERED_ROWS].sort((a, b) => a.name.localeCompare(b.name));
  const totalGLs = chartRows.length;
  const perGlWidthPx = 74;

  const slRatedRows = chartRows.filter(r => r.hasSpendLive);
  const currentAvgSl = slRatedRows.length > 0
    ? slRatedRows.reduce((sum, r) => sum + r.spendLivePct, 0) / slRatedRows.length
    : 0;
  document.getElementById("chart-sl-avg-badge").textContent = `${currentAvgSl.toFixed(1)}%`;

  const slWrapper = document.getElementById("spendLiveScrollWrapper");
  const slInner = document.getElementById("spendLiveInnerCanvas");
  const slMinWidth = Math.max(slWrapper.clientWidth || 500, totalGLs * perGlWidthPx);
  slInner.style.width = `${slMinWidth}px`;

  const arrWrapper = document.getElementById("arrScrollWrapper");
  const arrInner = document.getElementById("arrInnerCanvas");
  const arrMinWidth = Math.max(arrWrapper.clientWidth || 500, totalGLs * perGlWidthPx);
  arrInner.style.width = `${arrMinWidth}px`;

  const slXLabels = chartRows.map(r => [
    r.name.split(" ")[0],
    r.hasSpendLive ? `${r.spendLivePct.toFixed(1)}%` : "N/A"
  ]);

  const arrXLabels = chartRows.map(r => [
    r.name.split(" ")[0],
    formatNum(Math.round(r.arrAchieved))
  ]);

  // Chart 1: Current Date Avg Spend/Live (Y-Axis) vs Spend/Live of Every GL (X-Axis)
  const ctxSl = document.getElementById("spendLiveChart").getContext("2d");
  if (spendLiveChartInstance) spendLiveChartInstance.destroy();
  spendLiveChartInstance = new Chart(ctxSl, {
    type: "line",
    data: {
      labels: slXLabels,
      datasets: [
        {
          label: "Individual GL Spend / Live (%)",
          data: chartRows.map(r => r.hasSpendLive ? Number(r.spendLivePct.toFixed(2)) : 0),
          borderColor: "#10b981",
          backgroundColor: "rgba(16, 185, 129, 0.14)",
          borderWidth: 2.5,
          pointBackgroundColor: chartRows.map(r => !r.hasSpendLive ? "#64748b" : (r.spendLivePct >= currentAvgSl ? "#10b981" : "#f59e0b")),
          pointRadius: 4,
          pointHoverRadius: 6,
          tension: 0.3,
          fill: true
        },
        {
          label: `Current Date Avg Spend / Live (${currentAvgSl.toFixed(1)}%)`,
          data: chartRows.map(() => Number(currentAvgSl.toFixed(2))),
          borderColor: "#3b82f6",
          backgroundColor: "transparent",
          borderWidth: 2,
          borderDash: [6, 5],
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0
        }
      ]
    },
    options: {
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
          padding: 10,
          callbacks: {
            title: (items) => {
              const idx = items[0].dataIndex;
              const r = chartRows[idx];
              return `${r.name}${r.gm ? " (" + r.gm + ")" : ""}`;
            },
            label: (ctx) => {
              if (ctx.datasetIndex === 0) {
                const r = chartRows[ctx.dataIndex];
                return `GL Spend/Live: ${r.hasSpendLive ? r.spendLivePct.toFixed(2) + "%" : "N/A"}`;
              }
              return `Current Date Avg Spend/Live: ${currentAvgSl.toFixed(2)}%`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: "rgba(148, 163, 184, 0.08)" },
          ticks: {
            color: "#94a3b8",
            font: { size: 10 },
            autoSkip: false,
            maxRotation: 0,
            minRotation: 0
          }
        },
        y: {
          beginAtZero: true,
          suggestedMax: 100,
          grid: { color: "rgba(148, 163, 184, 0.08)" },
          ticks: {
            color: "#94a3b8",
            font: { size: 11 },
            callback: (val) => `${val}%`
          }
        }
      }
    }
  });

  // Chart 2: Total Cohort ARR (Y-Axis) vs ARR Achievement of Every GL (X-Axis)
  const ctxArr = document.getElementById("arrFulfillmentChart").getContext("2d");
  if (arrChartInstance) arrChartInstance.destroy();
  arrChartInstance = new Chart(ctxArr, {
    type: "line",
    data: {
      labels: arrXLabels,
      datasets: [
        {
          label: "ARR Achievement (GL)",
          data: chartRows.map(r => Math.round(r.arrAchieved)),
          borderColor: "#10b981",
          backgroundColor: "rgba(16, 185, 129, 0.14)",
          borderWidth: 2.5,
          pointBackgroundColor: "#10b981",
          pointRadius: 4,
          pointHoverRadius: 6,
          tension: 0.3,
          fill: true
        },
        {
          label: "Total Cohort ARR Target",
          data: chartRows.map(r => Math.round(r.arrTarget)),
          borderColor: "#3b82f6",
          backgroundColor: "transparent",
          borderWidth: 2,
          borderDash: [6, 5],
          pointBackgroundColor: "#3b82f6",
          pointRadius: 3.5,
          pointHoverRadius: 5.5,
          tension: 0.3
        }
      ]
    },
    options: {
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
          padding: 10,
          callbacks: {
            title: (items) => {
              const idx = items[0].dataIndex;
              const r = chartRows[idx];
              return `${r.name} (${r.roasterSellers.length} sellers)`;
            },
            label: (ctx) => {
              const r = chartRows[ctx.dataIndex];
              if (ctx.datasetIndex === 0) {
                return `ARR Achievement: ${formatNum(Math.round(r.arrAchieved))} (${r.arrPct.toFixed(1)}%)`;
              }
              return `Total Cohort ARR Target: ${formatNum(Math.round(r.arrTarget))}`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: "rgba(148, 163, 184, 0.08)" },
          ticks: {
            color: "#94a3b8",
            font: { size: 10 },
            autoSkip: false,
            maxRotation: 0,
            minRotation: 0
          }
        },
        y: {
          beginAtZero: true,
          grid: { color: "rgba(148, 163, 184, 0.08)" },
          ticks: {
            color: "#94a3b8",
            font: { size: 11 },
            callback: (val) => formatNum(val)
          }
        }
      }
    }
  });

  bindChartScrollInteractions("spendLiveScrollWrapper", "spendLiveSlider", "spendLiveRangeLabel", () => FILTERED_ROWS.length);
  bindChartScrollInteractions("arrScrollWrapper", "arrSlider", "arrRangeLabel", () => FILTERED_ROWS.length);
  requestAnimationFrame(() => {
    syncChartSliderState("spendLiveScrollWrapper", "spendLiveSlider", "spendLiveRangeLabel", totalGLs);
    syncChartSliderState("arrScrollWrapper", "arrSlider", "arrRangeLabel", totalGLs);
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
        <td class="py-3 px-4 text-slate-300">${r.gm || "—"}</td>
        <td class="py-3 px-4 text-right font-medium text-slate-200">${r.hitsAchieved} <span class="text-slate-500">/ ${r.hitsTarget}</span></td>
        <td class="py-3 px-4 text-right ${hitsBadge}">${r.hitsPct.toFixed(0)}%</td>
        <td class="py-3 px-4 text-right font-semibold text-blue-300">${r.baseIncentivePct.toFixed(2)}%</td>
        <td class="py-3 px-4 text-right text-slate-300">${r.roasterSellers.length}</td>
        <td class="py-3 px-4 text-right ${arrBadge}">${formatNum(Math.round(r.arrAchieved))} <span class="text-slate-500">/ ${formatNum(Math.round(r.arrTarget))}</span></td>
        <td class="py-3 px-4 text-center"><span class="px-2 py-0.5 rounded-md text-[11px] font-semibold ${getMultBadgeClass(r.arrMult)}">${r.arrMult}×</span></td>
        <td class="py-3 px-4 text-right text-slate-200">${slDisplay}</td>
        <td class="py-3 px-4 text-center"><span class="px-2 py-0.5 rounded-md text-[11px] font-semibold ${getMultBadgeClass(r.slMult)}">${r.slMult}×</span></td>
        <td class="py-3 px-4 text-right text-slate-200">${npsDisplay}</td>
        <td class="py-3 px-4 text-center"><span class="px-2 py-0.5 rounded-md text-[11px] font-semibold ${getMultBadgeClass(r.npsMult, true)}">${r.npsMult}×</span></td>
        <td class="py-3 px-4 text-right"><span class="px-2.5 py-1 rounded-lg text-xs ${finalClass}">${r.finalIncentivePct.toFixed(2)}% <span class="text-amber-400">*</span></span></td>
      </tr>
    `;
  }).join("");
}

// Drilldown Modal for a specific GL
function openDrilldownModal(glKey) {
  const row = COMPUTED_ROWS.find(r => r.key === glKey);
  if (!row) return;

  document.getElementById("modal-gl-name").textContent = row.name;
  document.getElementById("modal-gl-subtitle").textContent = `GM / Team: ${row.gm || "N/A"} · ${row.roasterSellers.length} Roaster Sellers Mapped · ${row.hitsAchieved} Current Month Handovers`;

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
      <div class="text-emerald-300 font-medium">Final Incentive <span class="text-amber-400">*</span></div>
      <div class="text-lg font-extrabold text-emerald-400 tabular-nums mt-0.5">${row.finalIncentivePct.toFixed(2)}%</div>
      <div class="text-[10px] text-amber-300/90">* Live prediction</div>
    </div>
  `;

  const roasterBody = document.getElementById("modal-roaster-body");
  if (row.roasterSellers.length === 0) {
    roasterBody.innerHTML = `<tr><td colspan="7" class="py-4 px-3 text-center text-slate-500">No sellers mapped under ${row.name} in Roaster subsheet.</td></tr>`;
  } else {
    roasterBody.innerHTML = row.roasterSellers.map(s => {
      const pct = s.arrTarget > 0 ? (s.arrAchieved / s.arrTarget) * 100 : 0;
      const pctCls = pct >= 85 ? "text-emerald-400 font-semibold" : "text-rose-400";
      return `
        <tr>
          <td class="py-2 px-3 font-mono text-[11px] text-slate-400">${s.sellerId}</td>
          <td class="py-2 px-3 text-white font-medium">${s.sellerName}</td>
          <td class="py-2 px-3 text-slate-300">${s.status}</td>
          <td class="py-2 px-3"><span class="px-2 py-0.5 rounded bg-slate-800 text-blue-300 font-semibold">${s.cohort}</span></td>
          <td class="py-2 px-3 text-right text-slate-300">${formatNum(s.arrTarget)}</td>
          <td class="py-2 px-3 text-right text-white font-medium">${formatNum(Math.round(s.arrAchieved))}</td>
          <td class="py-2 px-3 text-right ${pctCls}">${pct.toFixed(1)}%</td>
        </tr>
      `;
    }).join("");
  }

  const hitsBody = document.getElementById("modal-hits-body");
  if (row.hitSellers.length === 0) {
    hitsBody.innerHTML = `<tr><td colspan="4" class="py-4 px-3 text-center text-slate-500">No HIT 2 handovers recorded for ${row.name} in the current month.</td></tr>`;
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
      <span class="font-bold text-white">Simulated Final Incentive <span class="text-amber-400">*</span>:</span>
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

// Export Leaderboard to CSV (respects current column sort order)
function exportToCSV() {
  const headers = ["GL", "GM", "Hits Achieved", "Hits Target", "Hits %", "Base Incentive %", "Roaster Sellers", "ARR Achieved", "ARR Target", "ARR %", "ARR Multiplier", "Spend/Live %", "S/L Multiplier", "NPS", "NPS Multiplier", "Final Incentive % (* Prediction)"];
  const lines = [headers.join(",")];
  FILTERED_ROWS.forEach(r => {
    lines.push([
      `"${r.name}"`,
      `"${r.gm}"`,
      r.hitsAchieved,
      r.hitsTarget,
      r.hitsPct.toFixed(1),
      r.baseIncentivePct.toFixed(2),
      r.roasterSellers.length,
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
  a.download = `1-5K_Live_Monthly_Metrics_${new Date().toISOString().slice(0, 10)}.csv`;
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
  const headerSync = document.getElementById("header-last-sync");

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
      fetchSheetTabGviz(sheetId, T.ROASTER)
    ]);

    RAW_DATA = { target, mainRefined, hit2Handover, nps, arrAchieved, spendByLive, roaster };
    isLiveConnected = true;

    connBadge.className = "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30";
    connText.textContent = "Live Google Sheet";
    banner.classList.add("hidden");
    headerSync.textContent = `Synced ${new Date().toLocaleTimeString()}`;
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
    headerSync.textContent = "Snapshot Mode";
  } finally {
    refreshIcon.classList.remove("animate-spin");
    populateFilterOptions();
    applyFiltersAndRender();
  }
}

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

window.addEventListener("resize", () => {
  if (FILTERED_ROWS.length > 0) renderCharts();
});

document.addEventListener("DOMContentLoaded", () => {
  renderCohortRef();
  refreshAllData();
  setInterval(() => {
    if (isLiveConnected) refreshAllData();
  }, window.APP_CONFIG.AUTO_REFRESH_MS);
});
