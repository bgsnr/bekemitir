import type { SQL } from 'bun'
import type { VectorFeatureInput } from '../entities/layer'

export async function deleteFeaturesByLayer(db: SQL, layerId: string): Promise<void> {
  await db.unsafe(`DELETE FROM vector_features WHERE layer_id = $1::uuid`, [layerId])
}

/** Menyimpan seluruh fitur dalam 1 query set-based (UNNEST), bukan per-fitur di dalam loop. */
export async function insertFeatures(
  db: SQL,
  layerId: string,
  features: readonly VectorFeatureInput[]
): Promise<void> {
  const propsArr: string[] = []
  const geomJsonArr: string[] = []
  for (let i = 0; i < features.length; i++) {
    propsArr.push(JSON.stringify(features[i].properties))
    geomJsonArr.push(JSON.stringify(features[i].geometry))
  }

  await db.unsafe(
    `INSERT INTO vector_features (layer_id, properties, geom)
     SELECT
       $1::uuid,
       u.props::jsonb,
       ST_MakeValid(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(u.geom_json), 4326)))
     FROM UNNEST($2::text[], $3::text[]) AS u(props, geom_json)`,
    [layerId, propsArr, geomJsonArr]
  )
}
