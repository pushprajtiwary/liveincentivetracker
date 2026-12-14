# 1-5K Live Monthly Metrics Tracker

A real-time, dark-mode executive dashboard connected directly to your **LIVE INCENTIVE TRACKER** Google Sheet. Built for zero-hassle GitHub upload and instant Vercel / GitHub Pages deployment.

## Features & Calculation Logic

1. **November 2026 Reporting & `HIT2` in `Hits & Moved to Revenue`**
   - Defaults to **Nov 2026** (`2026-11`).
   - Calculates **Hits Achieved** from **HIT2** sellers in **`Hits & Moved to Revenue`** (with automatic fallback to `HIT 2 Handover` rows marked `Hits & Moved to Revenue`) mapped to each GL via `Roaster`.

2. **Interactive Leaderboard Column Sorting & Sliding Two-Color Curves**
   - Click any column title in the **Growth Lead Incentive Leaderboard** to sort ascending (`▲`) or descending (`▼`).
   - Interactive horizontally sliding two-color line curves compare **Current Date Avg Spend / Live vs Individual GL Spend / Live** and **Total Cohort ARR vs ARR Achievement** across all GLs.

3. **Roaster Subsheet GL & GM Mapping (`Roaster`)**
   - Uses `Roaster` (`Seller Id`, `Seller Name`, `GL`, `GM`) as the primary mapping between every GL, their GM / Team, and their assigned sellers (`Internal _POC = GC = GL`).

4. **Multipliers & Final Incentive `* Prediction`**
   - **Base Hits Incentive**: `< 50%` → `0%`; `≥ 50%` → `25% × (Hits Achieved / Hits Target)`.
   - **ARR Multiplier**: `< 85%` → `0×`; `85% – 149.9%` → `1×`; `150% – 199.9%` → `1.25×`; `≥ 200%` → `2×`.
   - **Spend / Live Multiplier**: `< 60%` → `0×`; `60% – 80%` → `1×`; `> 80%` → `1.25×`.
   - **NPS Multiplier**: `> 10` → `1.25×`; `0 – 10` (or unrated) → `1×`; `< 0` → `0.5×`.
