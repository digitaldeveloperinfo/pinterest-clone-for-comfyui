# PinVault — ComfyUI Metadata Vault & Visual Prompt Library

**PinVault** adalah aplikasi galeri bergaya Pinterest untuk menyimpan hasil render **ComfyUI** lengkap dengan metadata otomatis (prompt, model, LoRA, seed, sampler, scheduler, dll.) sekaligus **library referensi prompt visual** (dari Pinterest, Pixiv, Civitai, dll.) sebagai pengganti catatan teks biasa di Obsidian.

Mendukung dua mode penyimpanan:
- **Mode Server (Direkomendasikan untuk VPS)** — Express + SQLite ringan (`node:sqlite`) + **Backblaze B2 / S3-compatible** dengan enkripsi **AES-256-GCM** sebelum file diunggah ke bucket.
- **Mode Browser-Only (Fallback)** — Otomatis menggunakan `IndexedDB` di browser saat server backend tidak aktif (misalnya saat hanya menjalankan `npm run dev`).

---

## Preview

> **Cara mengisi preview:** Taruh file screenshot kamu di folder `docs/screenshots/` dengan nama di bawah (atau langsung ganti link-nya dengan gambar yang di-drag & drop ke editor GitHub), lalu hapus tanda komentar HTML `<!-- ... -->` pada tag gambar.

### 1. Halaman Utama (Masonry Grid)
<!-- ![Home Masonry Grid](docs/screenshots/home-grid.png) -->
> _[ Placeholder Screenshot — Home / Masonry Feed dengan filter All, ComfyUI, References, Favorites & kategori ]_

### 2. Detail Pin & Metadata ComfyUI
<!-- ![Detail View Metadata ComfyUI](docs/screenshots/detail-comfyui.png) -->
> _[ Placeholder Screenshot — Tampilan detail gambar dengan Positive/Negative Prompt, Checkpoint, LoRA, Seed, Sampler, Scheduler & tombol Copy / Obsidian MD ]_

### 3. Upload Multi-Image & Progress Real-Time
<!-- ![Upload Multi-Image](docs/screenshots/upload-progress.png) -->
> _[ Placeholder Screenshot — Halaman Add Image bergaya Pixiv dengan ekstraksi metadata otomatis & progress bar upload real-time ke Backblaze B2 ]_

### 4. Referensi Prompt Visual & Board / Koleksi
<!-- ![Boards & References](docs/screenshots/boards-references.png) -->
> _[ Placeholder Screenshot — Koleksi Board, filter kategori, dan library referensi prompt visual ]_

### 5. Settings & Backup Terenkripsi (Backblaze B2)
<!-- ![Settings & Backups](docs/screenshots/settings-backup.png) -->
> _[ Placeholder Screenshot — Pengaturan tampilan & status backup database otomatis ke Backblaze B2 ]_

---

## Fitur Utama

- **Parser Metadata ComfyUI & A1111 Otomatis**
  - Membaca chunk metadata langsung dari file PNG hasil ComfyUI (mendukung workflow modern seperti Flux, MOSS, SDXL, LoraManager, subgraph, serta node sampler/scheduler terpisah).
  - Mengabaikan node yang di-mute/bypass dan menelusuri branch Switch/Boolean yang aktif agar prompt & teks tidak tercampur system prompt LLM.
  - Tidak menduplikasi file JSON workflow ke bucket secara default (`UPLOAD_RAW_WORKFLOWS=false`); PNG asli di `media/` tetap utuh sehingga metadata bisa diinspeksi langsung atau di-drag & drop ulang ke ComfyUI.
- **Visual Prompt Reference Library**
  - Simpan gambar referensi dari Pinterest, Pixiv, Civitai, atau sumber lain beserta prompt AI (mendukung paste gambar `Ctrl+V`).
  - Salin prompt sekali klik dan ekspor catatan lengkap ke format **Obsidian `.md`**.
- **Galeri Multi-Image ala Pixiv**
  - Upload banyak gambar sekaligus dalam satu pin, lengkap dengan metadata & prompt per gambar.
  - Navigasi thumbnail strip di halaman detail dengan fitur zoom dan unduh gambar asli.
- **CRUD & Urutkan Kategori**
  - Tambah, ubah, hapus, dan atur ulang urutan tab kategori sesuai kebutuhan.
- **Thumbnail WebP Ringan & Deduplikasi SHA-256**
  - Browser membuat thumbnail WebP otomatis (~50 KB, terenkripsi di `thumbs/`) agar grid tetap ringan dan cepat dimuat, sementara tampilan detail/zoom/download tetap memakai gambar asli.
  - Deduplikasi berbasis hash **SHA-256** (`HeadObject`) agar file identik tidak diunggah ulang ke Backblaze B2.
