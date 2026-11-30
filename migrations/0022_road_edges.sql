-- road_edges — graf jalan desa untuk rute & zona jangkauan (L-02 → pgRouting, FR-ACC-01, FR-ACC-04).
-- source/target diisi pgr_createTopology; cost negatif = tidak bisa dilalui (konvensi pgRouting).
-- Zona jangkauan (L-40) & area tidak terlayani (L-41) disimpan di vector_features milik
-- spatial_layers ber-is_system = true, sehingga endpoint tile MVT yang ada langsung bisa menyajikannya.

CREATE TABLE road_edges (
  id BIGSERIAL PRIMARY KEY,
  source BIGINT,
  target BIGINT,
  nama TEXT NOT NULL DEFAULT '',
  kelas TEXT CHECK (kelas IN ('aspal', 'cor', 'tanah', 'setapak')),
  bisa_motor BOOLEAN NOT NULL DEFAULT true,
  panjang_m DOUBLE PRECISION CHECK (panjang_m >= 0),
  cost_jalan_kaki DOUBLE PRECISION,
  reverse_cost_jalan_kaki DOUBLE PRECISION,
  cost_motor DOUBLE PRECISION,
  reverse_cost_motor DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  geom GEOMETRY(LineString, 4326) NOT NULL CHECK (NOT ST_IsEmpty(geom) AND ST_IsValid(geom))
);
CREATE INDEX idx_road_edges_geom ON road_edges USING GIST (geom);
CREATE INDEX idx_road_edges_source ON road_edges (source);
CREATE INDEX idx_road_edges_target ON road_edges (target);

-- RLS: semua boleh baca, hanya admin yang mengubah
ALTER TABLE road_edges ENABLE ROW LEVEL SECURITY;
CREATE POLICY road_edges_select ON road_edges FOR SELECT USING (true);
CREATE POLICY road_edges_admin ON road_edges FOR ALL
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
