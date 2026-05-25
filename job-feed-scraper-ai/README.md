# Job Feed Scraper AI 🧲

A **Manifest V3 Chrome extension** that scrapes public job listings from LinkedIn,
Indeed, Glassdoor, company career pages and generic job boards — then filters,
sorts, deduplicates, enriches (optional AI), and exports them.

Built with **TypeScript + React + Vite + TailwindCSS + @crxjs/vite-plugin**.

> ⚖️ **Use responsibly.** This tool only reads pages you can already see in your
> own browser. It performs **no credential handling, no private‑API calls, no
> auth bypass**, and uses gentle, rate‑limited, human‑like scrolling. Always
> respect each site's Terms of Service and `robots.txt`, and only scrape public
> data you are permitted to access.

---

## ✨ Features

| Area | What it does |
|------|--------------|
| **Scraping engine** | Content script + `MutationObserver` + human‑like auto‑scroll, multi‑site parser architecture, fallback selectors, retry queue with exponential backoff |
| **Sites** | LinkedIn, Indeed, Glassdoor (tuned parsers) + a **generic** parser (schema.org `JobPosting` JSON‑LD → DOM heuristics) for any public jobs page |
| **Fields** | title, company, location, salary, posted date, last date, employment type, experience level, work mode (remote/onsite/hybrid), skills, full description, recruiter, company website, apply URL, source URL, keyword matches, scrape time |
| **Dedup** | by canonical apply URL → site job id → `title+company+location` hash |
| **Filtering** | free‑text search, include/exclude keywords (match any/all), date presets (today / 24h / 7d / 30d), remote‑only, favorites‑only |
| **Sorting** | newest, oldest, company, salary, relevance |
| **AI (optional)** | summary, skill extraction, 0–100 match score, role tags (backend/frontend/devops/AI‑ML/…). Works **locally with zero config**, or via your own OpenAI/Anthropic key |
| **Export** | CSV, JSON, Excel (`.xlsx`) |
| **Storage** | `chrome.storage.local` — jobs, saved searches, keyword presets, export history, logs, queue |
| **Automation** | scheduled auto‑scrape (`chrome.alarms`), desktop notifications, keyword alerts |
| **UI** | React + Tailwind popup, dark/light/system theme, search bar, filter sidebar, job cards, pagination, loading states, progress indicator, toasts, analytics dashboard, activity logs |
| **Bonus** | persistent **retry queue**, **tab manager**, on‑demand host‑permission requests, standalone **Playwright** scraper |

---

## 🚀 Quick start

```bash
# 1. Install dependencies
npm install

# 2a. Dev mode (HMR) — loads an unpacked dev build into Chrome
npm run dev

# 2b. Production build → dist/
npm run build

# 3. (optional) Package for the Web Store
npm run zip          # creates dist.zip from dist/
```

### Load the extension into Chrome

1. Run `npm run build` (or `npm run dev`).
2. Open `chrome://extensions`.
3. Toggle **Developer mode** (top‑right).
4. Click **Load unpacked** and select the **`dist/`** folder.
5. Pin the extension and open the popup.

> In **dev mode** (`npm run dev`) Vite + crxjs write a live `dist/` with HMR;
> just point *Load unpacked* at `dist/` and it hot‑reloads as you edit.

### Using it

1. Paste a jobs URL (e.g. `https://www.linkedin.com/jobs/search/?keywords=react`)
   — or tick **Use current tab** to scrape the page you're already on.
2. (Optional) add comma‑separated keywords to tag matches, toggle **AI enrich**,
   and choose **Infinite scroll** (on by default — keeps scrolling until the
   feed ends or you stop it; uncheck to honor the Max jobs / Max scrolls caps).
3. Hit **Scrape**. Watch the progress strip; jobs stream into the list live. The
   button turns into a red **■ Stop** while running — click it (or **■ Stop** in
   the progress strip) to halt at any time.
4. Filter / sort via the search bar + ⚙ sidebar, then export to CSV/JSON/Excel.

> **Infinite scroll & Stop work on every page type.** Built‑in sites stream via
> the content script; generic pages are driven by a background step‑loop that
> checks your Stop request between scroll passes — so nothing runs away.

For non‑built‑in sites the extension asks for **host permission for that origin
only** the first time (least‑privilege) — accept the Chrome prompt.

---

## 🧱 Project structure

