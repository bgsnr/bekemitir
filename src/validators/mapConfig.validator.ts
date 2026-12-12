import { z } from 'zod'
import { BASEMAP_IDS } from '../entities/mapConfig'

// Hanya id yang dikenal kedua klien; URL style/tile tidak diterima karena tiap klien punya provider sendiri
const basemapItemSchema = z
  .object({
    id: z.enum(BASEMAP_IDS),
    name: z.string().min(2).max(120),
    isDefault: z.boolean(),
  })
  .strict()

export const updateMapConfigSchema = z
  .object({
    center: z
      .tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
      .optional(),
    zoom: z.number().min(0).max(22).optional(),
    pitch: z.number().min(0).max(85).optional(),
    bearing: z.number().min(-180).max(360).optional(),
    // Sumber DEM tidak diatur di sini: tiap klien memakai providernya sendiri (web Terrarium, app Mapbox)
    terrainMode: z.enum(['external_dem', 'off']).optional(),
    terrainExaggeration: z.number().min(0.5).max(3.0).optional(),
    basemaps: z
      .array(basemapItemSchema)
      .min(1)
      .max(BASEMAP_IDS.length)
      .refine(
        (items) => new Set(items.map((b) => b.id)).size === items.length,
        'id basemap tidak boleh ganda.'
      )
      .optional(),
  })
  .strict()

export const createPresetSchema = z
  .object({
    slug: z
      .string()
      .min(2)
      .max(64)
      .regex(/^[a-z0-9-]+$/, 'slug hanya boleh huruf kecil, angka, dan tanda hubung (-)'),
    name: z.string().min(2).max(120),
    description: z.string().max(500).optional(),
    layersConfig: z
      .array(
        z
          .object({
            layerSlug: z.string().min(2).max(64).regex(/^[a-z0-9-]+$/),
            opacity: z.number().min(0).max(1),
            order: z.number().int().min(0).max(100),
          })
          .strict()
      )
      .min(1)
      .max(12),
    isPublic: z.boolean().optional(),
  })
  .strict()
