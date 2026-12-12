import { Router } from 'express';
import { servicesController } from './services.controller';
import { requireAuth, requireAdmin, validateRequest } from '../../common/middlewares';
import {
  createServiceCategorySchema,
  createServiceSchema,
  upsertServiceRateCardSchema,
  createPricingRuleSchema,
  createCouponSchema,
  validateCouponSchema,
  estimateFareSchema,
} from './services.validator';

const router = Router();

/**
 * @openapi
 * /api/v1/services/categories:
 *   get:
 *     summary: List Active Service Categories
 *     tags:
 *       - Services & Pricing
 *     responses:
 *       200:
 *         description: Active service categories retrieved
 */
router.get('/categories', servicesController.listCategories);

router.post(
  '/categories',
  requireAuth,
  requireAdmin,
  validateRequest({ body: createServiceCategorySchema }),
  servicesController.createCategory
);

/**
 * @openapi
 * /api/v1/services:
 *   get:
 *     summary: List Active Services with City Rate Cards
 *     tags:
 *       - Services & Pricing
 *     responses:
 *       200:
 *         description: Services retrieved
 */
router.get('/', servicesController.listServices);

router.post(
  '/',
  requireAuth,
  requireAdmin,
  validateRequest({ body: createServiceSchema }),
  servicesController.createService
);

router.put(
  '/:id/rate-cards',
  requireAuth,
  requireAdmin,
  validateRequest({ body: upsertServiceRateCardSchema }),
  servicesController.upsertRateCard
);

router.get('/pricing-rules', servicesController.listPricingRules);

router.post(
  '/pricing-rules',
  requireAuth,
  requireAdmin,
  validateRequest({ body: createPricingRuleSchema }),
  servicesController.createPricingRule
);

router.post(
  '/coupons',
  requireAuth,
  requireAdmin,
  validateRequest({ body: createCouponSchema }),
  servicesController.createCoupon
);

/**
 * @openapi
 * /api/v1/services/coupons/validate:
 *   post:
 *     summary: Validate Promotional Coupon & Preview Discount
 *     tags:
 *       - Services & Pricing
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Coupon validated successfully
 */
router.post(
  '/coupons/validate',
  requireAuth,
  validateRequest({ body: validateCouponSchema }),
  servicesController.validateCoupon
);

/**
 * @openapi
 * /api/v1/services/estimate:
 *   post:
 *     summary: Compute Deterministic Fare Breakdown Estimate
 *     tags:
 *       - Services & Pricing
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Fare estimate calculated successfully
 */
router.post(
  '/estimate',
  requireAuth,
  validateRequest({ body: estimateFareSchema }),
  servicesController.estimateFare
);

export const serviceRoutes = router;
