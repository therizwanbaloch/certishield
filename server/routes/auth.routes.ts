import express from 'express';
import {
  bootstrapSystemAdmin,
  completePasswordReset,
  completeRegister,
  getBootstrapStatus,
  getCurrentUser,
  loginUser,
  logoutUser,
  requestPasswordResetOtp,
  requestRegisterOtp,
} from '../controllers/auth.controller.ts';
import {
  authRateLimiter,
  otpRateLimiter,
  requireAuth,
  safeHandler,
} from '../middlewares/index.ts';

export function createAuthRoutes() {
  const router = express.Router();

  router.get('/bootstrap-status', safeHandler(getBootstrapStatus));
  router.post('/bootstrap-admin', authRateLimiter, safeHandler(bootstrapSystemAdmin));
  router.post('/register/request-otp', otpRateLimiter, safeHandler(requestRegisterOtp));
  router.post('/register/complete', authRateLimiter, safeHandler(completeRegister));
  router.post('/login', authRateLimiter, safeHandler(loginUser));
  router.post('/logout', requireAuth, safeHandler(logoutUser));
  router.get('/me', requireAuth, safeHandler(getCurrentUser));
  router.post('/forgot-password/request-otp', otpRateLimiter, safeHandler(requestPasswordResetOtp));
  router.post('/forgot-password/reset', authRateLimiter, safeHandler(completePasswordReset));

  return router;
}
