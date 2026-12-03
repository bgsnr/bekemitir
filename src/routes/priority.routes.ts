import { Hono } from 'hono'
import * as priorityController from '../controllers/priority.controller'

export const priorityRoutes = new Hono()

priorityRoutes.get('/', ...priorityController.getPriorities)
priorityRoutes.post('/calculate', ...priorityController.postCalculatePriorities)
