import { Hono } from 'hono'
import * as authController from '../controllers/auth.controller'
import { requireRole } from '../middlewares/auth'
import { rateLimit } from '../middlewares/rateLimit'

/**
 * /api/v1/auth
 * - admin: username + kata sandi, hanya web (cookie httpOnly)
 * - warga: daftar lewat Google + data diri; masuk lewat Google atau email + kata sandi di app (token mobile)
 */
export const authRoutes = new Hono()

const authRateLimiter = rateLimit({
  keyPrefix: 'auth',
  windowMs: 60_000,
  maxRequests: 10,
})

authRoutes.post('/login', authRateLimiter, ...authController.login)
authRoutes.post('/warga/login', authRateLimiter, ...authController.wargaLogin)
authRoutes.post('/google', authRateLimiter, ...authController.googleLogin)
authRoutes.post('/register', authRateLimiter, ...authController.register)
authRoutes.post('/refresh', authRateLimiter, ...authController.refresh)
authRoutes.post('/logout', ...authController.logout)
authRoutes.get('/session', ...authController.session)
authRoutes.get('/me', requireRole('warga', 'admin'), ...authController.me)
authRoutes.patch('/me', requireRole('warga', 'admin'), ...authController.patchMe)
// Menebak kata sandi lama dibatasi seketat login
authRoutes.post('/me/password', authRateLimiter, requireRole('warga', 'admin'), ...authController.postMyPassword)
authRoutes.get('/users', requireRole('admin'), ...authController.getUsers)
authRoutes.post('/users', requireRole('admin'), ...authController.postUser)
authRoutes.patch('/users/:id', requireRole('admin'), ...authController.patchUser)
