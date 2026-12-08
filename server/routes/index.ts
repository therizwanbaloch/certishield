import express from 'express';
import { getHealthStatus } from '../controllers/verification.controller.ts';
import { requireDbConnected, safeHandler } from '../middlewares/index.ts';
import { createAdminRoutes } from './admin.routes.ts';
import { createAuthRoutes } from './auth.routes.ts';
import { createOrganizationRoutes } from './organization.routes.ts';
import { createPartnerRoutes } from './partner.routes.ts';
import { createPublicRoutes } from './public.routes.ts';

export function createApiRouter() {
  const router = express.Router();

  // Health & readiness probe remains accessible even if DB is still connecting
  router.get('/health', safeHandler(getHealthStatus));

  // All subsequent routes require an active MongoDB connection
  router.use(requireDbConnected);

  router.use('/', createPublicRoutes());
  router.use('/auth', createAuthRoutes());
  router.use('/org', createOrganizationRoutes());
  router.use('/partner', createPartnerRoutes());
  router.use('/admin', createAdminRoutes());

  return router;
}
