# LookUp — Know when to look up.

LookUp is a mobile-first AI cricket attention manager built for fans following live matches while working, studying, or commuting. Instead of buzzing on every dot ball and boundary, LookUp runs a deterministic win-probability and tension engine in the browser, stays silent during routine play, and taps you only when a delivery genuinely matters to **your** team, **your** players, and **your** chosen noise threshold.

---

## Key Features

- **3-Tap Onboarding (<20s)**: Pick the team you support, up to 3 "My Players" from the playing squads, and an alert mode (`Full Sweat >= 40`, `Casual >= 65`, `Ghost >= 85`). Persisted in `localStorage`.
- **Real IPL Win-Probability Model**: Trained on **1,185 IPL second-innings chases** (**137,887 deliveries**) from Cricsheet (`ipl_json.zip`) using L2-regularized logistic regression (`78.7%` validation accuracy). Coefficients are exported to `public/data/win-prob-model.json` and evaluated locally in the browser.
- **Deterministic Tension Engine (0–100)**: Combines win-probability swing, match closeness (weighted higher in the death overs), and personal player/milestone/hat-trick stake with a strict **3-ball cooldown** so alerts never stack.
- **Calm Quiet State vs. LOOK UP Alerts**: Intentional low-stimulation breathing quiet state (`"Nothing worth your eyes. I'll tap you."`) that snaps into a high-contrast Electric Lime alert card (`navigator.vibrate` + optional Web Audio chime) when tension crosses your threshold.
- **Replay Controls**: Play/pause ball-by-ball replay at `1x`, `5x`, `20x`, or **Jump to next big moment**. Includes the #1 most dramatic IPL chase plus 2 backup chases.
- **Catch Me Up & Ask the Match**: Grounded 3-sentence catch-up and live Q&A in **English**, **Hinglish** (Mumbai-college conversational), and **Hindi** via `/api/ai` (Gemini Flash), with build-time pre-cached alert lines (`public/data/ai-cache.json`) and fact-grounded offline fallbacks.
- **What You Missed + Shareable Card**: Top 5 moments ranked by tension and a downloadable `"I looked up at the right time"` PNG card rendered with `html-to-image`.

---

## Tech Stack

- **Frontend**: Vite, React 19, TypeScript, Tailwind CSS v4, Framer Motion, Lucide Icons, custom SVG gauge & sparkline, `html-to-image`
- **Data & ML**: Python (`numpy`) build script (`scripts/prepare.py`) processing Cricsheet IPL ball-by-ball JSON
- **AI Serverless**: Vercel Serverless Function at `api/ai.ts` calling Gemini Flash (`GEMINI_API_KEY` stored server-side only)

---

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **(Optional) Regenerate ML model & match data from Cricsheet**
   Requires Python 3.10+ and `numpy`:
   ```bash
   npm run prepare:data
   ```
   Pre-generated files are already committed in `public/data/`.

3. **Configure environment variables (for live Gemini API)**
   Create `.env.local` for Vercel CLI (`vercel dev`):
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
   *(Never commit `.env.local` or expose `GEMINI_API_KEY` with a `VITE_` prefix.)*

4. **Run locally**
   - Frontend only (uses pre-cached alerts + fact-grounded offline fallback for Catch Me Up / Ask):
     ```bash
     npm run dev
     ```
   - Full stack with `/api/ai` serverless function:
     ```bash
     npx vercel dev
     ```

---

## Deploy to Vercel

1. Push this repository to GitHub (or deploy directly via Vercel CLI).
2. Import the project in [Vercel](https://vercel.com) (Framework Preset: **Vite**).
3. *(Optional)* Add `GEMINI_API_KEY` in **Project Settings → Environment Variables** for live Gemini Flash responses (without it, LookUp runs seamlessly in keyless demo mode with pre-cached alerts and grounded instant recaps).
4. Or deploy directly from your terminal:
   ```bash
   npx vercel login
   npx vercel --prod
   ```

---

## Deploy to Render

This repo includes [render.yaml](file:///d:/dream11/render.yaml) and [server.mjs](file:///d:/dream11/server.mjs) for one-step Render deployment:

- **Option A — Web Service (Blueprint / Node):**
  1. Push this repo to GitHub.
  2. In [Render Dashboard](https://dashboard.render.com), click **New → Blueprint** (or **New → Web Service**).
  3. Set **Build Command:** `npm install && npm run build` and **Start Command:** `npm start`.
  4. *(Optional)* Add `GEMINI_API_KEY` in **Environment** if you want live Gemini Flash; otherwise keyless demo mode runs automatically.

- **Option B — Static Site (always-on, zero cold start):**
  1. In Render, click **New → Static Site**.
  2. **Build Command:** `npm install && npm run build`
  3. **Publish Directory:** `dist`
  4. Add a Rewrite rule: Source `/*` → Destination `/index.html`.
