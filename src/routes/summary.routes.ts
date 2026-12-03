import { Hono } from 'hono'
import * as summaryController from '../controllers/summary.controller'

export const summaryRoutes = new Hono()

summaryRoutes.get('/drought', ...summaryController.getDrought)
summaryRoutes.get('/dashboard', ...summaryController.getDashboard)