```
job-feed-scraper-ai/
├── manifest.config.ts        # MV3 manifest (typed, via crxjs)
├── vite.config.ts            # Vite + React + crxjs build
├── tailwind.config.js / postcss.config.js
├── tsconfig*.json
├── scripts/
│   ├── package-zip.mjs       # build → dist.zip
│   └── playwright-scrape.ts  # BONUS standalone headless scraper
└── src/
    ├── background/
    │   └── service-worker.ts # queue, messaging hub, alarms, notifications
    ├── content/
    │   ├── content-script.ts # entry; reacts to RUN/ABORT messages
    │   └── scraper-engine.ts # scroll + harvest + stream batches
    ├── parsers/              # multi-site parser architecture
    │   ├── base-parser.ts    #   shared selector/normalization logic
    │   ├── linkedin-parser.ts
    │   ├── indeed-parser.ts
    │   ├── generic-parser.ts #   JSON-LD + heuristics fallback
    │   └── parser-registry.ts
    ├── lib/                  # framework-agnostic modules
    │   ├── storage.ts  dedup.ts  filters.ts  export.ts  ai.ts
    │   ├── queue.ts  tab-manager.ts  scroll.ts  messaging.ts
    │   ├── url-utils.ts  sanitize.ts  logger.ts
    ├── hooks/                # useJobs, useSettings, useTheme, useToast
    ├── popup/                # React popup UI + components
    ├── options/              # React settings page
    ├── constants/  types/    # shared config + contracts
    ├── mock/sample-jobs.ts   # sample data for UI dev
    └── styles/index.css      # Tailwind layers
```

---

## 🏗️ Architecture

```
 ┌──────────┐  START_SCRAPE   ┌───────────────────┐  RUN_SCRAPE   ┌────────────────┐
 │  Popup   │ ───────────────▶│  Service worker   │ ─────────────▶│ Content script │
 │ (React)  │                 │  (queue + dedup)  │               │ (scraper engine)│
 │          │◀─ STATUS ───────│                   │◀─ BATCH ──────│  scroll+parse  │
 └────┬─────┘  JOBS_UPDATED   └─────────┬─────────┘  PROGRESS      └────────────────┘
      │ reads                           │ writes
      ▼                                 ▼
        chrome.storage.local  (jobs · settings · presets · logs · queue · history)
```

- **Serial queue** (`lib/queue.ts`): one scrape tab at a time + retry/backoff —
  intentionally "LinkedIn‑safe."
- **Tab manager** (`lib/tab-manager.ts`): requests the minimal host permission,
  opens a background tab, ensures the content script, cleans up after.
- **Parser registry** (`parsers/`): site‑specific parsers checked first, generic
  catch‑all last. Add a site by dropping in one `BaseParser` subclass.
- **Dedup** (`lib/dedup.ts`): stable id so re‑scrapes merge instead of duplicate.

---

## 🔒 Security & privacy

- **Least‑privilege permissions.** Only LinkedIn/Indeed/Glassdoor are pre‑granted;
  any other origin is requested **at runtime** via `optional_host_permissions`.
- **No HTML injection.** Scraped content is converted to plain text and rendered
  through React (auto‑escaped). `innerHTML` is never used on scraped data → no XSS.
- **URL validation.** Every user URL is checked (`http/https` only) before use.
- **API keys** (if you add one) live only in `chrome.storage.local` on your device
  and are sent only to the provider you choose.
- No analytics, no external telemetry, no background network calls beyond the
  page you ask it to scrape (+ your chosen AI provider, if enabled).

---

## 🤖 AI enrichment

Two interchangeable engines (`lib/ai.ts`):

- **Local (default, no key):** skill extraction from a curated lexicon, heuristic
  role tagging, and a keyword‑overlap match score. Runs instantly, offline.
- **Remote (optional):** bring your own **OpenAI** or **Anthropic** key in
  *Settings → AI* for higher‑quality 2‑sentence summaries. Falls back to local on
  any error, and remote calls are capped per run to control cost.

---

## 📦 Packaging for the Chrome Web Store

```bash
npm run build      # → dist/
npm run zip        # → dist.zip   (upload this in the Web Store dashboard)
```

> **Icons:** the manifest ships without icons so it builds out of the box (Chrome
> shows a default). To brand it, add `public/icons/16|32|48|128.png` and an
> `icons` + `action.default_icon` block in `manifest.config.ts`.

---

## 🧪 Bonus: headless Playwright scraper

A standalone Node scraper that mirrors the extension's logic for CI/batch use:

```bash
npm i -D playwright && npx playwright install chromium
npm run playwright:scrape -- "https://example.com/careers" out.json
```

---

## 🧰 npm scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Vite dev server + crxjs HMR (load `dist/` unpacked) |
| `npm run build` | Type‑check + production build to `dist/` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run zip` | Package `dist/` → `dist.zip` |
| `npm run playwright:scrape` | Run the bonus headless scraper |

---

## ⚠️ Disclaimer

This project is provided for **educational and authorized** use. Scraping some
sites (notably LinkedIn) may violate their Terms of Service. You are responsible
for ensuring your use is lawful and permitted. The authors assume no liability.
```
