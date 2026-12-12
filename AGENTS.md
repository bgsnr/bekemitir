# AGENTS.md — bekemitir (Backend API)

Backend API for a drought-monitoring Web GIS (KKN community-service project). It serves geospatial data to the web client (`webgiskemitir`) and the mobile app (`appgiskemitir`) over `/api/v1`.

Non-monorepo: this project is standalone. Its siblings are separate repos/projects, not workspace packages.

## Runtime: Bun, not Node

Bun is both the runtime and the package manager (`bun.lock` is present). Use `bun` / `bunx`. Never use npm, yarn, or pnpm.

Node-only APIs and `process`-centric patterns are discouraged. Prefer Web-standard APIs (`fetch`, `Request`/`Response`, WebCrypto, `URL`) plus Bun built-ins (`Bun.file`, `Bun.spawn`, `Bun.sql`, `Bun.serve`).

```bash
bun run dev          # dev server (bun run --hot src/index.ts)
bun test             # tests via bun:test
bunx tsc --noEmit    # typecheck (tsconfig has strict: true)
```

Run typecheck and tests before declaring any task done.

## Project layout

Layered (Clean Architecture) — one folder per layer, one file per resource / use case:

```
src/index.ts          # entry: create the Hono app, global middleware, mount routes, export default
src/config/           # env.ts — single Zod-validated config module
src/routes/           # <resource>.routes.ts: URL → middleware (requireRole, rate limit) → controller; index.ts mounts all under /api/v1
src/controllers/      # <resource>.controller.ts: parse request (Zod via validators/), call use case, map result → ok()/fail()
src/usecases/<area>/  # one file per use case: business rules, role checks, transactions (withPgRls), cache invalidation
src/repositories/     # <table>.repository.ts: parameterized SQL only, takes a `db: SQL` executor, maps rows → entities
src/validators/       # <resource>.validator.ts Zod schemas + zodErrorHook
src/entities/         # domain types (records, inputs, payloads); no logic beyond pure mappers
src/middlewares/      # auth, rateLimit, security (CORS/body limit), errorHandler
src/infrastructure/   # database/ (pool, migrate, seed), storage/ (RustFS/S3 + local folder), cache/ (in-memory LRU caches)
src/utils/            # pure helpers with no Hono/DB coupling (crypto, tileMath, geojson, response, …)
src/openapi/          # OpenAPI 3.1 spec (source code) split per resource in paths/; after changes run `bun run openapi` to regenerate root openapi.json
```

Dependency direction is one-way: `routes → controllers → usecases → repositories → database`. Controllers never contain SQL; use cases never touch the Hono `Context`; repositories never contain business rules. Keep files focused (~300 lines max). New resource = add one file in each relevant layer and register it in `src/routes/index.ts` and `src/openapi/index.ts`.

## Database: PostgreSQL + PostGIS

- Use **parameterized queries only** for values. Never build SQL with template literals or string interpolation of values. Exception — identifiers (table/database names) cannot be parameters: interpolate them only after strict regex validation (e.g. `tests/setup.ts` database name) or quote them inside SQL with `format('%I', …)`.
- Every geometry column needs a **GiST index** (`CREATE INDEX ... ON t USING GIST (geom)`). Without it, spatial queries do full table scans.
- Filter with a bounding box (`geom && ST_MakeEnvelope(...)` or `ST_TileEnvelope`) before any expensive geometry operation, so the GiST index is used.
- **Two database accounts, one database:**
  - `MIGRATION_DATABASE_URL` = table owner / superuser (`kemitir`, the "master key"). Used only by `bun run migrate`, `bun run seed`, and test setup (`getOwnerPool()`). Never used while serving API requests; in Docker the `api` container gets it empty.
  - `DATABASE_URL` = API account (e.g. `kemitir_app`, `getPgPool()`), a member of the NOLOGIN group role **`kemitir_rw`**. It can SELECT/INSERT/UPDATE/DELETE data, is **subject to RLS**, and cannot DROP/ALTER/TRUNCATE. Access is defined in `src/infrastructure/database/akses.sql` (not in `migrations/`), which `bun run migrate` re-applies on every run after the table migrations, so new tables get grants automatically; it then creates/updates the login role and its password from `DATABASE_URL` — never write role passwords into SQL files. A new `SECURITY DEFINER` function the API must call needs a `GRANT EXECUTE … TO kemitir_rw` line in `akses.sql`.
  - The API refuses to start in production if `DATABASE_URL` is a superuser, BYPASSRLS, or table owner (`assertSafeApiDatabaseRole`).
