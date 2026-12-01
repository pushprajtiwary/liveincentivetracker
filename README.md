# 1-5K Live Monthly Metrics Tracker

A real-time, dark-mode executive dashboard connected directly to your **LIVE INCENTIVE TRACKER** Google Sheet. Built for zero-hassle GitHub upload and instant Vercel / GitHub Pages deployment.

## Calculation & Roaster Mapping Logic

1. **Roaster Subsheet GL & GM Mapping (`Roaster`)**
   - Uses `Roaster` (`Seller Id`, `Seller Name`, `GL`, `GM`) as the primary mapping between every GL, their GM / Team, and their assigned sellers (`Internal _POC = GC = GL`).

2. **Hits Achievement & Base Meta Incentive (`Target` + `HIT 2 Handover`)**
   - Reads GL Hits Target from `Target`.
   - Counts `Seller ID` rows in `HIT 2 Handover` for the **Current Month** mapped to each GL via `Roaster`.
   - **Base Incentive %**: `< 50%` → `0%`; `≥ 50%` → `25% × (Hits Achieved / Hits Target)`.

3. **Cohort-Wise ARR Qualifier & Multiplier (`Roaster` + `main sheet - refined` + `ARR Achieved`)**
   - **ARR Target**: Maps every `Seller Id` tagged under a GL in `Roaster` to `main sheet - refined` to retrieve its `Cohort _month` (`M0`: `1859`, `M1`: `4035`, `M2`: `4960`, `M3`: `5824`, `M4`: `6647`, `M5`: `6971`, `M6`: `7435`) and sums across all sellers tagged under that GL.
   - **ARR Achieved**: Sums `average_arr_inr` from `ARR Achieved` for the GL/GC (`Internal _POC = GC = GL`).
   - **ARR Multiplier**:
     - `< 85%` Target → `0×` (Fails Qualifier)
     - `85% – 149.9%` → `1×`
     - `(150%) – 199.9%` → `1.25×`
     - `≥ 2× (200%+)` → `2×`

4. **Spend / Live & NPS Multipliers**
   - **Spend / Live**: `< 60%` → `0×`; `60% – 80%` → `1×`; `> 80%` → `1.25×`.
   - **NPS**: `> 10` → `1.25×`; `0 – 10` (or unrated) → `1×`; `< 0` → `0.5×`.

5. **Final Incentive `* Prediction`**
   - `Final Incentive % = Base Hits Incentive % × ARR Multiplier × Spend/Live Multiplier × NPS Multiplier`
