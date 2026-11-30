# Integrasi Google Drive 5 TB & Supabase Auth — Photobooth Cloud V2

Dokumen ini menjelaskan arsitektur teknis, keamanan, setup OAuth Consent Screen, dan alur upload resumable pada **Photobooth Cloud V2**.

---

## 1. Pembagian Tanggung Jawab Arsitektur

| Komponen | Peran |
| :--- | :--- |
| **Google Drive (Akun Google One Pribadi)** | Penyimpanan utama jangka panjang (`original`, `final`, `thumbnail`, `gif`). Menggunakan OAuth 2.0 Web Application Flow dengan scope `https://www.googleapis.com/auth/drive.file` (**bukan** Service Account). |
| **Supabase PostgreSQL & Auth** | Database metadata foto (`photos.storage_file_id`, `storage_folder_id`), manajemen device (`devices`), antrean upload (`upload_jobs`, `upload_logs`), integrasi terenkripsi (`storage_integrations`), audit log (`audit_logs`), serta autentikasi Admin/Kasir (`Supabase Auth` + `user_roles`). |
| **Vercel (Next.js Modular Monolith)** | Control plane: OAuth callback, pembuatan folder idempotent, pembuatan Google Drive Resumable Session URI, verifikasi hasil upload, dan proxy streaming privat Customer Gallery (`/api/gallery/[sessionId]/file/[fileId]`). **Binary foto tidak pernah melewati Vercel API.** |
| **Local Mini PC (`hardware-agent/`)** | Menangani kamera/printer fisik, menyimpan file sementara secara lokal, menjalankan **SQLite Persistent Upload Queue** (`upload_queue.py`), mengunggah chunk langsung ke Google Drive, melakukan retry dengan *exponential backoff*, dan hanya menghapus file lokal setelah terverifikasi `completed` melewati masa retensi. |

> **Auto-Switch Storage**: Saat Google Drive belum dihubungkan di `/admin` → Storage Manager, booth tetap berjalan menggunakan Supabase Storage bucket `photobooth-media`. Begitu Admin menghubungkan Google Drive, sesi baru **otomatis beralih ke Google Drive**.

---

## 2. Struktur Folder Otomatis di Google Drive

Modul `frontend/modules/storage/folderService.ts` membentuk dan meng-cache ID folder di tabel `storage_folders` berdasarkan `folder_key` unik agar tidak pernah membuat folder duplikat:

```text
SweetStudio/
├── Photobooth/
│   ├── Device-001/
│   │   └── 2026/
│   │       └── 11-November/
│   │           └── 30-November/
│   │               └── sess_xxxxxxxx/
│   │                   ├── original/
│   │                   ├── final/
│   │                   └── thumbnail/
│   └── Device-002/
└── System-Backup/
```

---

## 3. Setup Google Cloud OAuth Consent Screen (Wajib untuk Production)

Karena menggunakan akun **Google One pribadi** (bukan Google Workspace Shared Drive):

1. Buka [Google Cloud Console](https://console.cloud.google.com/) → Aktifkan **Google Drive API**.
2. Masuk ke **APIs & Services → OAuth consent screen**:
   - **User Type**: Pilih **External**.
   - **Publishing status**:
     - Selama status masih **Testing**, *refresh token* akan kedaluwarsa setiap **7 hari** dan hanya email di daftar *Test users* yang bisa login.
     - Untuk pemakaian production jangka panjang, ubah status ke **In production** (untuk akun pribadi yang sama, atau verifikasi scope `drive.file` bila diperlukan). Scope `https://www.googleapis.com/auth/drive.file` tergolong non-sensitive/per-file access sehingga proses review jauh lebih ringan dibanding `drive` penuh.
3. Masuk ke **Credentials → Create Credentials → OAuth client ID → Web application**:
   - Tambahkan **Authorized redirect URIs**:
     - `http://localhost:3000/api/storage/google/callback` (development)
     - `https://<domain-penyewa>.vercel.app/api/storage/google/callback` (production)
4. Salin `Client ID` & `Client Secret` ke environment variable server (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`).

---

## 4. Setup Database & Supabase Auth

1. Jalankan SQL migration berurutan di Supabase SQL Editor:
   - `supabase/migrations/20261130000001_initial_schema.sql`
   - `supabase/migrations/20261130000002_google_drive_storage.sql`
   - `supabase/storage.sql`
   - `supabase/seed.sql`
2. Buat akun Admin & Operator di **Supabase Dashboard → Authentication → Users**, lalu tetapkan role di tabel `public.user_roles`:
   ```sql
   INSERT INTO public.user_roles (user_id, role, display_name)
   VALUES ('<uuid-user-admin>', 'admin', 'Administrator (Owner)');
   ```
3. Generate `TOKEN_ENCRYPTION_KEY` (64-char hex / 32 byte) untuk enkripsi AES-256-GCM:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

---

## 5. Menjalankan Local Mini PC Upload Queue Agent

1. Di `/admin` → tab **Google Drive Storage**, daftarkan device baru (misal `Device-001`) dan salin `DEVICE_API_KEY`.
2. Set environment di Mini PC:
   ```env
   CLOUD_API_BASE_URL=https://<domain-penyewa>.vercel.app/api
   DEVICE_API_KEY=dryu_dev_xxxxxxxx...
   ```
3. Jalankan agent:
   ```bash
   uvicorn hardware-agent.app:app --host 0.0.0.0 --port 8001
   ```
4. Worker background akan otomatis menyambung ulang jika internet terputus (exponential backoff hingga 5 menit) dan melanjutkan antrean bila Mini PC restart.

---

## 6. Keamanan & Private Customer Gallery

- **Enkripsi Token**: `encrypted_access_token` dan `encrypted_refresh_token` dienkripsi memakai **AES-256-GCM** di `modules/storage/crypto.ts` dan disimpan pada tabel `storage_integrations` yang **tidak memiliki policy akses publik/anon** di Supabase RLS.
- **Customer Gallery Privat**:
  - Setiap sesi menghasilkan `gallery_access_token` acak 192-bit.
  - QR Code mengarah ke `/share/<sessionId>?t=<gallery_access_token>`.
  - Foto tidak pernah dijadikan public di Google Drive; pengiriman gambar dan unduhan (`?download=1`) melewati proxy `/api/gallery/[sessionId]/file/[fileId]` yang memverifikasi token sesi dan kepemilikan `storage_file_id`.
