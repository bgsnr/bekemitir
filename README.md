# Backend kemitir

Backend API untuk pemantauan kekeringan berbasis Web GIS (proyek KKN). Menyajikan data geospasial untuk klien web (`webgiskemitir`) dan mobile (`appgiskemitir`) melalui prefix `/api/v1`.

## Teknologi

- **Runtime**: [Bun](https://bun.sh/) (runtime dan package manager; gunakan `bun`/`bunx`, bukan npm/yarn/pnpm)
- **Framework**: [Hono](https://hono.dev/)
- **Validasi**: [Zod](https://zod.dev/)
- **Basis data**: PostgreSQL + PostGIS (produksi) atau SQLite (pengembangan lokal)
- **Penyimpanan**: Cloudflare R2 (S3-compatible) atau penyimpanan lokal untuk pengujian
- **Tipe data spasial**: Vector tiles (MVT) via `ST_AsMVT`, raster disajikan sebagai PMTiles dari R2

## Fitur Utama

- REST API di bawah `/api/v1` dengan envelope JSON konsisten untuk sukses/gagal
- Autentikasi dual-client: cookie `HttpOnly` + `Secure` + `SameSite` untuk web, access token + refresh token untuk mobile
- Pelindungan: CORS berbasis allowlist, rate limiting, validasi body/param/query dengan Zod, batas ukuran body
- Layanan spasial: endpoint tiles MVT, ringkasan berbasis materialized view
- Pipeline impor asinkron: unggah `.zip` (shapefile) atau `.tif` melalui presigned URL → antrian `import_jobs` → worker memproses dengan GDAL/Tippecanoe/ogr2ogr
- Dokumentasi: `GET /api/v1/openapi.json` dan `GET /api/v1/docs` (Scalar)
- Health check: `GET /api/v1/health`

## Struktur Proyek

```
src/
├── index.ts        # Entrypoint Hono, mounting router, middleware global
├── config.ts       # Konfigurasi terpusat (validasi Zod)
├── routes/         # Router per resource (auth, layers, tiles, observations, imports, summaries)
├── middleware/     # auth, security/cors, rate-limit, error handling, validasi
├── db/             # Koneksi, migrasi, query
├── lib/            # Helper murni (tanpa coupling Hono/DB)
└── worker.ts       # Worker untuk memproses import_jobs (GDAL/CLI)
migrations/         # Migrasi SQL versi
tests/              # Pengujian dengan bun:test
data/               # Data lokal (SQLite/dev)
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
| `DB_PROVIDER` | `sqlite` (lokal) atau `postgres` (produksi) |
| `SQLITE_PATH` | Path file SQLite bila `DB_PROVIDER=sqlite` |
| `DATABASE_URL` | URL Postgres bila `DB_PROVIDER=postgres` |
| `JWT_SECRET` | Minimal 32 karakter untuk HMAC-SHA256 (wajib diganti di produksi) |
| `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_DAYS` | TTL token |
| `CORS_ORIGINS` | Daftar origin yang diizinkan (dipisah koma, tanpa `*` jika pakai credentials) |
| `R2_*`, `R2_PUBLIC_URL` | Konfigurasi Cloudflare R2 (opsional di lokal; bisa pakai storage lokal) |
| `LOCAL_UPLOAD_DIR` | Direktori upload lokal |

Catatan: file `.env` diabaikan oleh git. Jangan commit kredensial.

## Menjalankan

```bash
# Install deps (hanya bun)
bun install

# Development dengan hot reload
bun run dev

# Menjalankan server produksi
bun run start

# Menjalankan worker untuk impor asinkron
bun run worker

# Migrasi
bun run migrate

# Seed (jika tersedia)
bun run seed

# Typecheck
bun run typecheck

# Test
bun test
```

Server akan berjalan sesuai `PORT`. Endpoint health: `http://localhost:<PORT>/api/v1/health`. Dokumentasi: `http://localhost:<PORT>/api/v1/docs`.

## API

- Prefix: `/api/v1`
- Health: `GET /health`
- Docs: `GET /docs`, `GET /openapi.json`
- Router: `auth`, `layers`, `tiles`, `observations`, `imports`, `summaries`
- Storage lokal emulasi (dev): `GET /storage/*` tersedia jika R2 tidak dikonfigurasi; mendukung HTTP Range untuk PMTiles

Untuk detail skema/request/response, lihat `openapi.json` atau halaman docs.

## Catatan Pengembangan

- **SQL**: hanya parameterized query. Jangan bangun SQL dengan template literal/interpolasi string.
- **Spasial**: gunakan index GiST pada kolom geometry, filter dengan bounding box (`&&`/`ST_TileEnvelope`) sebelum operasi mahal.
- **Impor**: jangan proses shapefile/raster di HTTP handler — pakai worker + GDAL CLI.
- **Keamanan**: validasi di route boundary, rate limit endpoint sensitif, jangan log token/rahasia, simpan upload dengan nama UUID.
- **R2/PMTiles**: unggah langsung via presigned URL bila memungkinkan; raster disajikan sebagai PMTiles dari R2.
- **Row Level Security**: terapkan untuk tabel user-scoped dengan identity per sesi/konnek.
- **Konsistensi**: envelope JSON untuk sukses/error, paginasi untuk list, batasi `SELECT *`.

## Lisensi

Belum tercantum dalam repositori saat ini.  
Jika diperlukan, tambahkan informasi lisensi yang sesuai.
