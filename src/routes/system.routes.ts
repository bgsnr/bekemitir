import { Hono } from 'hono'
import * as systemController from '../controllers/system.controller'

/** /api/v1 — healthcheck & dokumentasi API */
export const systemRoutes = new Hono()

systemRoutes.get('/health', ...systemController.health)
systemRoutes.get('/openapi.json', ...systemController.openApiJson)
systemRoutes.get('/docs', ...systemController.docs)
