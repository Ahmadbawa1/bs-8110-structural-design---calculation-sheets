# Public Deployment Guide — Bawa RCD Suite on Vercel

**Bawa RCD Suite** is a pure client-side React + TypeScript + Vite web application for **BS 8110-1:1997** reinforced concrete structural design and calculation sheets (`Slabs`, `Staircases`, `Beam Design`, `Columns`, `Footings`).

It requires **no authentication, no backend server, no database, and zero environment variables**.

---

## 1. Build & Runtime Settings (Pre-Configured in `vercel.json`)

- **Framework Preset**: Vite
- **Install Command**: `npm install` (clean peer dependencies, no flags needed)
- **Build Command**: `vite build`
- **Output Directory**: `dist`
- **Environment Variables**: None required

---

## 2. Step-by-Step Deployment to Vercel

### Step 1: Push Project to GitHub
Run from the project root:

```bash
git init
git add .
git commit -m "Deploy Bawa RCD Suite public BS 8110 design suite"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

### Step 2: Import into Vercel
1. Sign in at https://vercel.com.
2. Click **Add New → Project** and import your GitHub repository.
3. Confirm Vercel detects **Vite** (`buildCommand: vite build`, `outputDirectory: dist`) from `vercel.json`.
4. Leave **Environment Variables** empty.
5. Click **Deploy**.

Your public HTTPS URL (e.g., `https://bawa-rcd-suite.vercel.app`) will be live in under a minute.

---

## 3. Local Production Verification Commands

```bash
# 1. Clean dependency install (exact match to Vercel)
npm install

# 2. TypeScript type-check
npm run lint

# 3. BS 8110 structural engineering & KaTeX regression suite
npm test

# 4. Production build & local preview
npm run build
npm run preview
```

---

## 4. External Dependencies & Runtime Notes

- **Calculations & Diagrams**: 100% client-side TypeScript and SVG.
- **Math Equations (KaTeX)**: CSS and `.woff2` fonts are bundled directly inside `dist/assets/` (no external CDN dependency).
- **PDF Exports (`jsPDF` + `html-to-image`)**: Generated directly inside the user's browser and downloaded locally.
- **State Persistence**: Inputs live in browser memory while the session tab is open (refreshing resets inputs to default presets). Users save calculation sheets via **Export PDF** or **Copy Text**.
- **Hosting Tier**: Fits cleanly within Vercel's free Hobby plan for personal/non-commercial use (commercial use requires Vercel Pro).
