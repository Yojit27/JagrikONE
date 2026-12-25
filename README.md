# JagrikONE

**Live Demo Link---
-https://jagrikone.ai.studio

**Check. Report. Follow up.** — An independent civic-tech AI-powered cyber safety platform built by **Team Heisenbug**.

> **Independent Civic-Tech Disclaimer:** JagrikONE is an independent civic-tech prototype. It is **not** a government portal, is **not** affiliated with any law-enforcement agency, bank, or regulatory authority, and does **not** file complaints on your behalf. In prototype/demo mode, sample community reports and case timelines use illustrative data. If you have lost money or are in immediate danger, call **1930** (National Cyber Crime Helpline) or visit official government portals directly.

---

## Key Features

- **Home (Reports-First Workspace):** Browse anonymized public community warnings (`All Reports`), manage private drafts (`My Reports`), or launch `+ New Report` with screenshot evidence, voice-to-text input, GPS/manual location, and a mandatory English translation confirmation gate.
- **Check (Multi-Modal Scam Checker):** Analyze suspicious text messages, URLs, QR codes (`jsQR`), and screenshots (vision analysis), plus a dedicated **`Scam Call in Progress`** panic checklist mode.
- **Report & My Cases:** Guided incident assistant, severity classification engine, configurable authority routing (**1930 / NCRP**, **Chakshu**, **TRAI**, **RBI**, **SEBI**, **Sanchar Saathi**), 6-stage case-aware escalation ladder, and a private Evidence Vault with blur/redaction previews.
- **24-Hour Accumulation Rule:** New public community reports appear immediately and accumulate independent signals over a 24-hour window before bundle routing to the matched authority. **`CRITICAL`** money-lost incidents bypass the wait with instant **1930 Emergency** guidance.
- **Nearby Scams & Threat Map:** Defaults to a **`Within 500m`** GPS radius with an **`All cases`** toggle, collapsible *"Why Near Me?"* summary, Leaflet/OpenStreetMap map view with 3 analytical layers (density, velocity, similarity), and area/pincode privacy boundaries.
- **Awareness:** 7 Golden Rules, scam script library, quick quizzes, and a 5-module official YouTube Cyber Safety Course with the **Cyber Safety Graduate (`CG`)** badge.
- **Procedure & About:** Interactive 6-stage escalation ladder detail view and a plain-language *"Where We Draft & What We Draft"* routing table.
- **Help (Grounded Cyber-Safety Assistant):** Conversational help chatbot backed by Gemini with safety guardrails, secret blocking (never asks for OTPs/PINs/passwords), and instant emergency hand-off.
- **Profile, Notifications, Auth & Onboarding:** Sentinel status, 11 Cyber Safety badges, account controls, notification preferences, top-bar bell popover (24h bundle updates, ladder reminders, nearby corroborated alerts, unlocked badges), `Sign in` / `Create account` / `Google` / `Guest` auth screen, and a single-viewport first-time onboarding screen for newly registered accounts.
- **12 Indian Languages & Accessibility:** Full UI translation across 12 Indian languages (English, हिंदी, বাংলা, मराठी, తెలుగు, தமிழ், ગુજરાતી, ಕನ್ನಡ, മലയാളം, ਪੰਜਾਬੀ, ଓଡ଼ିଆ, اردو with RTL support), **Dark (Cordon Slate) / Light (Architectural Paper-Slate)** theme switching, and **Senior Mode** text scaling.

---

## AI Model Routing & Free-Tier Quota Design

All Gemini API calls run exclusively through server-side Express routes (`/api/*`) using `@google/genai`, with `store: false` and automatic local rule fallbacks if rate-limited (`429`) or unconfigured:

| Tier | Model / Engine | Used For | Notes |
| --- | --- | --- | --- |
| **Tier 0** | Local deterministic rules (`0ms`) | Static **1930** Emergency Guide, secret scrubbing, basic URL/pattern checks, offline fallbacks | Zero API cost, works offline |
| **Tier 1** | `gemini-3.5-flash-lite` (`MODEL_LITE`) | `/api/translate` (single & batch), `/api/incident-classify`, `/api/help-chat`, text/URL/QR `/api/check` | Lowest latency, highest free-tier allowance |
| **Tier 2** | `gemini-helium` (`MODEL_DEEP`, low thinking) | Screenshot vision & explicit Deep check inside `/api/check` | Reserved strictly for heavy visual/deep analysis |

Override defaults via server-side environment variables `MODEL_LITE` and `MODEL_DEEP` (never prefix with `VITE_`).

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Leaflet / OpenStreetMap, `jsQR`, Lucide icons + Material Symbols
- **Backend:** Node.js, Express (`server.ts` / `tsx`), `@google/genai`, `dotenv`
- **Database & Auth (Optional Dual-Mode):** `@supabase/supabase-js` (Postgres + PostGIS + `pgvector` + Auth + Private Storage + RLS) with automatic `localStorage` demo fallback when Supabase env vars are omitted

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   - Set `GEMINI_API_KEY` (server-only) for live Gemini scam checks, Help Assistant, and translation.
   - *(Optional)* Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (public `sb_publishable_...` or anon JWT key **only**). Leave them blank to run 100% in **Local Demo Mode** using `localStorage`.
3. **Run in development:**
   ```bash
   npm run dev
   ```
4. **Type-check & build for production:**
   ```bash
   npm run lint
   npm run build
   npm run start
   ```

### Optional Supabase Setup

When connecting a live Supabase project:
- Configure Postgres tables (`profiles`, `cases`, `community_reports`, `disputes`, etc.) with Row-Level Security (RLS) enabled on all tables.
- Expose public community reads strictly through an anonymized view (e.g., `public_community_reports`) that strips reporter IDs and exact coordinates.
- Create a private Storage bucket (`evidence-private`) for user evidence uploads.
- Add optional `theme` (`text`) and `onboarding_completed` (`boolean`) columns to `profiles` to sync appearance and first-time onboarding across devices.
- **Never** place a `sb_secret_` or `service_role` key in any `VITE_*` variable or frontend file — the app explicitly refuses secret/service-role keys on the client.

---

## Security & Privacy Highlights

- **Zero AI Dependency for Emergencies:** The full-screen **1930** Emergency Guide is 100% static and instant.
- **Server-Side Secret Isolation:** `GEMINI_API_KEY` is used only inside `server.ts` and never bundled to the browser.
- **Client-Side Secret Scrubbing:** Sensitive strings (OTPs, PINs, card/account-like patterns) are flagged and blocked before sending prompts to Gemini.
- **Dual-Mode Safe Supabase Client:** Refuses `sb_secret_` and legacy `service_role` JWTs on the frontend; enforces anonymized public views and private evidence storage intent.
- **Coarse Location Privacy:** Public map clusters snap to approximate area/pincode precision rather than exact user coordinates.

---

## Note on Browser Permissions

Camera (QR scan & evidence capture), microphone (voice-to-text dictation), and geolocation (`Within 500m` Threat Map filter) require **HTTPS** (or `http://localhost`) and may be restricted inside sandboxed preview iframes. Each feature degrades gracefully with manual upload, text input, or demo locality selection if permission is denied or unavailable.

---

## API Inventory Audit

To scan the codebase for external endpoints, model references, and browser APIs:

```bash
node scripts/audit-apis.mjs
```

---

## License

Released under the [MIT License](./LICENSE) — Copyright (c) 2026 **Team Heisenbug**.