- **Progress Upload Real-Time (End-to-End)**
  - Upload menggunakan `multipart/form-data` (XHR) + **Server-Sent Events (SSE)** untuk menampilkan progress nyata mulai dari pengiriman ke server, enkripsi AES-256-GCM, hingga unggah ke Backblaze B2.
- **Enkripsi AES-256-GCM & Backup Otomatis**
  - Semua media, thumbnail, dan backup database dienkripsi di server menggunakan **AES-256-GCM** sebelum dikirim ke bucket S3/Backblaze B2.
  - Database SQLite dibackup otomatis ke bucket secara berkala dan dibatasi hanya menyimpan **N backup terakhir** (default `5`) agar storage tidak menumpuk.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons
- **Backend:** Express 4, Multer (memory-only, tanpa file sementara di disk VPS), built-in `node:sqlite` (`DatabaseSync`)
- **Storage:** Backblaze B2 / S3-compatible (`@aws-sdk/client-s3`) + Enkripsi AES-256-GCM (`node:crypto`)
- **Fallback Lokal:** IndexedDB di browser

---

## Prasyarat

- **Node.js v24+** (wajib untuk mode server karena memakai modul bawaan `node:sqlite`)
- **npm**
- *(Opsional tapi disarankan untuk VPS)* Akun **Backblaze B2** atau storage S3-compatible lainnya

---

## Struktur Penyimpanan di Bucket (S3 / Backblaze B2)

Dengan default `S3_PREFIX=pinvault/`:

```text
<bucket>/pinvault/
├── media/       # Gambar asli terenkripsi (<sha256>.<ext>.enc) — metadata PNG tetap utuh
├── thumbs/      # Thumbnail WebP terenkripsi (<sha256>.webp.enc) untuk loading grid cepat
├── backups/     # Backup otomatis SQLite terenkripsi (pinvault-db-*.db.enc), dibatasi retensi
└── workflows/   # Opsional — hanya dibuat jika UPLOAD_RAW_WORKFLOWS=true
```

---

## Cara Menjalankan

### 1. Install Dependencies

```bash
npm install
```

### 2. Konfigurasi `.env` (Untuk Mode Server + Backblaze B2)

Generate kunci enkripsi 256-bit terlebih dahulu:

```bash
npm run keygen
```

> **Penting:** Simpan output `ENCRYPTION_KEY` di tempat aman (misal password manager). Jika kunci ini hilang, file terenkripsi di Backblaze B2 **tidak dapat didekripsi kembali**.

Buat file `.env` di root project (jangan commit file `.env` ke Git, dan **hindari tanda kutip ganda berlebih** pada nilainya):

```env
PORT=3001
DATA_DIR=./data

# Kunci enkripsi hasil dari `npm run keygen`
ENCRYPTION_KEY=isi_dengan_64_karakter_hex

# Backblaze B2 (S3-Compatible)
# Contoh untuk region EU Central (eu-central-003):
S3_ENDPOINT=https://s3.eu-central-003.backblazeb2.com
S3_REGION=eu-central-003
S3_BUCKET=nama-bucket-kamu
S3_ACCESS_KEY_ID=isi_key_id
S3_SECRET_ACCESS_KEY=isi_application_key
S3_PREFIX=pinvault/
S3_FORCE_PATH_STYLE=true

# Pengaturan Backup & Storage
BACKUP_RETENTION_COUNT=5
BACKUP_INTERVAL_HOURS=24
BACKUP_ON_START=false
UPLOAD_RAW_WORKFLOWS=false

# Opsional: Token Bearer untuk mengunci akses API
# VAULT_API_TOKEN=isi_token_rahasia_panjang
```

### 3. Mode Development (Lokal)

Jalankan backend API dan Vite dev server secara terpisah:

```bash
# Terminal 1 — Backend API (http://localhost:3001)
npm run dev:server

# Terminal 2 — Frontend Vite (http://localhost:3000)
npm run dev
```

*(Jika hanya menjalankan `npm run dev` tanpa backend, aplikasi tetap berjalan menggunakan `IndexedDB` lokal di browser.)*

### 4. Mode Production (VPS)

Build frontend lalu jalankan server Express (satu port melayani API sekaligus hasil build `dist/`):

```bash
npm run build
npm start
```

Untuk menjaga server tetap hidup di VPS, gunakan process manager seperti **PM2**:

```bash
pm2 start "npm start" --name pinvault
pm2 save
```

> **Catatan Reverse Proxy (Nginx / Cloudflare Tunnel):** Arahkan domain/tunnel ke port `PORT` (default `3001`). Jika memakai Nginx, tambahkan `client_max_body_size 50M;` agar upload PNG berukuran besar dari ComfyUI tidak ditolak dengan error `413`.

