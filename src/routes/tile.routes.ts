import { Hono } from 'hono'
import * as tileController from '../controllers/tile.controller'

/** /api/v1/tiles — Vector Tile MVT dari PostGIS */
export const tileRoutes = new Hono()

tileRoutes.get('/:layerSlug/:z/:x/:yFile', ...tileController.getVectorTileHandler)
