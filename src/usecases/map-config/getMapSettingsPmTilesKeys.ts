import { config } from '../../config/env'
import { ANON_RLS_CONTEXT } from '../../entities/auth'
import {
  getCachedMapSettingsKeys,
  setCachedMapSettingsKeys,
  type MapSettingsPmTilesKeys,
} from '../../infrastructure/cache/mapSettingsCache'
import { normalizePmTilesKey } from '../../infrastructure/pmtiles/pmtilesReader'
import { getMapConfig } from './getMapConfig'

/**
 * Key arsip PMTiles terrain (Opsi B) & orthofoto dari map_settings, di-cache 30 detik
 * agar endpoint tile raster __terrain / __orthophoto tidak query DB di setiap tile.
 */
export async function getMapSettingsPmTilesKeys(): Promise<MapSettingsPmTilesKeys> {
  const cached = getCachedMapSettingsKeys()
  if (cached) return cached

  const cfg = await getMapConfig(ANON_RLS_CONTEXT)
  let terrainPmTilesKey: string | null = null
  if (cfg.terrain.mode === 'pmtiles_dtm' && cfg.terrain.url) {
    const raw = normalizePmTilesKey(cfg.terrain.url)
    const storagePrefix = `${config.STORAGE_PUBLIC_URL.replace(/\/$/, '')}/`
    terrainPmTilesKey = raw.startsWith(storagePrefix) ? raw.slice(storagePrefix.length) : raw
  }

  const value: MapSettingsPmTilesKeys = {
    terrainPmTilesKey,
    orthophotoPmTilesKey: cfg.orthophoto.pmtilesKey,
  }
  setCachedMapSettingsKeys(value)
  return value
}
