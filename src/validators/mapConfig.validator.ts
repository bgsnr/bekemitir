import { z } from 'zod'

const basemapItemSchema = z
  .object({
    id: z.string().min(1).max(64).regex(/^[a-z0-9-]+$/),
    name: z.string().min(2).max(120),
    type: z.enum(['raster', 'vector']),
    tiles: z.array(z.string().url()).min(1).max(4).optional(),
    styleUrl: z
      .string()
      .min(8)
      .max(500)
      .refine(
        (v) => v.startsWith('https://') || v.startsWith('mapbox://'),
        'styleUrl harus berawalan https:// atau mapbox://'
      )
      .optional(),
    tileSize: z.number().int().min(128).max(1024).optional(),
    attribution: z.string().max(300),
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
    terrainMode: z.enum(['external_dem', 'pmtiles_dtm', 'off']).optional(),
    terrainUrl: z
      .string()
      .min(3)
      .max(500)
      .refine((v) => !v.includes('..'), 'terrainUrl tidak boleh mengandung path traversal.')
      .optional(),
    terrainEncoding: z.enum(['terrarium', 'mapbox']).optional(),
    terrainExaggeration: z.number().min(0.5).max(3.0).optional(),
    orthophotoPmtilesKey: z
      .string()
      .min(3)
      .max(255)
      .refine(
        (v) => !v.includes('..') && (v.startsWith('pmtiles/') || v.startsWith('https://')),
        'orthophotoPmtilesKey harus berawalan "pmtiles/" atau URL https://'
      )
      .nullable()
      .optional(),
    orthophotoOpacity: z.number().min(0).max(1).optional(),
    basemaps: z.array(basemapItemSchema).min(1).max(8).optional(),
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
