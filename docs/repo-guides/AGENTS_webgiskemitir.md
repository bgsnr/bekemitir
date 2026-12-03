# AGENTS.md — webgiskemitir (WebGIS Kemitir Tangguh Bencana)

Frontend WebGIS untuk sistem pemantauan dan penanggulangan kekeringan Desa Kemitir (KKN).
Repo ini adalah klien web dari backend [`bekemitir`](https://github.com/bgsnr/bekemitir) dan berbagi 1 database serta 1 design system dengan aplikasi Android [`appgiskemitir`](https://github.com/bgsnr/appgiskemitir).

## Kontrak Backend (Single Source of Truth)

- **Base API:** `<VITE_API_BASE_URL>/api/v1` (lokal: `http://localhost:3000/api/v1`)
- **Dokumentasi OpenAPI 3.1:** `GET /api/v1/openapi.json` & `GET /api/v1/docs`
- **Jangan mengarang nama field JSON.** Selalu cocokkan dengan kontrak `openapi.json` dari `bekemitir`.
- **Envelope respons:** `{ success: boolean, data, error, meta }`.

## Autentikasi Web (Cookie `httpOnly`)

- Wajib kirim `credentials: 'include'` pada semua `fetch` ke `/api/v1/*`.
- **Dilarang** menyimpan JWT di `localStorage` atau `sessionStorage` di klien web.
- Saat login admin: `POST /api/v1/auth/login` dengan `{ username, password, clientType: 'web' }` (username, bukan email).
- Saat access token kedaluwarsa (`401`): panggil `POST /api/v1/auth/refresh` (cookie refresh dikirim otomatis oleh browser) lalu ulangi request.

## Peta 3D & Multi-Layer Overlay (Mapbox GL JS)

- Gunakan **Mapbox GL JS** dengan token publik dari `.env` (`VITE_MAPBOX_ACCESS_TOKEN` — **jangan pernah commit token ke Git**, dan aktifkan *URL Restriction* di dashboard Mapbox untuk domain produksi).
- **Wajib Server-Driven:** Saat halaman peta dibuka, panggil:
  1. `GET /api/v1/map-config` → mengambil kamera default Desa Kemitir, konfigurasi **3D Terrain** (Opsi A default: `mapbox://mapbox.mapbox-terrain-dem-v1`), daftar basemap Mapbox (`satellite-streets-v12`, `outdoors-v12`, `streets-v12`), `orthophoto`, `layerGroups`, `overlayPresets`, dan `designTokens`.
  2. `GET /api/v1/layers` → mengambil daftar seluruh layer spasial aktif beserta `tileUrlTemplate` (`.mvt`), `pmtilesUrl`, `styleConfig`, `groupCode`, `defaultOpacity`, dan `metadata`.
- **Dilarang** hardcode daftar layer atau memuat GeoJSON besar. Gunakan Vector Tiles MVT dari backend `bekemitir` (`type: 'vector'`, URL `/api/v1/tiles/:slug/{z}/{x}/{y}.mvt`).

### Contoh Integrasi 3D Terrain Mapbox (Opsi A → Siap Upgrade Opsi B)

```ts
import mapboxgl from 'mapbox-gl'

mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN

// Ambil config dari GET /api/v1/map-config
const { camera, terrain, basemaps } = mapConfig
const defaultBasemap = basemaps.find((b) => b.isDefault) ?? basemaps[0]

const map = new mapboxgl.Map({
  container: 'map',
  style: defaultBasemap.styleUrl ?? 'mapbox://styles/mapbox/satellite-streets-v12',
  center: camera.center,
  zoom: camera.zoom,
  pitch: camera.pitch,
  bearing: camera.bearing,
})

map.on('style.load', () => {
  if (terrain.enabled && terrain.url) {
    map.addSource('kemitir-dem', {
      type: 'raster-dem',
      url: terrain.url, // default Opsi A: 'mapbox://mapbox.mapbox-terrain-dem-v1'
      tileSize: terrain.tileSize, // 512
      maxzoom: 14,
    })
    map.setTerrain({ source: 'kemitir-dem', exaggeration: terrain.exaggeration })
  }

  // Tambah layer vektor MVT dari backend bekemitir (otomatis menempel di kontur 3D!)
  map.addSource('batas-dusun-kemitir', {
    type: 'vector',
    tiles: [`${API_BASE_URL}/api/v1/tiles/batas-dusun-kemitir/{z}/{x}/{y}.mvt`],
    minzoom: 0,
    maxzoom: 18,
  })
})
```

## 11 Menu Utama WebGIS

1. Dashboard
2. Peta Dasar
3. Peta Ancaman Kekeringan
4. Peta Risiko Kekeringan
5. Sumber Air
6. Aksesibilitas
7. Peta Partisipatif *(harus bisa di-overlay & dibandingkan dengan Peta Ancaman)*
8. Prioritas Penanganan
9. Laporan Masyarakat
10. Edukasi / Informasi
11. Admin *(validasi masyarakat, upload GeoJSON via `POST /api/v1/layers/import-geojson`, kelola layer, dan skala ketinggian 3D via `PATCH /api/v1/map-config` — hanya `terrainExaggeration`; konfigurasi raster/`.pmtiles` khusus developer lewat Postman)*

Halaman peta tematik (menu 2–8) wajib memakai **1 komponen peta multi-layer yang sama** dengan preset layer awal berbeda (bukan membuat 7 instance peta terpisah).

## Design System Bersama

Salin dan gunakan token warna serta tipografi dari `bekemitir/docs/design-tokens.json` (atau dari `data.designTokens` pada `GET /api/v1/map-config`) agar warna merek, badge keparahan (`normal`, `waspada`, `siaga`, `awas`), dan kelas ancaman (`rendah`, `sedang`, `tinggi`) identik dengan aplikasi Android.
