import { Hono } from 'hono'
import * as authController from '../controllers/auth.controller'
import { requireRole } from '../middlewares/auth'
import { rateLimit } from '../middlewares/rateLimit'

/** /api/v1/auth — admin: email + kata sandi (web, cookie); warga: Google (app, token mobile) */
export const authRoutes = new Hono()

const authRateLimiter = rateLimit({
  keyPrefix: 'auth',
  windowMs: 60_000,
  maxRequests: 10,
})

authRoutes.post('/login', authRateLimiter, ...authController.login)
authRoutes.post('/google', authRateLimiter, ...authController.googleLogin)
authRoutes.post('/refresh', authRateLimiter, ...authController.refresh)
authRoutes.post('/logout', ...authController.logout)
authRoutes.get('/me', requireRole('warga', 'admin'), ...authController.me)
authRoutes.get('/users', requireRole('admin'), ...authController.getUsers)
authRoutes.post('/users', requireRole('admin'), ...authController.postUser)
