import { Hono } from 'hono'
import * as storageController from '../controllers/storage.controller'

/** /api/v1/storage — baca foto dari storage (RustFS atau folder lokal) dengan HTTP Range */
export const storageRoutes = new Hono()

storageRoutes.get('/*', ...storageController.getObject)
