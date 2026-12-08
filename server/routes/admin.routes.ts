import express from 'express';
import {
  deleteOrganization,
  exportSystemBackup,
  getAdminOverview,
  listAdminDisputes,
  listAdminNotifications,
  listAdminOrganizations,
  listAuditLogs,
  requestSystemResetOtp,
  resetSystemData,
  updateAdminDispute,
  updateOrganizationStatus,
} from '../controllers/admin.controller.ts';
import {
  getAdminPaymentSettings,
  listAdminPaymentOrders,
  listAdminWalletRequests,
  respondToWalletRequest,
  saveAdminPaymentSettings,
  verifyOrRejectLocalPayment,
} from '../controllers/payment.controller.ts';
import {
  authRateLimiter,
  otpRateLimiter,
  requireAuth,
  requireRole,
  safeHandler,
} from '../middlewares/index.ts';

export function createAdminRoutes() {
  const router = express.Router();

  router.use(requireAuth, requireRole('System Administrator'));

  router.get('/overview', safeHandler(getAdminOverview));
  router.get('/organizations', safeHandler(listAdminOrganizations));
  router.patch('/organizations/:id/status', safeHandler(updateOrganizationStatus));
  router.delete('/organizations/:id', safeHandler(deleteOrganization));
  router.get('/audit-logs', safeHandler(listAuditLogs));
  router.get('/disputes', safeHandler(listAdminDisputes));
  router.patch('/disputes/:id', safeHandler(updateAdminDispute));
  router.get('/notifications', safeHandler(listAdminNotifications));
  router.get('/payment-settings', safeHandler(getAdminPaymentSettings));
  router.put('/payment-settings', safeHandler(saveAdminPaymentSettings));
  router.get('/payments', safeHandler(listAdminPaymentOrders));
  router.patch('/payments/:id/verify', safeHandler(verifyOrRejectLocalPayment));
  router.get('/wallet-requests', safeHandler(listAdminWalletRequests));
  router.patch('/wallet-requests/:id/respond', safeHandler(respondToWalletRequest));
  router.get('/system-backup', safeHandler(exportSystemBackup));
  router.post('/system-reset/request-otp', otpRateLimiter, safeHandler(requestSystemResetOtp));
  router.post('/system-reset', authRateLimiter, safeHandler(resetSystemData));

  return router;
}
