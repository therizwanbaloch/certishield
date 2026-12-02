import express from 'express';
import {
  getCertificateQr,
  getPackagesCatalog,
  submitDisputeReport,
  verifyCertificate,
} from '../controllers/verification.controller.ts';
import { safeHandler, verifyRateLimiter } from '../middlewares/index.ts';

export function createPublicRoutes() {
  const router = express.Router();

  router.get('/packages', getPackagesCatalog);
  router.get('/verify', verifyRateLimiter, safeHandler(verifyCertificate));
  router.get('/certificates/:certificateId/qr', safeHandler(getCertificateQr));
  router.post('/disputes', verifyRateLimiter, safeHandler(submitDisputeReport));

  return router;
}
