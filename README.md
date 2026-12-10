# AI Investing Crew

[English](README.md) | [繁體中文](README.zh-TW.md)

A multi-agent BYOK chat app bundled with distilled persona skills for Taiwan finance commentary — bring your own keys, pick several persona agents, and watch them discuss in parallel.

## What it does

- **Multi-agent discussion (BYOK):** select multiple persona skills and they run in parallel as sub-agents against your own model keys (OpenAI, Anthropic, Google, or any OpenAI-compatible endpoint with a custom base URL), then a host agent fans in and streams a synthesized reply. One shared model setting serves all agents.
- **Mountable persona skills:** in Settings, point the app at a local `skills/<name>/` folder and it loads the Markdown files as that agent's persona.
- **Built-in defaults:** Architect / Product Manager / Devil's Advocate personas ship with the app (`app/src/lib/defaults.ts`).
- **Extras:** image uploads (PNG/JPEG/WebP/GIF, 5 MB, up to 4 per turn), key-free web search/fetch tools, a research stage, a thinking drawer, and BGM/SFX. Note: app settings and keys also sync to a local `.data/settings.json` — that directory must never be committed (see `.gitignore`).
- **9 finance persona skills** under `skills/` (see catalog below), distilled from public sources.

## Quick start

### App

Requires Node.js 20+.

```bash
cd app
npm install
npm run dev        # development server (Turbopack)
```

Open http://localhost:3000 (port 3000). Production:

```bash
npm run build
npm start
```

Other commands: `npm run lint`, `npx tsc --noEmit`. On Windows, `app/start.bat` also works (finds a free port from 3000 upward; `--prod` builds first).

**No server environment variables needed.** This app has no `.env`; `app/.env.example` exists only as a note. Bring your own keys: enter them in the in-app Settings UI — they are stored in your browser's localStorage and sent to the app's own API routes per request. Never commit keys or `.data/`.

### Skills

- **In the app:** go to Settings → skill folder, select a `skills/<name>/` folder (e.g. `skills/leon888-pangan/`), and it becomes a selectable persona agent.
- **Standalone:** any agent that reads `SKILL.md` can load a folder directly — open `skills/<name>/SKILL.md` and follow its instructions and `references/`.

## Repository layout

| Folder | What it is |
| --- | --- |
| `app/` | The main application (本体) — Next.js 15 + React 19 + Tailwind 4 + Vercel AI SDK 5 multi-agent BYOK chat. See `app/AGENTS.md` and `app/HANDOVER.md`. |
| `skills/` | Nine distilled persona skills, one folder each (`SKILL.md` + `references/`). Usable in the app or standalone. |
| `pipeline/` | Rebuild tooling — Python scripts that scraped and distilled the source material into `skills/`. Not turnkey (see below). |

## Skills catalog

| Folder | Display name | Focus |
| --- | --- | --- |
| `leon888-pangan` | leon888 盤感 (Li Yong-nian) | Taiwan equity "market feel" system: price/volume/K-lines, foreign-investor flows, cross-market links, if-then playbooks, daily training SOP (distilled from 208 videos). |
| `guo-zherong-alt` | Guo Zherong | Daily live market commentary, entry/exit discipline, long-term 0050 saving, risk control and the advisory-marketing boundary. |
| `haoge-finance-alt` | Haoge Finance | Daily pre-market macro read: rates, FX, monetary conditions, explained in plain language. |
| `xiaochan-talk-alt` | XiaoChan Talk | World economic history and financial institutions, told as vivid narrative (small corpus: 5 videos). |
| `chen-kunren-alt` | Chen Kun-ren | Risk first, no leverage, three kinds of drawdowns, red/yellow/green traffic-light holding SOP. |
| `zrbros-alt` | ZRBros | ETF dividends, active ETFs, expense-ratio comparison, financial-literacy education (7 videos in window). |
| `qubo-dr-k-class-alt` | Dr. K Class (Qubo) | Semiconductor processes, advanced packaging, AI compute power — technology explainer lens. |
| `finance-compass-hub` | Finance Compass (hub) | Six-way methodology compass: positioning/comparison, per-source register, misuse warnings (347-source index). |
| `li-zhenyu-macro-alt` | Li Zhen-yu (macro) | Chief-economist view: business cycle, rates and liquidity, AI industry totals (news + posts, no video). |

English display names above are translations; each skill's own `SKILL.md` carries its authoritative name and scope.

## How the skills were built

Each skill was distilled from public material — video transcripts and news/post text — into a `SKILL.md` plus `references/` (methodology, source register, sources-and-limits), attributed per source. The Python pipeline in `pipeline/` produced them: channel scrapers (subtitles/Whisper transcripts with checkpoints), batch preparation, topic merging, source-register builders, and verification scripts.

Honest scope note: `pipeline/` is rebuild tooling, not turnkey. It depends on Skill_Seekers, yt-dlp, ffmpeg and faster-whisper, plus an unpublished `data/` directory of raw transcripts — none of which ship in this repo.

## Disclaimer

Not investment advice; educational only. Persona skills simulate public commentators' frameworks for discussion and learning — quotes are attributed in each skill's `sources-limits` reference, and nothing here is a recommendation to buy or sell any security.

Maintained by [ricky5932TW](https://github.com/ricky5932TW).
