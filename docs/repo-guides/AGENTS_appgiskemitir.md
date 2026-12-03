# AGENTS.md — appgiskemitir (Android App Kemitir Tangguh Bencana)

Aplikasi mobile Android lapangan untuk pemantauan kekeringan dan pemetaan partisipatif Desa Kemitir (KKN).
Repo ini adalah klien mobile dari backend [`bekemitir`](https://github.com/bgsnr/bekemitir) dan berbagi 1 database serta 1 design system dengan WebGIS [`webgiskemitir`](https://github.com/bgsnr/webgiskemitir).

## Kontrak Backend (Single Source of Truth)

- **Base API:** `<API_BASE_URL>/api/v1` (emulator Android lokal: `http://10.0.2.2:3000/api/v1`)
- **Dokumentasi OpenAPI 3.1:** `GET /api/v1/openapi.json` & `GET /api/v1/docs`
- **Jangan mengarang nama field JSON.** Selalu cocokkan dengan kontrak `openapi.json` dari `bekemitir`.
- **Envelope respons:** `{ success: boolean, data, error, meta }`.

## Autentikasi Mobile (Bearer Access Token + Refresh Token)

- **Jangan gunakan cookie browser.**
- Saat login warga: `POST /api/v1/auth/google` (akun Google; pendaftaran pertama lewat `POST /api/v1/auth/register` + data diri) atau `POST /api/v1/auth/warga/login` `{ email, password }`, dengan `clientType: 'mobile'`. Endpoint `/auth/login` khusus admin web.
- Simpan `accessToken` di memori dan `refreshToken` di penyimpanan terenkripsi Android (`EncryptedSharedPreferences` / Keystore).
- Kirim `Authorization: Bearer <accessToken>` pada setiap request terautentikasi.
- Saat `401`: panggil `POST /api/v1/auth/refresh` dengan `{ refreshToken }` dan **segera timpa** refresh token lama dengan yang baru (backend menerapkan *Refresh Token Reuse Detection*).

## Peta (Mapbox Maps SDK for Android) & Konfigurasi Server-Driven

- Gunakan **Mapbox Maps SDK for Android** dengan access token dari `local.properties` / environment build (**jangan commit token ke Git**, dan batasi ke *Android package name* aplikasi di dashboard Mapbox).
- Ambil konfigurasi peta awal dari **`GET /api/v1/map-config`** (koordinat Desa Kemitir, konfigurasi 3D terrain Mapbox `mapbox://mapbox.mapbox-terrain-dem-v1`, daftar basemap Mapbox, `layerGroups`, `overlayPresets`, dan `designTokens`) serta katalog layer dari **`GET /api/v1/layers`**.
- Muat layer spasial desa sebagai **Vector Tile Source (`.mvt`)** dari `/api/v1/tiles/:slug/{z}/{x}/{y}.mvt`. **Jangan hardcode** daftar layer atau mengunduh GeoJSON raksasa.

## Offline-First & Upload Foto

- Laporan kondisi dan pemetaan partisipatif **wajib bisa dibuat tanpa sinyal internet**.
- Buat `clientId` bertipe **UUID v4** di perangkat Android sebelum disimpan ke antrean lokal persisten di perangkat (bertahan saat aplikasi ditutup).
- Kirim batch secara idempoten ke endpoint sync (`POST /api/v1/observations/sync`, dst.) begitu sinyal tersedia — duplikasi dicegah otomatis oleh `clientId`.
- Sebelum upload foto (`POST /api/v1/observations/photo-presign` lalu `PUT` ke `uploadUrl` dengan Bearer), kompres gambar (sisi terpanjang ≤ 1600 px, JPEG ~80%) dan hapus EXIF sensitif.
- Ambil koordinat GPS otomatis; tampilkan indikator akurasi (meter) dan izinkan koreksi pin manual jika akurasi > 20 m.

## 7 Menu Utama & 9 Fitur Inti Android

**Menu:** Beranda · Peta · Sumber Air · Laporkan Kondisi · Pemetaan Partisipatif · Informasi/Edukasi · Profil.

**Fitur wajib:**
1. Melihat peta risiko & multi-layer sederhana
2. Melihat lokasi sumber air di peta & daftar terurut jarak
3. Melihat detail sumber air (kondisi kemarau/hujan, debit, foto)
4. Melihat rute menuju sumber air (rute peta / fallback intent Google Maps)
5. Mengirim laporan kekeringan
6. Menambahkan titik/garis/poligon hasil pemetaan partisipatif
7. Upload foto
8. Mengambil koordinat GPS otomatis
9. Melihat status validasi laporan & kiriman milik sendiri

## Design System Bersama

Gunakan warna dan tipografi dari `bekemitir/docs/design-tokens.json` (atau `data.designTokens` dari `GET /api/v1/map-config`) agar identitas visual 100% konsisten dengan `webgiskemitir`.
