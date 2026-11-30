import { Hono } from 'hono'
import * as adminUnitController from '../controllers/adminUnit.controller'

/** /api/v1/admin-units — daftar wilayah (desa/dusun/RW/RT) untuk filter, publik */
export const adminUnitRoutes = new Hono()

adminUnitRoutes.get('/', ...adminUnitController.getAdminUnits)
