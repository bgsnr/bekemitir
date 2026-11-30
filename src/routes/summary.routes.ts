import { Hono } from 'hono'
import * as summaryController from '../controllers/summary.controller'

/** /api/v1/summaries — ringkasan statistik dari materialized view */
export const summaryRoutes = new Hono()

summaryRoutes.get('/drought', ...summaryController.getDrought)
