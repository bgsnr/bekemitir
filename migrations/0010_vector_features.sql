-- vector_features — isi seluruh layer vektor; atribut GeoJSON disimpan di properties JSONB
-- (peta analisis wajib berisi "nilai" & "kelas")

CREATE TABLE vector_features (
  id BIGSERIAL PRIMARY KEY,
  layer_id UUID NOT NULL REFERENCES spatial_layers(id) ON DELETE CASCADE,
  properties JSONB NOT NULL DEFAULT '{}'::jsonb,
  geom GEOMETRY(Geometry, 4326) NOT NULL
);
CREATE INDEX idx_vector_features_layer_id ON vector_features (layer_id);
CREATE INDEX idx_vector_features_geom ON vector_features USING GIST (geom);
CREATE INDEX idx_vector_features_props ON vector_features USING GIN (properties);
CREATE INDEX idx_vector_features_kelas ON vector_features (layer_id, (properties->>'kelas'));

-- RLS: fitur hanya terlihat bila layer induknya terlihat (subquery tunduk RLS spatial_layers,
-- jadi fitur layer privat hanya untuk admin); hanya admin yang mengubah.
-- Catatan: karena policy ini, indeks GiST tidak dipakai untuk akun API (operator PostGIS tidak
-- "leakproof"); planner memakai idx_vector_features_layer_id — cukup untuk layer skala desa.
ALTER TABLE vector_features ENABLE ROW LEVEL SECURITY;
CREATE POLICY policy_vf_select ON vector_features FOR SELECT USING (
  EXISTS (SELECT 1 FROM spatial_layers l WHERE l.id = vector_features.layer_id)
);
CREATE POLICY policy_vf_admin_all ON vector_features FOR ALL
  USING (current_setting('app.user_role', true) = 'admin');
