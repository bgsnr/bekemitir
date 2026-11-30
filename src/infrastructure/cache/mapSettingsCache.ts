import { BoundedLruCache } from '../../utils/lruCache'

export interface MapSettingsPmTilesKeys {
  terrainPmTilesKey: string | null
  orthophotoPmTilesKey: string | null
}

// Key PMTiles terrain & orthofoto dari map_settings (TTL 30 detik) agar tile raster tidak query DB
const mapSettingsKeyCache = new BoundedLruCache<MapSettingsPmTilesKeys>({
  maxEntries: 4,
  ttlMs: 30_000,
})

export function getCachedMapSettingsKeys(): MapSettingsPmTilesKeys | undefined {
  return mapSettingsKeyCache.get('default')
}

export function setCachedMapSettingsKeys(value: MapSettingsPmTilesKeys): void {
  mapSettingsKeyCache.set('default', value, 128)
}

export function invalidateMapSettingsCache(): void {
  mapSettingsKeyCache.clear()
}
