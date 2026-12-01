# 1-5K Live Monthly Metrics Tracker

A real-time, dark-mode executive dashboard connected directly to your **LIVE INCENTIVE TRACKER** Google Sheet. Built for zero-hassle GitHub upload and instant Vercel / GitHub Pages deployment.

## Features & Calculation Logic

1. **Interactive Leaderboard Column Sorting**
   - Click any column title in the **Growth Lead Incentive Leaderboard** (`GL (Roaster)`, `GM / Team`, `Hits (Ach / Tgt)`, `Hits %`, `Base %`, `Roaster Sellers`, `ARR (Ach / Tgt)`, `ARR Mult`, `Spend/Live`, `S/L Mult`, `NPS`, `NPS Mult`, `Final Incentive *`) to sort ascending (`▲`) or descending (`▼`).

2. **Interactive Sliding Two-Color Curves (All GLs)**
   - **Avg Spend / Live vs Individual GL Spend / Live**: Plots the current date team Avg Spend/Live (%) against every individual GL's Spend/Live (%) across a horizontally scrollable X-axis with a synced range slider.
   - **Total Cohort ARR vs ARR Achievement (Every GL)**: Plots each GL's summed Cohort ARR Target against their ARR Achievement (`average_arr_inr`) across a horizontally scrollable X-axis with a synced range slider.

3. **Roaster Subsheet GL & GM Mapping (`Roaster`)**
   - Uses `Roaster` (`Seller Id`, `Seller Name`, `GL`, `GM`) as the primary mapping between every GL, their GM / Team, and their assigned sellers (`Internal _POC = GC = GL`).

4. **Hits, Cohort ARR, Spend / Live & NPS Multipliers**
   - **Base Hits Incentive**: `< 50%` → `0%`; `≥ 50%` → `25% × (Hits Achieved / Hits Target)`.
   - **ARR Multiplier**: `< 85%` → `0×`; `85% – 149.9%` → `1×`; `150% – 199.9%` → `1.25×`; `≥ 200%` → `2×`.
   - **Spend / Live Multiplier**: `< 60%` → `0×`; `60% – 80%` → `1×`; `> 80%` → `1.25×`.
   - **NPS Multiplier**: `> 10` → `1.25×`; `0 – 10` (or unrated) → `1×`; `< 0` → `0.5×`.
