import { Hono } from 'hono'
import * as tileController from '../controllers/tile.controller'

/** /api/v1/raster-tiles — tile raster XYZ dari arsip PMTiles (orthofoto, hillshade, terrain) */
export const rasterTileRoutes = new Hono()

rasterTileRoutes.get('/:layerSlug/:z/:x/:yFile', ...tileController.getRasterTileHandler)
