import { Hono } from 'hono'
import * as accessibilityController from '../controllers/accessibility.controller'

export const accessibilityRoutes = new Hono()

accessibilityRoutes.get('/', ...accessibilityController.getAccessibility)
