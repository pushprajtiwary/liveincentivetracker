# ShopDeck · Live Growth Lead Incentive Tracker

A real-time, dark-mode executive incentive dashboard connected directly to the **LIVE INCENTIVE TRACKER** Google Sheet (`11gX3aZIzRUSjXj6O7cPUaq50JOpEneh6xVfCv3s4D2M`). Built for zero-hassle GitHub upload and instant Vercel / GitHub Pages deployment.

## Features & Exact Calculation Logic

1. **Hits Achievement & Base Meta Incentive (`Target` + `HIT 2 Handover`)**
   - Reads GL Hits Target from the `Target` tab.
   - Counts `Seller ID` rows mapped under `GL Name` in `HIT 2 Handover` for the selected/current month.
   - **Base Incentive %**:
     - `< 50%` of Target → `0%`
     - `≥ 50%` of Target → `25% × (Hits Achieved / Hits Target)` (e.g., `80% → 20%`, `100% → 25%`, `120% → 30%`).

2. **Cohort-Wise ARR Qualifier & Multiplier (`main sheet - refined` + `ARR Achieved`)**
   - Filters `main sheet - refined` where Column E (`Status`) = `Hit in progress` and `Internal _POC` = GL/GC.
   - Maps each seller's `Cohort _month` to its numeric daily average ARR benchmark:
     - `M0`: `1859` | `M1`: `4035` | `M2`: `4960` | `M3`: `5824` | `M4`: `6647` | `M5`: `6971` | `M6`: `7435`
   - Compares total `average_arr_inr` from `ARR Achieved` against the GL's summed cohort ARR target:
     - `< 85%` → `0×` (Fails qualifier)
     - `85% to < 1.5×` → `1×`
     - `1.5× to < 2×` → `1.25×`
     - `≥ 2×` → `2×`

3. **Spend / Live Multiplier (`SpendbyLive`)**
   - Reads `monthly_avg_daily_spend_live_percent`:
     - `< 60%` → `0×` (Fails qualifier)
     - `60% – 80%` → `1×`
     - `> 80%` → `1.25×`

4. **NPS Multiplier (`NPS`)**
   - Reads `nps`:
     - `> 10` → `1.25×`
     - `0 – 10` (or unrated) → `1×`
     - `< 0` → `0.5×`

5. **Final Unlocked Incentive**
   - `Final Incentive % = Base Hits Incentive % × ARR Multiplier × Spend/Live Multiplier × NPS Multiplier`

---

## 2-Minute GitHub & Vercel Deployment

1. **Upload to GitHub**:
   - Extract this ZIP file.
   - Create a new repository on GitHub (e.g., `shopdeck-live-incentive-tracker`) and upload all extracted files (`index.html`, `styles.css`, `app.js`, `config.js`, `vercel.json`, `api/sheets.js`, `README.md`).
2. **Deploy on Vercel**:
   - Go to [vercel.com/new](https://vercel.com/new), import your GitHub repository, and click **Deploy** (no build command needed).
3. **Connect Live Google Sheet**:
   - **Option 1 (Fastest)**: In your Google Sheet, set *Share → Anyone with the link → Viewer*. The dashboard will immediately pull live updates every 60 seconds.
   - **Option 2 (Domain-Restricted `@shopdeck.com` / `@blitzscale.co`)**: Keep the sheet private to your Workspace org, paste a Google OAuth Web Client ID into `config.js` (`GOOGLE_CLIENT_ID`), and team members can sign in with their `@shopdeck.com` or `@blitzscale.co` Google account.
