import express from 'express';
import {
  getAdminOverview,
  listAdminDisputes,
  listAdminNotifications,
  listAdminOrganizations,
  listAuditLogs,
  updateAdminDispute,
  updateOrganizationStatus,
} from '../controllers/admin.controller.ts';
import { requireAuth, requireRole, safeHandler } from '../middlewares/index.ts';

export function createAdminRoutes() {
  const router = express.Router();

  router.use(requireAuth, requireRole('System Administrator'));

  router.get('/overview', safeHandler(getAdminOverview));
  router.get('/organizations', safeHandler(listAdminOrganizations));
  router.patch('/organizations/:id/status', safeHandler(updateOrganizationStatus));
  router.get('/audit-logs', safeHandler(listAuditLogs));
  router.get('/disputes', safeHandler(listAdminDisputes));
  router.patch('/disputes/:id', safeHandler(updateAdminDispute));
  router.get('/notifications', safeHandler(listAdminNotifications));

  return router;
}
