import http from 'http';
import request from 'supertest';
import { io as ioc, Socket as ClientSocket } from 'socket.io-client';
import app from '../src/app';
import { prisma } from '../src/config/db.config';
import { TokenUtil } from '../src/common/utils/token.util';
import { UserRole } from '../src/common/constants';
import { initializeSocketGateway, closeSocketGateway } from '../src/modules/tracking/socket.gateway';

describe('Phase 10+ Production Parity: Direct Worker Dispatch & Socket.IO Gateway', () => {
  const MOB_ADMIN = '+919995000001';
  const MOB_CUSTOMER = '+919995000002';
  const MOB_WORKER = '+919995000003';
  const MOB_OUTSIDER = '+919995000004';

  const CAT_CODE = 'P10_WRK_CAT';
  const SVC_CODE = 'P10_WRK_SVC';

  let adminToken: string;
  let customerToken: string;
  let workerToken: string;
  let outsiderToken: string;

  let customerUserId: bigint;
  let workerProfileId: bigint;
  let cityId: string;
  let pickupAddressId: string;
  let categoryId: string;
  let serviceId: string;
  let bookingId: string;
  let workerAssignmentId: string;

  let httpServer: http.Server;
  let serverUrl: string;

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
    const mobiles = [MOB_ADMIN, MOB_CUSTOMER, MOB_WORKER, MOB_OUTSIDER];
    const users = await prisma.user.findMany({
      where: { mobileNumber: { in: mobiles } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);

    if (userIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.bookingAssignment.deleteMany({
        where: {
          OR: [
            { booking: { customer: { userId: { in: userIds } } } },
            { worker: { userId: { in: userIds } } },
          ],
        },
      });
      await prisma.booking.deleteMany({
        where: { customer: { userId: { in: userIds } } },
      });
      await prisma.workerAvailability.deleteMany({ where: { worker: { userId: { in: userIds } } } });
      await prisma.workerSkill.deleteMany({ where: { worker: { userId: { in: userIds } } } });
      await prisma.workerProfile.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.userAddress.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.customerProfile.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }

    await prisma.serviceRateCard.deleteMany({ where: { service: { serviceCode: SVC_CODE } } });
    await prisma.service.deleteMany({ where: { serviceCode: SVC_CODE } });
    await prisma.serviceCategory.deleteMany({ where: { categoryCode: CAT_CODE } });
  }

  beforeAll(async () => {
    await cleanup();

    let city = await prisma.city.findFirst({ where: { isActive: true } });
    if (!city) {
      city = await prisma.city.create({
        data: { cityName: 'Bengaluru', stateName: 'Karnataka', citySlug: 'bengaluru-p10', isActive: true },
      });
    }
    cityId = city.id.toString();

    let area = await prisma.area.findFirst({ where: { cityId: city.id, isActive: true } });
    if (!area) {
      area = await prisma.area.create({
        data: { cityId: city.id, areaName: 'Koramangala', postalCode: '560034', isActive: true },
      });
    }

    const cat = await prisma.serviceCategory.create({
      data: { categoryCode: CAT_CODE, categoryName: 'Worker Plumbing Tests', isActive: true },
    });
    categoryId = cat.id.toString();

    const svc = await prisma.service.create({
      data: {
        serviceCategoryId: cat.id,
        serviceCode: SVC_CODE,
        serviceName: 'Pipe Leak Fix',
        durationMinutes: 45,
        isActive: true,
      },
    });
    serviceId = svc.id.toString();

    await prisma.serviceRateCard.create({
      data: {
        serviceId: svc.id,
        cityId: city.id,
        visitingCharge: 50,
        baseServiceCharge: 350,
        minimumCharge: 350,
        isActive: true,
      },
    });

    const adm = await setupUser(MOB_ADMIN, [UserRole.ADMIN], UserRole.ADMIN);
    adminToken = adm.token;

    const cust = await setupUser(MOB_CUSTOMER, [UserRole.CUSTOMER], UserRole.CUSTOMER);
    customerUserId = cust.user.id;
    customerToken = cust.token;

    const out = await setupUser(MOB_OUTSIDER, [UserRole.CUSTOMER], UserRole.CUSTOMER);
    outsiderToken = out.token;

    const addr = await prisma.userAddress.create({
      data: {
        userId: customerUserId,
        cityId: city.id,
        areaId: area.id,
        addressType: 'HOME',
        addressLine1: '4th Block Koramangala',
        postalCode: '560034',
        latitude: 12.9352,
        longitude: 77.6245,
        isDefault: true,
      },
    });
    pickupAddressId = addr.id.toString();

    const wrk = await setupUser(MOB_WORKER, [UserRole.WORKER], UserRole.WORKER);
    workerToken = wrk.token;
    const wp = await prisma.workerProfile.create({
      data: {
        userId: wrk.user.id,
        firstName: 'Ramesh',
        lastName: 'Plumber',
        workerType: 'TECHNICIAN',
        submissionStatus: 'APPROVED',
        approvalStatus: 'APPROVED',
        primaryCityId: city.id,
        isActive: true,
      },
    });
    workerProfileId = wp.id;

    await prisma.workerSkill.create({
      data: {
        workerId: wp.id,
        serviceCategoryId: cat.id,
        verificationStatus: 'VERIFIED',
      },
    });

    await prisma.workerAvailability.create({
      data: {
        workerId: wp.id,
        isOnline: true,
        isBusy: false,
        currentLatitude: 12.936,
        currentLongitude: 77.625,
        lastHeartbeatAt: new Date(),
      },
    });

    // Boot ephemeral HTTP + Socket.IO server
    httpServer = http.createServer(app);
    initializeSocketGateway(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addrInfo = httpServer.address() as { port: number };
        serverUrl = `http://127.0.0.1:${addrInfo.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await closeSocketGateway();
    if (httpServer && httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    await cleanup();
  });

  it('dispatches booking directly to an independent worker, accepts offer, streams live tracking, and receives real-time Socket.IO events', async () => {
    // 1. Customer creates booking
    const createRes = await request(app)
      .post('/api/v1/bookings/home-services')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        serviceCategoryId: categoryId,
        cityId,
        scheduledAt: new Date(Date.now() + 3600000).toISOString(),
        pickupAddressId,
        items: [{ serviceId, quantity: 1 }],
      });
    expect(createRes.status).toBe(201);
    bookingId = createRes.body.data.id;

    // 2. Socket.IO auth & room join tests
    await expect(
      new Promise((resolve, reject) => {
        const badSocket = ioc(serverUrl, {
          path: '/socket.io',
          transports: ['websocket'],
          reconnection: false,
        });
        badSocket.on('connect_error', (err) => {
          badSocket.disconnect();
          resolve(err.message);
        });
        badSocket.on('connect', () => {
          badSocket.disconnect();
          reject(new Error('Unauthenticated socket should not connect'));
        });
      })
    ).resolves.toMatch(/missing|Unauthorized/i);

    const outsiderSocket: ClientSocket = ioc(serverUrl, {
      path: '/socket.io',
      transports: ['websocket'],
      auth: { token: outsiderToken },
      reconnection: false,
    });
    await new Promise<void>((resolve) => outsiderSocket.on('connect', resolve));
    const outsiderJoin = await new Promise<any>((resolve) => {
      outsiderSocket.emit('booking:join', { bookingId }, resolve);
    });
    expect(outsiderJoin.ok).toBe(false);
    expect(outsiderJoin.error).toMatch(/Forbidden/i);
    outsiderSocket.disconnect();

    const custSocket: ClientSocket = ioc(serverUrl, {
      path: '/socket.io',
      transports: ['websocket'],
      auth: { token: customerToken },
      reconnection: false,
    });
    await new Promise<void>((resolve) => custSocket.on('connect', resolve));
    const custJoin = await new Promise<any>((resolve) => {
      custSocket.emit('booking:join', { bookingId }, resolve);
    });
    expect(custJoin.ok).toBe(true);

    // 3. Admin dispatches specifically to direct independent worker
    const dispRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/dispatch`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ includeWorkers: true, targetWorkerIds: [workerProfileId.toString()] });
    expect(dispRes.status).toBe(200);
    expect(dispRes.body.data.offersDispatched).toBeGreaterThanOrEqual(1);

    // 4. Worker lists offers & accepts offer
    const offersRes = await request(app)
      .get('/api/v1/bookings/dispatch/worker-offers')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(offersRes.status).toBe(200);
    expect(offersRes.body.data.length).toBeGreaterThanOrEqual(1);
    workerAssignmentId = offersRes.body.data[0].assignmentId;

    const statusEventPromise = new Promise<any>((resolve) => {
      custSocket.once('booking:status', resolve);
    });

    const acceptRes = await request(app)
      .post(`/api/v1/bookings/dispatch/worker-offers/${workerAssignmentId}/accept`)
      .set('Authorization', `Bearer ${workerToken}`);
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.bookingStatus).toBe('ACCEPTED');

    // Socket.IO customer should receive real-time booking:status broadcast
    const socketEvent = await statusEventPromise;
    expect(socketEvent.bookingId).toBe(bookingId);
    expect(socketEvent.bookingStatus).toBe('ACCEPTED');
    custSocket.disconnect();

    // 5. Live tracking returns direct worker telemetry cleanly (null partner handled)
    const liveRes = await request(app)
      .get(`/api/v1/tracking/bookings/${bookingId}/live`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(liveRes.status).toBe(200);
    expect(liveRes.body.data.assignedPartner).toBeNull();
    expect(liveRes.body.data.assignedWorker.workerId).toBe(workerProfileId.toString());
    expect(liveRes.body.data.liveLocation.latitude).toBeCloseTo(12.936, 3);

    // 6. Worker transitions booking to IN_PROGRESS and COMPLETED, freeing availability lock
    const startRes = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ status: 'IN_PROGRESS' });
    expect(startRes.status).toBe(200);

    const completeRes = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ status: 'COMPLETED' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.bookingStatus).toBe('COMPLETED');

    const availAfter = await prisma.workerAvailability.findUnique({
      where: { workerId: workerProfileId },
    });
    expect(availAfter?.isBusy).toBe(false);
  });
});