---

## Variabel Environment

| Variabel | Default | Keterangan |
| :--- | :--- | :--- |
| `PORT` | `3001` | Port server Express |
| `DATA_DIR` | `./data` | Lokasi file database SQLite (`pinvault.db`) |
| `ENCRYPTION_KEY` | *(wajib jika S3 aktif)* | Kunci hex 64 karakter untuk enkripsi AES-256-GCM |
| `S3_ENDPOINT` | — | Endpoint S3-compatible (mis. `https://s3.eu-central-003.backblazeb2.com`) |
| `S3_REGION` | auto-detect / `us-east-1` | Region bucket (otomatis terdeteksi dari endpoint B2 jika kosong) |
| `S3_BUCKET` | — | Nama bucket S3 / Backblaze B2 |
| `S3_ACCESS_KEY_ID` | — | Application Key ID (B2) / Access Key |
| `S3_SECRET_ACCESS_KEY` | — | Application Key (B2) / Secret Key |
| `S3_PREFIX` | `pinvault/` | Folder prefix di dalam bucket |
| `S3_FORCE_PATH_STYLE` | `true` | Path-style addressing untuk kompatibilitas S3/B2 |
| `BACKUP_RETENTION_COUNT` | `5` | Jumlah backup terakhir yang dipertahankan di `backups/` (`1`–`20`) |
| `BACKUP_INTERVAL_HOURS` | `24` | Interval backup otomatis SQLite ke bucket (dalam jam) |
| `BACKUP_ON_START` | `false` | Set `true` untuk langsung membuat backup setiap server menyala |
| `UPLOAD_RAW_WORKFLOWS` | `false` | Set `true` jika ingin ikut menyimpan JSON workflow terpisah di `workflows/` |
| `VAULT_API_TOKEN` | *(kosong)* | Opsional: Bearer token (`Authorization: Bearer ...` atau `?token=...`) |

---

## Ringkasan API Endpoint

| Method | Endpoint | Fungsi |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Status server, mode storage, bucket, retensi backup, ukuran DB |
| `GET` | `/api/state` | Ambil seluruh state vault (pins, boards, categories, settings) |
| `PUT` | `/api/state` | Simpan state vault ke SQLite & bersihkan file yatim di B2 |
| `POST` | `/api/media/upload` | Upload file (`multipart/form-data`), enkripsi, deduplikasi SHA-256, simpan ke B2 (`?kind=thumb` untuk thumbnail) |
| `GET` | `/api/media/upload-progress/:uploadId` | Stream SSE progress enkripsi & upload server -> Backblaze B2 |
| `GET` | `/api/media?key=...` | Ambil & dekripsi media/thumbnail dari B2 |
| `GET` | `/api/raw?key=...` | Ambil & dekripsi JSON workflow (bila `UPLOAD_RAW_WORKFLOWS=true`) |
| `GET` | `/api/backups` | Daftar backup SQLite terenkripsi di bucket |
| `POST` | `/api/backups/run` | Picu backup SQLite manual ke bucket (dengan pruning otomatis) |

---

## Scripts & Pengujian

```bash
npm run lint       # Type-check TypeScript (tsc --noEmit)
npm run build      # Build production frontend ke dist/
npm start          # Jalankan server Express production
npm run dev:server # Jalankan backend dengan hot-reload (tsx watch)
npm run dev        # Jalankan frontend dev server (Vite)
npm run keygen     # Generate kunci enkripsi AES-256-GCM baru
```

Menjalankan unit test:

```bash
npx tsx --test src/utils/storeLogic.test.ts server/crypto.test.ts
```

---

## Catatan Keamanan & Troubleshooting

- **Jangan ekspos `npm run dev` ke internet di VPS:** Dev server Vite membuka banyak file watcher sekaligus dan rentan memicu error `EMFILE` / `502 Bad Gateway`. Selalu gunakan `npm run build && npm start`.
- **Backup & sinkronisasi:** Gunakan satu instance server pusat (`pinvault.db`) agar data antar perangkat tetap sinkron. Jangan lupa mengamankan `ENCRYPTION_KEY`.
- **Cek nama bucket & format `.env`:** Pastikan `S3_BUCKET` persis sesuai nama bucket di Backblaze B2, Application Key memiliki izin **Read and Write**, dan tidak ada tanda kutip ganda ekstra (misal `"eu-central-003""`).
- **Verifikasi koneksi:** Buka `http://localhost:3001/api/health` — pastikan `"mode": "s3-sqlite"` dan `"encryption": "aes-256-gcm"`.