- **Defense in depth: explicit filters in code AND RLS.** Repositories/use cases still filter explicitly (`is_public = true OR $admin`, ownership `WHERE` in upserts); RLS policies (in each table's migration) are the second net. Every query on an RLS table must run inside `withPgRls()` (`app.user_id`, `app.user_role`); without it RLS treats the request as anonymous (reads public only, writes rejected). Token roles: `anon` (visitor, no login), `warga` (citizen, **app only**, mobile token: registers once via `POST /api/v1/auth/register` — Google ID token + name, phone, password, dusun — then signs in via Google `POST /api/v1/auth/google` or Google email + password `POST /api/v1/auth/warga/login`), `admin` (web, **username** + password via `POST /api/v1/auth/login` `{ username, password, clientType }`; the only role that verifies reports). There is no `petugas` role.
- Upserts on RLS tables must keep an ownership `WHERE` on `ON CONFLICT DO UPDATE` (without it, a conflicting row owned by someone else raises an RLS error for the whole batch) and must report skipped rows (see `CLIENT_ID_CONFLICT` in `POST /api/v1/reports/sync`).
- Only the owner can `REFRESH MATERIALIZED VIEW`: every materialized view refreshed by the API needs a `SECURITY DEFINER` wrapper function defined next to the view in `migrations/` (e.g. `refresh_ringkasan_laporan()` in the materialized-views file) and granted to `kemitir_rw` in `akses.sql`.
- RLS caveat for spatial tables: PostGIS operators (`&&`, `ST_Intersects`) are not LEAKPROOF, so on a table with a non-trivial SELECT policy the planner cannot use the GiST index under the API account (it falls back to other indexes + filter). `vector_features` accepts this (feature visibility follows its layer; village-scale layers are small). For a large spatial table, prefer `USING (true)` SELECT policy + explicit filters, and measure with `EXPLAIN` as the API role.
- Pool connections. Cap Postgres `max_connections`; never open a connection per request.
- Migrations are versioned SQL files `migrations/NNNN_nama.sql`, picked up automatically in name order. `bun run migrate` runs each file **once** (in a transaction) and records it in the `schema_migrations` table; already-recorded files are skipped, so new files do not need `IF NOT EXISTS` / `DROP ... IF EXISTS`.
- `migrations/` holds **table configuration only**: one file per table (table + indexes + triggers + its RLS policies + reference data), plus `0001` (extensions & shared trigger functions) and the materialized-views file. Database accounts/grants do not belong there (see `akses.sql`). A later change to an existing table is a **new** file named after the change (e.g. `0027_tambah_kolom_debit_ke_water_sources.sql`). Never edit a file that is already recorded in `schema_migrations` on any shared database; while no shared/production database exists, fold changes into the table's own file and reset local databases instead.
- Only `bun run migrate` / the compose `migrate` service creates the schema — do not mount SQL into `docker-entrypoint-initdb.d` (it would run unrecorded).
- Tests (`tests/setup.ts`) recreate the `_test` database from scratch on every run, migrate once, and restore reference data per test from a `test_snapshot` schema. Tests run application code as the API account (`TEST_DATABASE_URL`, e.g. `kemitir_app_test`) so RLS is really exercised; fixtures/cleanup use the owner (`TEST_MIGRATION_DATABASE_URL`, `execTestSql`).

## Spatial API: serve MVT, not GeoJSON

- Expose vector tiles with `ST_AsMVT` / `ST_AsMVTGeom` / `ST_TileEnvelope`, e.g. `GET /api/v1/tiles/:layerSlug/:z/:x/:y.mvt`.
- Never stream large GeoJSON `FeatureCollection`s to clients.
- Compute heavy summaries (e.g. drought status per kecamatan) in **materialized views**. Refresh them after the writes that change them (e.g. `syncReports` and `changeReportStatus` call `refresh_ringkasan_laporan()`) or on a schedule — never while serving a read request.
- **Overzooming (`maxZoom` 14–15) & `bbox` bounds**: Default vector layer `maxZoom` to `14` (at most `15` for parcel-level precision), never `18+`. MapLibre GL (web) and the Mapbox Maps SDK (app) overzoom `.mvt` cleanly up to z22 on the client without firing extra tile requests (z18 generates 256× more tiles than z14). Always expose accurate `bbox` metadata so clients configure `bounds`, `minzoom`, and `maxzoom` on every vector source — critical for avoiding empty horizon tile floods in 3D tilted views (`pitch: 45°`).
- **Empty tiles**: Return `204 No Content` (with `Cache-Control` and `ETag`) when a tile buffer is empty instead of `200 OK` with 0 bytes.
- **Zero-DB tile cache hits**: Cache layer metadata (`id`, `slug`, `minZoom`, `maxZoom`, `updatedAt`) in memory (short TTL + invalidate on layer update/delete/import) before checking `tileCache`, so cache hits incur zero database queries.
- **Differentiated `Cache-Control` & CDN**: Use longer TTL for static vector layers (`public, max-age=3600, stale-while-revalidate=86400`), short TTL for dynamic layers like `laporan` (verified citizen reports; `public, max-age=30, stale-while-revalidate=300`) plus `ETag`/`304 Not Modified`. A CDN (e.g. Cloudflare) in front of the API is optional; responses an admin can see (private layers) must use `private`, never `public`, so a CDN cannot leak them.
- **Mapbox Free Tier & ToS boundary (client guidance)**: Only the app (`appgiskemitir`, `@rnmapbox/maps`) uses Mapbox; the Maps SDK bills per **MAU** (monthly active users). The web (`webgiskemitir`) uses **MapLibre GL JS** with token-free sources (Esri imagery/topo, OpenFreeMap glyphs, AWS Terrarium DEM): it builds its own style for each basemap `id` (`buildMapLibreBasemapStyle`), so it uses no Mapbox quota — do not add a Mapbox token or Mapbox GL JS to the web. Backend tile caching protects `bekemitir` / PostGIS, not Mapbox quota. Never proxy or server-cache Mapbox basemap/terrain tiles (violates Mapbox ToS and does not reduce billing). The project's Mapbox account currently has **no payment method (demo access)**: the cap is **100 mobile MAU per month for the whole account**; when it is hit, Mapbox stops for the app until the next month. On demo access `mapbox.satellite` tiles return `429` (Raster Tiles API locked) while terrain-dem, styles and vector tiles work, so the app falls back to Esri World Imagery for the satellite basemap. The larger free tiers apply only after a card is added (https://docs.mapbox.com/accounts/guides/signup/). On web, keep the single `maplibregl.Map` instance alive across tab/panel switches (a remount re-downloads style and tiles) and switch basemaps with `map.setStyle(...)`.
- **Basemaps are provider-neutral**: `basemaps` in `/map-config` (`map_settings.basemaps`) carries only `id` (`BASEMAP_IDS`: `satellite-streets` | `outdoors` | `streets`), `name` and `isDefault`; array order = display order. Never put provider URLs (`styleUrl`, `tiles`) there: each client maps the `id` itself — web `buildMapLibreBasemapStyle` (Esri/Carto), app `MAPBOX_STYLES` in `src/app/(tabs)/map.tsx`. A new basemap kind means adding it to `BASEMAP_IDS` and to both clients in the same change.

## Importing layers (GeoJSON vector only)

- **Vector:** admins upload a GeoJSON `FeatureCollection` in **EPSG:4326** to `POST /api/v1/layers/import-geojson` (≤ 10 MB, ≤ 50,000 features). Village data is KB–MB, so it is validated and inserted in the request in one transaction — no queue, no worker, no GDAL. Coordinates outside lon/lat range (e.g. a UTM export) are rejected with `INVALID_GEOMETRY`. Shapefile/zip upload was removed on purpose; do not reintroduce it.
- **No drone raster (decided 2026-12):** there are no orthophoto/DSM/DTM layers, no PMTiles, and no raster tile endpoint. 3D terrain comes from an external DEM (`terrainMode: 'external_dem' | 'off'`; web uses AWS Terrarium, app uses Mapbox Terrain DEM). Do not reintroduce raster layers without the project owner's decision.
- **Terrain is provider-neutral (decided 2026-12)**, like basemaps: the backend stores only on/off (`terrainMode`) and `terrainExaggeration`; `/map-config` returns `terrain: { enabled, mode, exaggeration }`. The DEM source belongs to each client — web `FREE_TERRARIUM_DEM_TILES` (AWS Terrarium), app `MAPBOX_TERRAIN_DEM` in `src/app/(tabs)/map.tsx` — so never add a DEM URL/encoding back to the backend (`terrainUrl`/`terrainEncoding` are rejected with 400). `terrainMode` is **developer-only, via Postman / `/api/v1/docs`**; the web admin panel only sends `terrainExaggeration`.

## Security

- Validate every request body, query, and param with Zod at the route boundary. Never trust client-supplied geometry or coordinates; validate coordinate ranges.
- CORS: use an explicit origin allowlist. Never combine `origin: '*'` with credentials.
- **Tiered rate limiting**: Separate rate-limit buckets by traffic class — keep auth (`/api/v1/auth/login`, `/warga/login`, `/google`, `/register`, `/refresh`, `/me/password`) and admin layer upload (`/api/v1/layers/import-geojson`) strict (`10–15 req/min`), JSON REST endpoints moderate (`300 req/min` in `api_global`; this includes `PUT /api/v1/reports/photo-upload`, because a citizen's offline queue uploads many photos at once when signal returns), and bursty tile/media endpoints (`/api/v1/tiles/*`, `/api/v1/storage/*`) in a dedicated high-limit bucket (e.g. `3000 req/min`) so 3D map zooming/panning never triggers `429` or starves JSON APIs.
- Set `TRUST_PROXY=true` in production when behind Cloudflare/Nginx/reverse proxy so rate limiting keys on the real client IP (`CF-Connecting-IP` / `X-Forwarded-For`) rather than collapsing all users into `127.0.0.1`.
- Uploads: validate magic bytes (not just the extension), enforce a size limit, store under a UUID-generated name, and never accept a free-form path from the client. A storage key may come back from the client only if the server generated it (e.g. `photo-presign` → `photos/<userId>/<uuid>.<ext>`) and it is re-validated against the caller's own folder (`isValidPhotoKeyForUser`).
- Auth has two client shapes and must stay that way: web uses httpOnly + Secure + SameSite cookies; mobile uses short-lived access tokens plus a refresh token. Do not collapse them into a single mechanism.
- **Public example values never work in production.** Everything in `.env.example`, `docker-compose.yml` defaults, and seed accounts is public on GitHub. `parseConfig` refuses to start in production with example DB passwords, S3 keys, or `JWT_SECRET` (`PUBLIC_DEFAULT_SECRETS`); `bun run seed` in production requires `SEED_ADMIN_PASSWORD` (`resolveSeedAdminPassword`) and skips demo data — the demo warga account and fake drought reports (`includeDemoData`); a demo account left by an older seed is deactivated. New sample/dummy data must go behind `includeDemoData` too. Postgres is published on `127.0.0.1` only. Keep these guards when adding new secrets or seed accounts.
- Secrets come from `.env` only. Never log secrets, tokens, or full request bodies.
- `.gitignore` blocks `.env` and `.env.*`. Commit real values only to the untracked `.env`; keep `.env.example` (tracked) up to date with the required keys.

## Storage: RustFS (self-hosted, S3-compatible)

- Photos live in **RustFS** (`rustfs` compose service, bucket `S3_BUCKET`), reached only by the backend through `src/infrastructure/storage/objectStorage.ts` (aws4fetch SigV4, path-style URLs). Any S3-compatible store (R2, AWS S3) works by changing `S3_ENDPOINT` + keys.
- RustFS is **not** exposed to clients: ports are bound to `127.0.0.1` only. Clients upload photos via `PUT /api/v1/reports/photo-upload` and read photos via `GET /api/v1/storage/photos/*` (HTTP Range); any other prefix is `403`. No presigned URLs, no bucket policy, no CORS.
- Empty `S3_ENDPOINT` = local folder `LOCAL_UPLOAD_DIR` (dev without RustFS; `bun test` always forces this).
- `bun run storage:init` creates the bucket (the compose `migrate` service runs it).
- Photo links (`GET /api/v1/storage/photos/*`) are access-controlled in `usecases/storage/getStorageObject.ts`: admin always; everyone else only if the `media` row is visible under RLS (`isPhotoVisible` in `repositories/photo.repository.ts`) — the uploader sees their own photos, and a photo attached to a report is public only once the report is verified (`diverifikasi`/`ditindaklanjuti`/`selesai`). The upload endpoint creates the `media` row, so photos are always tracked there. Otherwise respond 404 (do not reveal existence). Photos are served with `Cache-Control: private`. Store photo keys only in `media` (linked by `report_id` etc.), never in a new column.
- In compose, `api`/`migrate` take `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY` from the same variables as RustFS's own credentials; keep them in sync or storage silently falls back to the container's local folder.

## API contract

- All routes live under `/api/v1`.
- Return a consistent JSON envelope for both success and errors, with correct HTTP status codes.
- Paginate list endpoints and cap page size. Never `SELECT *` without a `LIMIT`.

## Anti-patterns

- `process.env.X` read ad hoc across modules instead of a single config module.
- Template-literal SQL.
- Per-feature queries inside a loop (use one set-based query or `UNNEST`).
- Converting rasters (GDAL/tippecanoe) inside the API process.
- Returning raw geometry as GeoJSON when a tile endpoint fits.
- Putting bursty `/api/v1/tiles/*` traffic into a low global JSON API rate-limit bucket (`300 req/min`).
- Setting vector tile `maxZoom` to `18+` instead of using client overzoom from `z14–15`, or omitting `bounds` on vector sources.
- Querying the database for layer metadata on every tile request before checking the in-memory tile cache.
- Proxying or server-caching Mapbox basemap/terrain tiles (violates Mapbox ToS and does not save MAU).
