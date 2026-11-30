# Panduan Deployment Serverless (Vercel + Supabase) — Deploy-per-Tenant

Dokumen ini menjelaskan arsitektur **Hybrid-Ready Serverless Modular Monolith** untuk `photobooth-cloud-v2` dan langkah onboarding penyewa baru (*1 Penyewa = 1 Project Vercel + 1 Project Supabase*).

---

## 1. Arsitektur Modular Monolith (`frontend/`)

- `shared/`: Supabase clients (`client.ts`, `server.ts`, `storage.ts`), `config/env.ts`, dan `http/response.ts`.
- `modules/`:
  - `auth/`: Login admin/kasir & guard `requireAdmin`.
  - `session/`: State machine sesi, CRUD Supabase Postgres, & **Supabase Realtime** (`realtime.ts`).
  - `payment/`: DOKU Checkout/QRIS, webhook signature verifier, & voucher (tersimpan persisten di Postgres `payment_transactions`).
  - `finance/`: Aturan bagi hasil (`settlement_rules`), kalkulasi laba bersih, & export **Excel (`.xlsx`) / PDF (`.pdf`)** serverless.
  - `templates/`: Katalog 13 template, 4 layout Print Imposition (A–D), & upload custom PNG overlay ke Supabase Storage.
  - `imaging/`: Custom filter presets + **Client-side HTML5 Canvas Strip & 4R Imposition Composer**.
  - `ar/`: Katalog preset AR + **Client-side Canvas AR Overlay Engine**.
  - `hardware/`: **Adaptive Hardware Adapter** yang otomatis mendeteksi apakah **Local Hardware Agent (`localhost:8001`)** sedang aktif, atau berjalan 100% browser (**Webcam / HDMI Capture Card + Direct Silent Web Print**).
- `app/api/`: Thin Next.js Route Handlers yang meneruskan request ke `modules/*/public.ts`.

---

## 2. Langkah Provisioning Penyewa Baru (~5–10 Menit)

### Langkah 1: Buat Project Supabase Baru
1. Buka [Supabase Dashboard](https://supabase.com/dashboard) → **New Project** (misal `booth-penyewa-a`).
2. Buka **SQL Editor** dan jalankan secara berurutan:
   - `supabase/migrations/20261130000001_initial_schema.sql`
   - `supabase/storage.sql`
   - `supabase/seed.sql`
3. Salin **Project URL**, **anon public key**, dan **service_role secret key** dari *Project Settings → API*.

### Langkah 2: Deploy ke Vercel
1. Buka [Vercel Dashboard](https://vercel.com/new) → Import repositori Git ini.
2. Pada **Root Directory**, pilih **`frontend`**.
3. Isi Environment Variables (lihat `.env.example`):
   - `NEXT_PUBLIC_RUNTIME_MODE=serverless`
   - `NEXT_PUBLIC_BRAND_NAME=<Nama Brand Penyewa>`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `AUTH_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `CASHIER_USERNAME`, `CASHIER_PASSWORD`
   - `DOKU_CLIENT_ID`, `DOKU_SECRET_KEY`, `DOKU_MERCHANT_ID`, `DOKU_IS_PRODUCTION`
4. Klik **Deploy**.

### Langkah 3: Daftarkan Webhook DOKU
Pada dashboard DOKU penyewa, arahkan Notification URL ke:
```text
https://<domain-penyewa>.vercel.app/api/payment/doku/notify
```
*(Alias `/payment/doku/notify`, `/api/v1/payment/doku/notify`, dan `/v1.0/qr/qr-mpm-notify` juga otomatis diarahkan ke endpoint yang sama).*

---

## 3. Mode Kamera & Printer di Lapangan

- **Mode Default (100% Serverless — Tanpa Install)**:
  - Colokkan DSLR via **HDMI-to-USB Capture Card** (atau pakai Webcam), buka URL Vercel di Chrome dengan flag `--kiosk-printing`.
- **Mode DSLR USB (`gphoto2`) / Sony Wi-Fi Direct / CUPS Printer**:
  - Jalankan `hardware-agent` ringan di laptop/STB booth:
    ```bash
    uvicorn hardware-agent.app:app --host 0.0.0.0 --port 8001
    ```
  - Aplikasi Vercel akan otomatis mendeteksi `http://localhost:8001` melalui `modules/hardware/`.
