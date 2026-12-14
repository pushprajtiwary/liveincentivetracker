# 1-5K Live Monthly Metrics Tracker

A real-time, dark-mode executive dashboard connected directly to your **LIVE INCENTIVE TRACKER** Google Sheet. Built for zero-hassle GitHub upload and instant Vercel / GitHub Pages deployment.

## Calculation & Data Source Logic

1. **Updated GL & GM List (`Roaster` Subsheet)**
   - Uses the **`Roaster`** subsheet (`Seller Id`, `Seller Name`, `GL`, `GM`) as the single source of truth for the active **GL & GM** roster and assigned seller portfolios (`Internal _POC = GC = GL`).

2. **Handover Accounts (`HIT 2 Handover` Subsheet)**
   - Pulls handover accounts (`Seller ID`, `Seller Name`, `HIT Date`, `GL Name`) directly from **`HIT 2 Handover`** for the selected month (defaulting to **NOV 2026**) and maps them to the active **`Roaster`** GLs.

3. **Cohort ARR Target (`main sheet - refined` with `Cohort _month = Cohort _month - 1` and `< M0 = 0`)**
   - Looks up each `Roaster` seller's `Cohort _month` in **`main sheet - refined`** and applies **`Cohort _month = Cohort _month - 1`**.
   - Any account with a cohort less than `M0` (`< M0`, such as `M0 → M-1`, `M-1`, or `< M0`) evaluates to **`0` ARR target**.
   - Benchmark table after shift: `< M0`: `0`, `M0`: `1859`, `M1`: `4035`, `M2`: `4960`, `M3`: `5824`, `M4`: `6647`, `M5`: `6971`, `M6`: `7435`.
   - Compares summed cohort targets against summed `average_arr_inr` in **`ARR Achieved`** (`< 85%` → `0×`; `85% – 149.9%` → `1×`; `150% – 199.9%` → `1.25×`; `≥ 200%` → `2×`).

4. **Spend / Live & NPS Multipliers**
   - **Base Hits Incentive**: `< 50%` → `0%`; `≥ 50%` → `25% × (Hits Achieved / Hits Target)`.
   - **Spend / Live Multiplier**: `< 60%` → `0×`; `60% – 80%` → `1×`; `> 80%` → `1.25×`.
   - **NPS Multiplier**: `> 10` → `1.25×`; `0 – 10` (or unrated) → `1×`; `< 0` → `0.5×`.
