import express from 'express';
import {
  partnerGetCertificate,
  partnerIssueCertificate,
  partnerListCertificates,
  partnerRevokeCertificate,
  requirePartnerApiKey,
} from '../controllers/partner.controller.ts';
import { safeHandler, verifyRateLimiter } from '../middlewares/index.ts';

export function createPartnerRoutes() {
  const router = express.Router();

  router.use(verifyRateLimiter, safeHandler(requirePartnerApiKey));

  router.get('/certificates', safeHandler(partnerListCertificates));
  router.post('/certificates', safeHandler(partnerIssueCertificate));
  router.get('/certificates/:certificateId', safeHandler(partnerGetCertificate));
  router.post('/certificates/:certificateId/revoke', safeHandler(partnerRevokeCertificate));

  return router;
}
