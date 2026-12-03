import express from 'express';
import {
  correctCertificate,
  issueCertificate,
  issueCertificateBatch,
  listOrgCertificates,
  revokeCertificate,
} from '../controllers/certificate.controller.ts';
import {
  changeOrgSubscription,
  createOrgOperator,
  getOrgOverview,
  listOrgDisputes,
  listOrgNotifications,
  listOrgOperators,
  rotatePartnerApiKey,
  toggleOrgOperator,
  updateOrgDispute,
  updateOrgProfile,
} from '../controllers/organization.controller.ts';
import {
  createOrgWalletRequest,
  createPaddleTransaction,
  createRazorpayOrder,
  listOrgPayments,
  listOrgWalletRequests,
  submitLocalPayment,
  verifyPaddleTransaction,
  verifyRazorpayPayment,
} from '../controllers/payment.controller.ts';
import { requireAuth, requireRole, safeHandler } from '../middlewares/index.ts';

export function createOrganizationRoutes() {
  const router = express.Router();

  router.use(requireAuth);

  // Shared Organization Administrator + Certificate Operator routes
  router.get(
    '/overview',
    requireRole('Organization Administrator', 'Certificate Operator'),
    safeHandler(getOrgOverview)
  );
  router.get(
    '/certificates',
    requireRole('Organization Administrator', 'Certificate Operator'),
    safeHandler(listOrgCertificates)
  );
  router.post(
    '/certificates',
    requireRole('Organization Administrator', 'Certificate Operator'),
    safeHandler(issueCertificate)
  );
  router.post(
    '/certificates/batch',
    requireRole('Organization Administrator', 'Certificate Operator'),
    safeHandler(issueCertificateBatch)
  );
  router.post(
    '/certificates/:id/revoke',
    requireRole('Organization Administrator', 'Certificate Operator'),
    safeHandler(revokeCertificate)
  );
  router.get(
    '/disputes',
    requireRole('Organization Administrator', 'Certificate Operator'),
    safeHandler(listOrgDisputes)
  );
  router.get(
    '/notifications',
    requireRole('Organization Administrator', 'Certificate Operator'),
    safeHandler(listOrgNotifications)
  );

  // Organization Administrator only routes
  router.patch(
    '/profile',
    requireRole('Organization Administrator'),
    safeHandler(updateOrgProfile)
  );
  router.post(
    '/subscription',
    requireRole('Organization Administrator'),
    safeHandler(changeOrgSubscription)
  );
  router.get(
    '/payments',
    requireRole('Organization Administrator'),
    safeHandler(listOrgPayments)
  );
  router.post(
    '/payments/paddle/order',
    requireRole('Organization Administrator'),
    safeHandler(createPaddleTransaction)
  );
  router.post(
    '/payments/paddle/verify',
    requireRole('Organization Administrator'),
    safeHandler(verifyPaddleTransaction)
  );
  router.post(
    '/payments/razorpay/order',
    requireRole('Organization Administrator'),
    safeHandler(createRazorpayOrder)
  );
  router.post(
    '/payments/razorpay/verify',
    requireRole('Organization Administrator'),
    safeHandler(verifyRazorpayPayment)
  );
  router.post(
    '/payments/local',
    requireRole('Organization Administrator'),
    safeHandler(submitLocalPayment)
  );
  router.get(
    '/wallet-requests',
    requireRole('Organization Administrator'),
    safeHandler(listOrgWalletRequests)
  );
  router.post(
    '/wallet-requests',
    requireRole('Organization Administrator'),
    safeHandler(createOrgWalletRequest)
  );
  router.post(
    '/api-key',
    requireRole('Organization Administrator'),
    safeHandler(rotatePartnerApiKey)
  );
  router.get(
    '/operators',
    requireRole('Organization Administrator'),
    safeHandler(listOrgOperators)
  );
  router.post(
    '/operators',
    requireRole('Organization Administrator'),
    safeHandler(createOrgOperator)
  );
  router.patch(
    '/operators/:id',
    requireRole('Organization Administrator'),
    safeHandler(toggleOrgOperator)
  );
  router.patch(
    '/certificates/:id',
    requireRole('Organization Administrator'),
    safeHandler(correctCertificate)
  );
  router.patch(
    '/disputes/:id',
    requireRole('Organization Administrator'),
    safeHandler(updateOrgDispute)
  );

  return router;
}
