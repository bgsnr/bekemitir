import { z } from 'zod'
import { isSafePmTilesKey } from '../infrastructure/pmtiles/pmtilesReader'
import { LAYER_GROUP_CODES } from './common.validator'

export const updateLayerSchema = z
  .object({
    name: z.string().min(2).max(120).optional(),
    description: z.string().max(1000).optional(),
    groupCode: z.enum(LAYER_GROUP_CODES).nullable().optional(),
    layerCode: z
      .string()
      .max(16)
      .regex(/^L-\d{2}$/, 'layerCode harus berformat L-01 s.d. L-99.')
      .nullable()
      .optional(),
    displayOrder: z.number().int().min(0).max(1000).optional(),
    defaultOpacity: z.number().min(0).max(1).optional(),
    metadata: z
      .record(z.string(), z.unknown())
      .refine(
        (val) => JSON.stringify(val).length <= 16_384,
        'Ukuran metadata maksimal 16 KB.'
      )
      .optional(),
    styleConfig: z
      .record(z.string(), z.unknown())
      .refine(
        (val) => JSON.stringify(val).length <= 32_768,
        'Ukuran styleConfig maksimal 32 KB.'
      )
      .optional(),
    isPublic: z.boolean().optional(),
  })
  .strict()

/** Slug yang bertabrakan dengan rute sistem, layer dinamis `laporan`, atau layer khusus raster. */
const RESERVED_LAYER_SLUGS = new Set([
  'laporan',
  'reports',
  'admin-units',
  'health',
  'auth',
  'layers',
  'tiles',
  'summaries',
  'storage',
  'docs',
  'openapi',
  'admin',
  'system',
  'map-config',
  'register-pmtiles',
  'import-geojson',
  '__terrain',
  '__orthophoto',
])

const layerSlugSchema = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9-]+$/, 'slug hanya boleh huruf kecil, angka, dan tanda hubung (-)')
  .refine((s) => !RESERVED_LAYER_SLUGS.has(s), 'slug tersebut dicadangkan oleh sistem.')

/** Maksimal fitur per file GeoJSON (data desa biasanya ratusan, bukan puluhan ribu). */
export const MAX_GEOJSON_FEATURES = 50_000

export const importGeoJsonSchema = z.object({
  slug: layerSlugSchema,
  name: z.string().min(2).max(120),
  description: z.string().max(1000).optional(),
  groupCode: z.enum(LAYER_GROUP_CODES).optional(),
  layerCode: z
    .string()
    .max(16)
    .regex(/^L-\d{2}$/, 'layerCode harus berformat L-01 s.d. L-99.')
    .optional(),
  displayOrder: z.number().int().min(0).max(1000).optional(),
  defaultOpacity: z.number().min(0).max(1).optional(),
  styleConfig: z
    .record(z.string(), z.unknown())
    .refine((val) => JSON.stringify(val).length <= 32_768, 'Ukuran styleConfig maksimal 32 KB.')
    .optional(),
  metadata: z
    .record(z.string(), z.unknown())
    .refine((val) => JSON.stringify(val).length <= 16_384, 'Ukuran metadata maksimal 16 KB.')
    .optional(),
  // Struktur dasar saja; rentang koordinat & bentuk geometri dicek di use case
  // supaya file UTM menghasilkan satu pesan yang jelas, bukan ribuan error per titik.
  geojson: z.object({
    type: z.literal('FeatureCollection', { error: 'File harus berupa GeoJSON FeatureCollection.' }),
    crs: z
      .object({
        type: z.string(),
        properties: z.record(z.string(), z.unknown()).nullable().optional(),
      })
      .nullable()
      .optional(),
    features: z
      .array(
        z.object({
          type: z.literal('Feature'),
          properties: z.record(z.string(), z.unknown()).nullable().optional(),
          geometry: z
            .object({
              type: z.enum(
                ['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon'],
                { error: 'Tipe geometri harus Point, LineString, Polygon, atau versi Multi-nya.' }
              ),
              coordinates: z.array(z.unknown()),
            })
            .nullable(),
        })
      )
      .min(1, 'FeatureCollection tidak memiliki fitur.')
      .max(MAX_GEOJSON_FEATURES, `Maksimal ${MAX_GEOJSON_FEATURES} fitur per file.`),
  }),
})

export const registerPmTilesSchema = z
  .object({
    slug: layerSlugSchema,
    name: z.string().min(2).max(120),
    description: z.string().max(1000).optional(),
    pmtilesKey: z
      .string()
      .min(10)
      .max(255)
      .refine(
        (v) => isSafePmTilesKey(v),
        'pmtilesKey harus berawalan "pmtiles/" (atau https://) dan berakhiran .pmtiles tanpa path traversal.'
      ),
    groupCode: z.enum(LAYER_GROUP_CODES).optional(),
    layerCode: z
      .string()
      .max(16)
      .regex(/^L-\d{2}$/, 'layerCode harus berformat L-01 s.d. L-99.')
      .optional(),
    displayOrder: z.number().int().min(0).max(1000).optional(),
    defaultOpacity: z.number().min(0).max(1).optional(),
    minZoom: z.number().int().min(0).max(22).optional(),
    maxZoom: z.number().int().min(0).max(22).optional(),
    bbox: z
      .tuple([
        z.number().min(-180).max(180),
        z.number().min(-90).max(90),
        z.number().min(-180).max(180),
        z.number().min(-90).max(90),
      ])
      .optional(),
    tileFormat: z.enum(['webp', 'png', 'jpg']).optional(),
    metadata: z
      .record(z.string(), z.unknown())
      .refine((val) => JSON.stringify(val).length <= 16_384, 'Ukuran metadata maksimal 16 KB.')
      .optional(),
    isPublic: z.boolean().optional(),
  })
  .strict()
