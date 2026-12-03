# Live Deployment Guide (GitHub + Vercel)

This application supports **both**:
1. **Local / Shop PC Mode (`npm run dev`)**: Node.js + Express + SQLite + Socket.io (`localhost` & LAN Wi-Fi).
2. **Global Cloud Mode (Vercel Serverless)**: One permanent **Lifetime QR Code** (`https://your-app.vercel.app/share`) accessible from anywhere in the world!

---

## Step 1: Push to GitHub

```bash
git init
git add .
git commit -m "SMS Printing Service - QR Print Share & Admin Studio"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

---

## Step 2: Connect Ephemeral Privacy Store (Free Upstash Redis on Vercel)

Because Vercel Serverless Functions are stateless across requests and we prioritize **zero long-term data retention**, connect a free **Upstash Redis** database from the Vercel Marketplace so shared customer files auto-expire automatically after your configured privacy window (default: 2 hours).

1. Open [Vercel](https://vercel.com/) → **Add New Project** → Import your GitHub repository.
2. In your Vercel Project → **Storage / Marketplace** → Add **Upstash Redis** (Free tier). This automatically injects:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
3. Add these **Environment Variables** in Vercel Project Settings:
   - `ADMIN_PIN` = your private Admin PIN (e.g. `591315` or your custom PIN)
   - `ADMIN_SECRET` = any long random secret string for signing Admin sessions
4. Click **Deploy**!

---

## Step 3: Print Your One Lifetime QR Poster

1. Open your live site: `https://your-app.vercel.app/dashboard`
2. Log in with your **Admin PIN**.
3. Click **Shop & Lifetime QR** (`/dashboard/settings`).
4. Verify the **QR Code Host URL** shows `https://your-app.vercel.app` (encoding `https://your-app.vercel.app/share`).
5. Click **Download PNG** or **Print Poster** and stick it at your shop counter—this **one QR code works for life**!

---

## Privacy & Security Architecture

- **Single Admin Only**: Customer lists, uploaded files, edit studio, print dispatch, and delete endpoints all require a signed Admin Bearer token (`POST /api/admin/login`).
- **Zero Long-Term Data Retention**:
  - Every uploaded file and order automatically expires and deletes after your configured retention timer (`30m` – `6h`, default `2h`).
  - Toggle **Auto-Delete After Print** in `/dashboard` to wipe customer files the instant you click **Complete**.
  - Use the **Delete** button on any card or **Delete Completed** at any time for immediate removal.
- **Lossless Transfer**: Customer files (`PDF`, `JPG`, `PNG`, etc.) are uploaded as exact original bytes (`0%` downscaling/compression) and split into lossless chunks automatically if larger than `2.4 MB`.
