import express from 'express';
import {
  getPublicPaymentMethods,
  handlePaddleWebhook,
} from '../controllers/payment.controller.ts';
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
  router.get('/payments/methods', safeHandler(getPublicPaymentMethods));
  router.post('/webhooks/paddle', safeHandler(handlePaddleWebhook));
  router.get('/verify', verifyRateLimiter, safeHandler(verifyCertificate));
  router.get('/certificates/:certificateId/qr', safeHandler(getCertificateQr));
  router.post('/disputes', verifyRateLimiter, safeHandler(submitDisputeReport));

  return router;
}
