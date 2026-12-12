import { Router } from 'express';
import { paymentsController } from './payments.controller';
import {
  requireAuth,
  requireAdmin,
  requireActiveRole,
  validateRequest,
} from '../../common/middlewares';
import { UserRole } from '../../common/constants';
import {
  initiatePaymentSchema,
  capturePaymentSchema,
  refundPaymentSchema,
  walletWithdrawSchema,
} from './payments.validator';

const router = Router();

router.use(requireAuth);

/**
 * @openapi
 * /api/v1/payments/initiate:
 *   post:
 *     tags: [Payments & Wallet]
 *     summary: Initiate a booking payment (Mock Razorpay/Cash/Online order)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Payment order initiated
 */
router.post(
  '/initiate',
  validateRequest({ body: initiatePaymentSchema }),
  paymentsController.initiatePayment
);

/**
 * @openapi
 * /api/v1/payments/{id}/capture:
 *   post:
 *     tags: [Payments & Wallet]
 *     summary: Capture an initiated payment and settle provider wallet ledger
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Payment captured and commission settled
 */
router.post(
  '/:id/capture',
  validateRequest({ body: capturePaymentSchema }),
  paymentsController.capturePayment
);

/**
 * @openapi
 * /api/v1/payments/bookings/{bookingId}:
 *   get:
 *     tags: [Payments & Wallet]
 *     summary: List payment records for a booking
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Booking payment records
 */
router.get('/bookings/:bookingId', paymentsController.getBookingPayments);

/**
 * @openapi
 * /api/v1/payments/{id}/refund:
 *   post:
 *     tags: [Payments & Wallet]
 *     summary: Process an admin refund for a captured payment
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Refund processed
 */
router.post(
  '/:id/refund',
  requireAdmin,
  validateRequest({ body: refundPaymentSchema }),
  paymentsController.refundPayment
);

/**
 * @openapi
 * /api/v1/payments/wallet:
 *   get:
 *     tags: [Payments & Wallet]
 *     summary: Get partner wallet balance and ledger transactions
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Partner wallet summary
 */
router.get(
  '/wallet',
  requireActiveRole(UserRole.PARTNER),
  paymentsController.getMyWallet
);

/**
 * @openapi
 * /api/v1/payments/wallet/withdraw:
 *   post:
 *     tags: [Payments & Wallet]
 *     summary: Withdraw available balance from partner wallet
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Withdrawal processed
 */
router.post(
  '/wallet/withdraw',
  requireActiveRole(UserRole.PARTNER),
  validateRequest({ body: walletWithdrawSchema }),
  paymentsController.withdrawFromWallet
);

export const paymentRoutes = router;
