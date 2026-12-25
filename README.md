# Smear Stack ($SMEAR) — Telegram Mini App

One-tap precision stacker built with React 19, TypeScript, Vite, HTML5 Canvas, Supabase leaderboard, and Vercel hosting. All 2D character sprites, eraser slabs, props, and stage sets are pre-sliced and compiled directly inside `src/assets/`.

## Quick Start

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

## Compiled 2D Assets (`src/assets/`)

All Nano Banana 2D assets are pre-processed into tight-cropped WebP sprites and imported directly as Vite ES modules (bundled into `dist/assets/` at build time):

- `src/assets/hero-set.webp` (1152×864 homepage 2D key set)
- `src/assets/stage-bg.webp` (756×1344 drafting grid gameplay backdrop)
- `src/assets/smear-idle.webp`, `smear-wobble.webp`, `smear-strain.webp`, `smear-defeat.webp`
- `src/assets/block-clean.webp`, `block-smudged.webp` (rendered with 3-slice scaling so ink corners never stretch)
- `src/assets/shavings-pile.webp`, `undo-note.webp`
- `public/favicon.png` & `public/og-card.jpg`

## Supabase Leaderboard Setup

1. Run `supabase/schema.sql` in your Supabase SQL Editor.
2. Copy `.env.example` to `.env.local` and set:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

## Vercel Deployment + Telegram Mini App

1. Push to GitHub and import into Vercel (Vite preset detected automatically via `vercel.json`).
2. Add environment variables in Vercel Project Settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `TELEGRAM_BOT_TOKEN` (enables server-side Telegram `initData` HMAC-SHA256 verification in `api/submit-score.ts`)
3. Open `@BotFather` -> `/newapp` (or Bot Settings -> Menu Button) and point it to your deployed `https://<your-app>.vercel.app`.
