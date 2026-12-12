import request from 'supertest';
import app from '../src/app';
import { prisma } from '../src/config/db.config';
import { TokenUtil } from '../src/common/utils/token.util';
import { UserRole } from '../src/common/constants';

describe('Phases 7-12: Catalog, Pricing, Bookings, Concurrent Dispatch, Tracking, Payments, Wallets, Notifications & Reviews E2E', () => {
  const MOB_ADMIN = '+919991000001';
  const MOB_CUSTOMER = '+919991000002';
  const MOB_PARTNER_1 = '+919991000003';
  const MOB_PARTNER_2 = '+919991000004';

  let adminToken: string;
  let customerUserId: bigint;
  let customerToken: string;
  let partner1UserId: bigint;
  let partner1ProfileId: bigint;
  let partner1Token: string;
  let partner2UserId: bigint;
  let partner2ProfileId: bigint;
  let partner2Token: string;

  let cityId: string;
  let areaId: string;
  let pickupAddressId: string;
  let dropAddressId: string;

  let categoryId: string;
  let serviceId: string;
  let inventoryCategoryId: string;
  let inventoryItemId: string;
  let vehicleTypeId: string;

  const COUPON_CODE = 'TESTSAVE20';

  async function setupUser(mobileNumber: string, roles: string[], activeRole: string) {
    let user = await prisma.user.findUnique({ where: { mobileNumber } });
    if (!user) {
      user = await prisma.user.create({
        data: { mobileNumber, accountStatus: 'ACTIVE', isMobileVerified: true },
      });
    }
    for (const rName of roles) {
      let role = await prisma.role.findUnique({ where: { roleName: rName } });
      if (!role) role = await prisma.role.create({ data: { roleName: rName } });
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId: role.id } },
        create: { userId: user.id, roleId: role.id },
        update: {},
      });
    }
    const session = await prisma.userSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: TokenUtil.hashToken(TokenUtil.generateRefreshToken()),
        expiresAt: TokenUtil.calculateExpiryDate('7d'),
      },
    });
    const token = TokenUtil.generateAccessToken({
      userId: user.id.toString(),
      mobileNumber: user.mobileNumber,
      roles,
      activeRole,
      sessionId: session.id.toString(),
    });
    return { user, token };
  }

  async function cleanup() {
    const mobiles = [MOB_ADMIN, MOB_CUSTOMER, MOB_PARTNER_1, MOB_PARTNER_2];
    const users = await prisma.user.findMany({
      where: { mobileNumber: { in: mobiles } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);

    if (userIds.length > 0) {
      await prisma.reviewRating.deleteMany({
        where: { OR: [{ reviewerUserId: { in: userIds } }, { revieweeUserId: { in: userIds } }] },
      });
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.partnerLocationHistory.deleteMany({
        where: { partner: { userId: { in: userIds } } },
      });
      await prisma.partnerLiveLocation.deleteMany({
        where: { partner: { userId: { in: userIds } } },
      });
      await prisma.partnerAvailability.deleteMany({
        where: { partner: { userId: { in: userIds } } },
      });
      await prisma.walletTransaction.deleteMany({
        where: { wallet: { partner: { userId: { in: userIds } } } },
      });
      await prisma.partnerWallet.deleteMany({
        where: { partner: { userId: { in: userIds } } },
      });
      await prisma.refund.deleteMany({
        where: { booking: { customer: { userId: { in: userIds } } } },
      });
      await prisma.payment.deleteMany({
        where: { booking: { customer: { userId: { in: userIds } } } },
      });
      await prisma.bookingAssignment.deleteMany({
        where: {
          OR: [
            { booking: { customer: { userId: { in: userIds } } } },
            { partner: { userId: { in: userIds } } },
          ],
        },
      });
      await prisma.booking.deleteMany({
        where: { customer: { userId: { in: userIds } } },
      });
      await prisma.userAddress.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.customerProfile.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.partnerSkill.deleteMany({ where: { partner: { userId: { in: userIds } } } });
      await prisma.partnerServiceArea.deleteMany({ where: { partner: { userId: { in: userIds } } } });
      await prisma.partnerProfile.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }

    await prisma.coupon.deleteMany({ where: { couponCode: COUPON_CODE } });
    await prisma.pricingRule.deleteMany({
      where: { category: { categoryCode: 'E2E_CAT_SHIFT' } },
    });
    await prisma.serviceRateCard.deleteMany({
      where: { service: { serviceCode: 'E2E_AC_CLEAN' } },
    });
    await prisma.service.deleteMany({ where: { serviceCode: 'E2E_AC_CLEAN' } });
    await prisma.vehicleType.deleteMany({ where: { typeCode: 'E2E_TATA_ACE' } });
    await prisma.inventoryItem.deleteMany({
      where: { category: { categoryName: 'E2E Furniture' } },
    });
    await prisma.inventoryCategory.deleteMany({ where: { categoryName: 'E2E Furniture' } });
    await prisma.serviceCategory.deleteMany({ where: { categoryCode: 'E2E_CAT_SHIFT' } });
  }

  beforeAll(async () => {
    await cleanup();

    // Ensure seed city & area exist
    let city = await prisma.city.findFirst({ where: { isActive: true } });
    if (!city) {
      city = await prisma.city.create({
        data: { cityName: 'Bengaluru', stateName: 'Karnataka', citySlug: 'bengaluru-e2e', isActive: true },
      });
    }
    cityId = city.id.toString();

    let area = await prisma.area.findFirst({ where: { cityId: city.id, isActive: true } });
    if (!area) {
      area = await prisma.area.create({
        data: { cityId: city.id, areaName: 'Indiranagar', postalCode: '560038', isActive: true },
      });
    }
    areaId = area.id.toString();

    const adm = await setupUser(MOB_ADMIN, [UserRole.ADMIN], UserRole.ADMIN);
    adminToken = adm.token;

    const cust = await setupUser(MOB_CUSTOMER, [UserRole.CUSTOMER], UserRole.CUSTOMER);
    customerUserId = cust.user.id;
    customerToken = cust.token;

    const addr1 = await prisma.userAddress.create({
      data: {
        userId: customerUserId,
        cityId: city.id,
        areaId: area.id,
        addressType: 'HOME',
        addressLine1: '100 Feet Road, Indiranagar',
        postalCode: '560038',
        latitude: 12.9716,
        longitude: 77.5946,
        isDefault: true,
      },
    });
    pickupAddressId = addr1.id.toString();

    const addr2 = await prisma.userAddress.create({
      data: {
        userId: customerUserId,
        cityId: city.id,
        areaId: area.id,
        addressType: 'WORK',
        addressLine1: 'MG Road',
        postalCode: '560001',
        latitude: 12.9756,
        longitude: 77.6066,
      },
    });
    dropAddressId = addr2.id.toString();

    const p1 = await setupUser(MOB_PARTNER_1, [UserRole.PARTNER], UserRole.PARTNER);
    partner1UserId = p1.user.id;
    partner1Token = p1.token;
    const prof1 = await prisma.partnerProfile.create({
      data: {
        userId: partner1UserId,
        profileType: 'INDIVIDUAL',
        legalName: 'Partner One Logistics',
        businessName: 'P1 Movers',
        approvalStatus: 'APPROVED',
      },
    });
    partner1ProfileId = prof1.id;

    const p2 = await setupUser(MOB_PARTNER_2, [UserRole.PARTNER], UserRole.PARTNER);
    partner2UserId = p2.user.id;
    partner2Token = p2.token;
    const prof2 = await prisma.partnerProfile.create({
      data: {
        userId: partner2UserId,
        profileType: 'INDIVIDUAL',
        legalName: 'Partner Two Logistics',
        businessName: 'P2 Movers',
        approvalStatus: 'APPROVED',
      },
    });
    partner2ProfileId = prof2.id;
  });

  afterAll(async () => {
    await cleanup();
  });

  describe('1. Catalog, Shifting Inventory, Pricing Rules & Coupon Validation', () => {
    it('Admin creates category, service, rate card, shifting inventory, vehicle type, pricing rule, and coupon', async () => {
      const catRes = await request(app)
        .post('/api/v1/services/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ categoryCode: 'E2E_CAT_SHIFT', categoryName: 'E2E Home Services & Shifting' });
      expect(catRes.status).toBe(201);
      categoryId = catRes.body.data.id;

      const svcRes = await request(app)
        .post('/api/v1/services')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          serviceCategoryId: categoryId,
          serviceCode: 'E2E_AC_CLEAN',
          serviceName: 'Split AC Deep Cleaning',
          durationMinutes: 60,
        });
      expect(svcRes.status).toBe(201);
      serviceId = svcRes.body.data.id;

      const rcRes = await request(app)
        .put(`/api/v1/services/${serviceId}/rate-cards`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          cityId,
          visitingCharge: 100,
          baseServiceCharge: 500,
          minimumCharge: 500,
        });
      expect(rcRes.status).toBe(200);

      const invCatRes = await request(app)
        .post('/api/v1/shifting/inventory-categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ categoryName: 'E2E Furniture', displayOrder: 1 });
      expect(invCatRes.status).toBe(201);
      inventoryCategoryId = invCatRes.body.data.id;

      const invItemRes = await request(app)
        .post('/api/v1/shifting/inventory-items')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          inventoryCategoryId,
          itemName: '3-Seater Sofa',
          estimatedVolumeCuft: 40,
          basePackingCharge: 200,
          requiresDismantling: false,
          fragile: false,
        });
      expect(invItemRes.status).toBe(201);
      inventoryItemId = invItemRes.body.data.id;

      const vtRes = await request(app)
        .post('/api/v1/shifting/vehicle-types')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          serviceCategoryId: categoryId,
          typeCode: 'E2E_TATA_ACE',
          typeName: 'Tata Ace Mini Truck',
          capacityKg: 750,
          volumeCuft: 220,
          baseFare: 500,
          perKmRate: 25,
        });
      expect(vtRes.status).toBe(201);
      vehicleTypeId = vtRes.body.data.id;

      const prRes = await request(app)
        .post('/api/v1/services/pricing-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          cityId,
          serviceCategoryId: categoryId,
          vehicleTypeId,
          baseFare: 500,
          baseDistanceKm: 2,
          perKmRate: 30,
          helperChargePerPerson: 300,
          floorChargeWithoutElevator: 100,
          volumeRatePerCuft: 5,
          surgeMultiplier: 1,
        });
      expect(prRes.status).toBe(201);

      const now = new Date();
      const later = new Date(now.getTime() + 86400000 * 10);
      const couponRes = await request(app)
        .post('/api/v1/services/coupons')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          couponCode: COUPON_CODE,
          discountType: 'PERCENTAGE',
          discountValue: 20,
          maxDiscountAmount: 200,
          minBookingAmount: 300,
          validFrom: now.toISOString(),
          validUntil: later.toISOString(),
        });
      expect(couponRes.status).toBe(201);
    });

    it('Customer estimates shifting fare with inventory, labor, and coupon via /api/v1/pricing/estimate', async () => {
      const res = await request(app)
        .post('/api/v1/pricing/estimate')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          bookingType: 'HOME_SHIFTING',
          cityId,
          serviceCategoryId: categoryId,
          vehicleTypeId,
          distanceKm: 10,
          inventoryItems: [{ inventoryItemId, quantity: 1, needsPacking: true }],
          helpersCount: 2,
          pickupFloor: 2,
          pickupHasElevator: false,
          dropFloor: 1,
          dropHasElevator: true,
          couponCode: COUPON_CODE,
        });

      expect(res.status).toBe(200);
      expect(res.body.data.baseFare).toBe(500);
      expect(res.body.data.distanceFare).toBe(240); // (10 - 2) * 30
      expect(res.body.data.inventoryVolumeFare).toBe(200); // 40 * 5
      expect(res.body.data.packingCharge).toBe(200);
      expect(res.body.data.laborCharge).toBe(600); // 2 * 300
      expect(res.body.data.floorCharge).toBe(200); // 2 * 100 (drop has elevator)
      expect(res.body.data.discountAmount).toBe(200); // capped at 200
      expect(res.body.data.totalFare).toBeGreaterThan(1700);
    });
  });

  describe('2. Tracking, Booking Creation, Concurrent Dispatch Race, Lifecycle & Settlement', () => {
    let bookingId: string;
    let totalFare: number;
    let offer1Id: string;
    let offer2Id: string;
    let paymentId: string;

    it('Partners go online and update GPS locations; nearby search discovers them', async () => {
      for (const token of [partner1Token, partner2Token]) {
        const av = await request(app)
          .post('/api/v1/tracking/availability')
          .set('Authorization', `Bearer ${token}`)
          .send({ isOnline: true });
        expect(av.status).toBe(200);
        expect(av.body.data.isOnline).toBe(true);

        const loc = await request(app)
          .post('/api/v1/tracking/location')
          .set('Authorization', `Bearer ${token}`)
          .send({ latitude: 12.972, longitude: 77.595, batteryPercentage: 85 });
        expect(loc.status).toBe(200);
      }

      const nearby = await request(app)
        .get('/api/v1/tracking/nearby?latitude=12.9716&longitude=77.5946&radiusKm=5')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(nearby.status).toBe(200);
      expect(nearby.body.data.length).toBeGreaterThanOrEqual(2);
    });

    it('Customer creates HOME_SERVICE booking with coupon & initiates idempotent payment', async () => {
      const bRes = await request(app)
        .post('/api/v1/bookings/home-services')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          serviceCategoryId: categoryId,
          cityId,
          scheduledAt: new Date(Date.now() + 3600000).toISOString(),
          pickupAddressId,
          couponCode: COUPON_CODE,
          items: [{ serviceId, quantity: 2 }],
        });

      expect(bRes.status).toBe(201);
      bookingId = bRes.body.data.id;
      totalFare = bRes.body.data.fareBreakdown.totalFare;
      expect(bRes.body.data.bookingStatus).toBe('REQUESTED');
      expect(totalFare).toBeGreaterThan(0);

      // Payment initiation + idempotent replay
      const idempKey = `idem_${bookingId}_pay_1`;
      const p1 = await request(app)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          bookingId,
          paymentMethod: 'ONLINE_RAZORPAY',
          idempotencyKey: idempKey,
        });
      expect(p1.status).toBe(201);
      paymentId = p1.body.data.id;

      const p2 = await request(app)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          bookingId,
          paymentMethod: 'ONLINE_RAZORPAY',
          idempotencyKey: idempKey,
        });
      expect(p2.status).toBe(201);
      expect(p2.body.data.id).toBe(paymentId);

      const cap = await request(app)
        .post(`/api/v1/payments/${paymentId}/capture`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ gatewayPaymentId: 'pay_test_123' });
      expect(cap.status).toBe(200);
      expect(cap.body.data.paymentStatus).toBe('CAPTURED');
    });

    it('Admin dispatches booking to matched partners & concurrent accept allows strictly one winner', async () => {
      const dRes = await request(app)
        .post(`/api/v1/bookings/${bookingId}/dispatch`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          targetPartnerIds: [partner1ProfileId.toString(), partner2ProfileId.toString()],
        });

      expect(dRes.status).toBe(200);
      expect(dRes.body.data.offersDispatched).toBe(2);
      offer1Id = dRes.body.data.offers[0].assignmentId;
      offer2Id = dRes.body.data.offers[1].assignmentId;

      // Concurrent acceptance race
      const [acc1, acc2] = await Promise.all([
        request(app)
          .post(`/api/v1/bookings/dispatch/offers/${offer1Id}/accept`)
          .set('Authorization', `Bearer ${partner1Token}`),
        request(app)
          .post(`/api/v1/bookings/dispatch/offers/${offer2Id}/accept`)
          .set('Authorization', `Bearer ${partner2Token}`),
      ]);

      const statuses = [acc1.status, acc2.status].sort();
      expect(statuses).toEqual([200, 409]);

      const winnerToken = acc1.status === 200 ? partner1Token : partner2Token;

      // Winner records GPS breadcrumb for active booking
      const trackPost = await request(app)
        .post('/api/v1/tracking/location')
        .set('Authorization', `Bearer ${winnerToken}`)
        .send({ latitude: 12.9735, longitude: 77.598, bookingId });
      expect(trackPost.status).toBe(200);

      // Customer inspects live tracking
      const trackGet = await request(app)
        .get(`/api/v1/tracking/bookings/${bookingId}/live`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(trackGet.status).toBe(200);
      expect(trackGet.body.data.breadcrumbs.length).toBeGreaterThanOrEqual(1);

      // Winner executes full booking lifecycle
      for (const nextStatus of ['PARTNER_ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED']) {
        const stRes = await request(app)
          .patch(`/api/v1/bookings/${bookingId}/status`)
          .set('Authorization', `Bearer ${winnerToken}`)
          .send({ status: nextStatus });
        expect(stRes.status).toBe(200);
        expect(stRes.body.data.bookingStatus).toBe(nextStatus);
      }

      // Verify wallet settled for winner (net 85% of totalFare)
      const walletRes = await request(app)
        .get('/api/v1/payments/wallet')
        .set('Authorization', `Bearer ${winnerToken}`);
      expect(walletRes.status).toBe(200);
      expect(walletRes.body.data.availableBalance).toBeGreaterThan(0);
      expect(walletRes.body.data.transactions.length).toBeGreaterThanOrEqual(2);

      // Withdraw partial balance and reject overdraft
      const wdRes = await request(app)
        .post('/api/v1/payments/wallet/withdraw')
        .set('Authorization', `Bearer ${winnerToken}`)
        .send({ amount: 50 });
      expect(wdRes.status).toBe(200);

      const overdraft = await request(app)
        .post('/api/v1/payments/wallet/withdraw')
        .set('Authorization', `Bearer ${winnerToken}`)
        .send({ amount: 999999 });
      expect(overdraft.status).toBe(400);
    });

    it('Customer receives notifications, submits rating, and admin processes partial refund', async () => {
      const notifRes = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(notifRes.status).toBe(200);
      expect(notifRes.body.data.length).toBeGreaterThanOrEqual(1);

      const readAll = await request(app)
        .patch('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(readAll.status).toBe(200);

      const revRes = await request(app)
        .post('/api/v1/reviews')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          bookingId,
          rating: 5,
          reviewTitle: 'Excellent Work',
          comment: 'Very punctual and clean.',
          tags: ['punctual', 'professional'],
        });
      expect(revRes.status).toBe(201);

      const dupRev = await request(app)
        .post('/api/v1/reviews')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ bookingId, rating: 4 });
      expect(dupRev.status).toBe(409);

      const refundRes = await request(app)
        .post(`/api/v1/payments/${paymentId}/refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ refundAmount: 100, refundReason: 'Goodwill discount adjustment' });
      expect(refundRes.status).toBe(200);
      expect(refundRes.body.data.paymentStatus).toBe('PARTIALLY_REFUNDED');
    });

    it('Customer creates HOME_SHIFTING booking and cancels cleanly', async () => {
      const shiftRes = await request(app)
        .post('/api/v1/bookings/shifting')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          bookingType: 'HOME_SHIFTING',
          serviceCategoryId: categoryId,
          cityId,
          scheduledAt: new Date(Date.now() + 7200000).toISOString(),
          pickupAddressId,
          dropAddressId,
          vehicleTypeId,
          distanceKm: 8,
          inventoryItems: [{ inventoryItemId, quantity: 2, needsPacking: true }],
          laborDetails: {
            pickupFloor: 1,
            pickupHasElevator: false,
            dropFloor: 0,
            dropHasElevator: true,
            helpersCountRequested: 2,
          },
        });
      expect(shiftRes.status).toBe(201);
      expect(shiftRes.body.data.bookingType).toBe('HOME_SHIFTING');

      const cancelRes = await request(app)
        .patch(`/api/v1/bookings/${shiftRes.body.data.id}/cancel`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ reason: 'Schedule postponed by customer' });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.bookingStatus).toBe('CANCELLED');
    });
  });
});
