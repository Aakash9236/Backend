import { Router } from 'express';
import { healthRoutes } from '../modules/health/health.routes';
import { authRoutes } from '../modules/auth/auth.routes';
import { userRoutes } from '../modules/users/users.routes';
import { customerRoutes } from '../modules/customers/customers.routes';
import { partnerRoutes } from '../modules/partners/partners.routes';
import { adminRoutes } from '../modules/admin/admin.routes';
import { locationRoutes } from '../modules/locations/locations.routes';
import { vehicleRoutes, adminVehicleRoutes } from '../modules/vehicles';
import {
  driverRoutes,
  driverPartnerRoutes,
  driverAdminRoutes,
} from '../modules/drivers';
import {
  workerRoutes,
  workerPartnerRoutes,
  workerAdminRoutes,
} from '../modules/workers';
import {
  serviceRoutes,
  servicesController,
  estimateFareSchema,
  validateCouponSchema,
} from '../modules/services';
import { shiftingRoutes } from '../modules/shifting';
import { bookingRoutes } from '../modules/bookings';
import { trackingRoutes } from '../modules/tracking';
import { paymentRoutes } from '../modules/payments';
import {
  notificationRoutes,
  notificationsController,
  createReviewSchema,
} from '../modules/notifications';
import { requireAuth, validateRequest } from '../common/middlewares';

const router = Router();

// API V1 Base Router
router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/customers', customerRoutes);
router.use('/partners/vehicles', vehicleRoutes);
router.use('/partners/drivers', driverPartnerRoutes);
router.use('/partners/workers', workerPartnerRoutes);
router.use('/partners', partnerRoutes);
router.use('/admin/vehicles', adminVehicleRoutes);
router.use('/admin/drivers', driverAdminRoutes);
router.use('/admin/workers', workerAdminRoutes);
router.use('/admin', adminRoutes);
router.use('/locations', locationRoutes);
router.use('/vehicles', vehicleRoutes);
router.use('/drivers', driverRoutes);
router.use('/workers', workerRoutes);
router.use('/services', serviceRoutes);
router.use('/shifting', shiftingRoutes);
router.use('/bookings', bookingRoutes);
router.use('/tracking', trackingRoutes);
router.use('/payments', paymentRoutes);
router.use('/notifications', notificationRoutes);

// Top-level roadmap route aliases
router.post(
  '/pricing/estimate',
  requireAuth,
  validateRequest({ body: estimateFareSchema }),
  servicesController.estimateFare
);
router.post(
  '/coupons/apply',
  requireAuth,
  validateRequest({ body: validateCouponSchema }),
  servicesController.validateCoupon
);
router.post(
  '/reviews',
  requireAuth,
  validateRequest({ body: createReviewSchema }),
  notificationsController.submitReview
);
router.get('/reviews/users/:userId', notificationsController.getUserRatings);
router.get('/reviews/bookings/:bookingId', notificationsController.getBookingReviews);

export const apiV1Routes = router;
