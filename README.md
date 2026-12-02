# Backend kemitir

Backend API untuk pemantauan kekeringan berbasis Web GIS (proyek KKN). Menyajikan data geospasial untuk klien web (`webgiskemitir`) dan mobile (`appgiskemitir`) melalui prefix `/api/v1`.

## Teknologi

- **Runtime**: [Bun](https://bun.sh/) (runtime dan package manager; gunakan `bun`/`bunx`, bukan npm/yarn/pnpm)
- **Framework**: [Hono](https://hono.dev/)
- **Validasi**: [Zod](https://zod.dev/)
- **Basis data**: PostgreSQL 16 + PostGIS 3.4 (pengembangan, tes, dan produksi)
- **Penyimpanan**: RustFS self-hosted (S3-compatible, container `rustfs`) atau folder lokal untuk dev/test
- **Tipe data spasial**: Vector tiles (MVT) via `ST_AsMVT`, raster disajikan sebagai PMTiles dari storage

## Fitur Utama

- REST API di bawah `/api/v1` dengan envelope JSON konsisten untuk sukses/gagal
- Autentikasi dual-client: cookie `HttpOnly` + `Secure` + `SameSite` untuk web, access token + refresh token untuk mobile
- Pelindungan: CORS berbasis allowlist, rate limiting, validasi body/param/query dengan Zod, batas ukuran body
- Layanan spasial: endpoint tiles MVT, ringkasan berbasis materialized view
- Import layer vektor oleh admin: `POST /api/v1/layers/import-geojson` (GeoJSON EPSG:4326, maks 10 MB, diproses langsung)
- Layer raster (orthofoto/DTM), dikonfigurasi sekali oleh tim teknis:
  1. Konversi `.tif` → `.pmtiles`: `docker compose --profile tools run --rm raster-tools rgb "/work/raw/<file>.tif" --slug <slug>`
  2. Unggah ke RustFS: `bun run storage:put uploads/pmtiles/<slug>.pmtiles`
  3. Daftarkan layer: `POST /api/v1/layers/register-pmtiles` lewat `http://localhost:3000/api/v1/docs` (login admin)
- Dokumentasi: `GET /api/v1/openapi.json` dan `GET /api/v1/docs` (Scalar)
- Health check: `GET /api/v1/health`

## Struktur Proyek

```
src/
├── index.ts          # Entrypoint Hono: middleware global + memasang routes di /api/v1
├── config/           # env.ts — konfigurasi terpusat (validasi Zod)
├── routes/           # <resource>.routes.ts — URL → middleware → controller; index.ts memasang semuanya
├── controllers/      # <resource>.controller.ts — terima request, panggil usecase, kirim respons
├── usecases/         # aturan bisnis, 1 file = 1 usecase (auth/, layer/, tile/, report/, …)
├── repositories/     # <tabel>.repository.ts — HANYA query SQL ter-parameter
├── validators/       # skema Zod per resource
├── entities/         # tipe/model domain
├── middlewares/      # auth, rateLimit, security, errorHandler
├── infrastructure/   # database/ (pool, migrate, seed), storage/ (RustFS/S3 + folder lokal), pmtiles/, cache/
├── utils/            # helper murni (crypto, tileMath, geojson, response, …)
└── openapi/          # sumber spesifikasi OpenAPI 3.1 (kode), dipecah per resource di paths/
docs/               # Dokumen untuk manusia (panduan repo web/app, design tokens)
openapi.json        # Hasil generate spec OpenAPI untuk tool luar/klien
migrations/         # Migrasi SQL berversi (1 file per tabel; dicatat di tabel schema_migrations)
tests/              # Pengujian dengan bun:test
data/               # Data mentah lokal (mis. GeoTIFF sumber, tidak di-commit)
uploads/            # Upload lokal untuk dev
```

## Persiapan Lingkungan

1. Salin `.env.example` menjadi `.env` dan sesuaikan nilainya.
2. Pastikan menggunakan [Bun](https://bun.sh/) terpasang.

Variabel penting (lihat `.env.example`):

| Variabel | Keterangan |
| --- | --- |
| `NODE_ENV` | `development` \| `test` \| `production` |
| `PORT` | Port server |
| `DATABASE_URL` | Akun database **API** (mis. `kemitir_app`, anggota grup `kemitir_rw`, tunduk RLS). Dibuat otomatis oleh `bun run migrate` |
| `MIGRATION_DATABASE_URL` | Akun **pemilik tabel** (`kemitir`) — hanya untuk `bun run migrate` & `bun run seed` |
| `TEST_DATABASE_URL`, `TEST_MIGRATION_DATABASE_URL` | Pasangan akun yang sama untuk `bun test`; nama database wajib berakhiran `_test` |
| `JWT_SECRET` | Minimal 32 karakter untuk HMAC-SHA256 (wajib diganti di produksi) |
| `GOOGLE_CLIENT_IDS` | Client ID OAuth Google (tipe *Web application*) yang dipakai app sebagai `webClientId`; token Google warga diverifikasi terhadap nilai ini. Kosong = `POST /auth/google` membalas 503 |
| `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_DAYS` | TTL token |
| `REFRESH_GRACE_WINDOW_SECONDS` | Toleransi (detik) pemakaian ulang refresh token lama saat request paralel / sinyal lemah |
| `TRUST_PROXY` | `true` bila API di belakang Nginx/Cloudflare, agar rate limit memakai IP asli klien |
| `CORS_ORIGINS` | Daftar origin yang diizinkan (dipisah koma, tanpa `*` jika pakai credentials) |
| `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET` | RustFS (juga login console `http://localhost:9001`). Kosongkan `S3_ENDPOINT` untuk folder lokal saja |
| `STORAGE_PUBLIC_URL` | Prefix URL file untuk klien (`<API>/api/v1/storage`) |
| `S3_REGION` | Region SigV4 (RustFS: `us-east-1`) |
| `LOCAL_UPLOAD_DIR` | Folder penyimpanan bila `S3_ENDPOINT` kosong |
| `MAP_*` | Nilai cadangan kamera & terrain peta 3D bila tabel `map_settings` kosong; normalnya diatur admin lewat `PATCH /api/v1/map-config` |

Catatan: file `.env` diabaikan oleh git. Jangan commit kredensial.

## Menjalankan

```bash
# Install deps (hanya bun)
bun install

# Nyalakan PostgreSQL + PostGIS (wajib untuk dev & test) dan RustFS (storage foto & .pmtiles)
docker compose up -d db rustfs
bun run storage:init   # buat bucket sekali

# Development dengan hot reload
bun run dev

# Menjalankan server produksi
bun run start

# Migrasi: hanya menjalankan file migrations/ yang belum tercatat di schema_migrations
bun run migrate
# Perubahan skema baru = file baru, mis. migrations/0027_tambah_kolom_debit_ke_water_sources.sql

# Seed (jika tersedia)
bun run seed
# Artikel contoh + foto sampul (seed-assets/articles/ → RustFS photos/articles/), setelah seed
bun run seed:articles

# Typecheck
bun run typecheck

# Test (database TEST_DATABASE_URL dibuat ulang dari nol tiap run, tabel dikosongkan setiap tes)
bun test
```

Server akan berjalan sesuai `PORT`. Endpoint health: `http://localhost:<PORT>/api/v1/health`. Dokumentasi: `http://localhost:<PORT>/api/v1/docs`.

## API

- Prefix: `/api/v1`
- Health: `GET /health`
- Docs: `GET /docs`, `GET /openapi.json`
- Router: `auth`, `map-config`, `layers`, `tiles`, `raster-tiles`, `reports`, `summaries`, `storage`
- Peran: pengunjung (`anon`, tanpa login), **warga** (login Google di app, mengirim laporan), **admin** (login email + kata sandi di web, memverifikasi laporan)
- Laporan warga: `POST /reports/sync` (warga) → status `terkirim` → admin `PATCH /reports/:id/status` (`diverifikasi` / `ditolak` + alasan) → hanya laporan terverifikasi tampil di `GET /reports`, tile `laporan`, dan ringkasan (lokasi publik dikaburkan ±50 m)
- Storage: `GET /storage/*` (pmtiles/ & photos/) dari RustFS atau folder lokal; mendukung HTTP Range untuk PMTiles

Untuk detail skema/request/response, lihat `openapi.json` atau halaman docs.

## Catatan Pengembangan

- **SQL**: hanya parameterized query. Jangan bangun SQL dengan template literal/interpolasi string.
- **Spasial**: gunakan index GiST pada kolom geometry, filter dengan bounding box (`&&`/`ST_TileEnvelope`) sebelum operasi mahal.
- **Impor**: vektor hanya GeoJSON EPSG:4326 (≤ 10 MB) yang diproses langsung di request; raster dikonversi offline ke PMTiles, tidak pernah di server API.
- **Keamanan**: validasi di route boundary, rate limit endpoint sensitif, jangan log token/rahasia, simpan upload dengan nama UUID.
- **Storage/PMTiles**: hanya backend yang mengakses RustFS (port 9000/9001 hanya di 127.0.0.1); klien unggah foto & baca file lewat API.
- **Row Level Security**: terapkan untuk tabel user-scoped dengan identity per sesi/konnek.
- **Konsistensi**: envelope JSON untuk sukses/error, paginasi untuk list, batasi `SELECT *`.

## Lisensi

Belum tercantum dalam repositori saat ini.  
Jika diperlukan, tambahkan informasi lisensi yang sesuai.
