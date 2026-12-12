import { prisma } from '../../config/db.config';
import { redisClient, isRedisAvailable } from '../../config/redis.config';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors';
import { UserRole } from '../../common/constants';

const GEO_PARTNERS_KEY = 'geo:partners:online';

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export class TrackingService {
  public async updatePartnerAvailability(partnerUserIdStr: string, isOnline: boolean) {
    const partner = await prisma.partnerProfile.findUnique({
      where: { userId: BigInt(partnerUserIdStr) },
      include: { availability: true, liveLocation: true },
    });

    if (!partner) throw new ForbiddenError('Partner profile not found.');
    if (partner.approvalStatus !== 'APPROVED') {
      throw new ForbiddenError('Only APPROVED partners can toggle online availability.');
    }

    if (!isOnline && partner.availability?.isBusy) {
      throw new ConflictError('Cannot go offline while assigned to an active booking.');
    }

    const updated = await prisma.partnerAvailability.upsert({
      where: { partnerId: partner.id },
      create: {
        partnerId: partner.id,
        isOnline,
        isBusy: false,
        lastHeartbeatAt: new Date(),
      },
      update: {
        isOnline,
        lastHeartbeatAt: new Date(),
      },
    });

    if (isRedisAvailable && redisClient) {
      try {
        if (isOnline && partner.liveLocation) {
          await redisClient.geoadd(
            GEO_PARTNERS_KEY,
            Number(partner.liveLocation.longitude),
            Number(partner.liveLocation.latitude),
            partner.id.toString()
          );
        } else if (!isOnline) {
          await redisClient.zrem(GEO_PARTNERS_KEY, partner.id.toString());
        }
      } catch {
        // Degrade gracefully when Redis is offline
      }
    }

    return {
      partnerId: updated.partnerId.toString(),
      isOnline: updated.isOnline,
      isBusy: updated.isBusy,
      currentBookingId: updated.currentBookingId ? updated.currentBookingId.toString() : null,
      lastHeartbeatAt: updated.lastHeartbeatAt.toISOString(),
    };
  }

  public async updatePartnerLocation(
    partnerUserIdStr: string,
    input: {
      latitude: number;
      longitude: number;
      heading?: number | null;
      speedKph?: number | null;
      accuracyMeters?: number | null;
      batteryPercentage?: number | null;
      bookingId?: string | number | null;
    }
  ) {
    const partner = await prisma.partnerProfile.findUnique({
      where: { userId: BigInt(partnerUserIdStr) },
      include: { availability: true },
    });

    if (!partner) throw new ForbiddenError('Partner profile not found.');
    if (partner.approvalStatus !== 'APPROVED') {
      throw new ForbiddenError('Only APPROVED partners can stream live GPS locations.');
    }

    let bookingId: bigint | null = input.bookingId
      ? BigInt(input.bookingId)
      : partner.availability?.currentBookingId ?? null;

    if (bookingId !== null) {
      const assignment = await prisma.bookingAssignment.findUnique({
        where: { bookingId_partnerId: { bookingId, partnerId: partner.id } },
      });
      if (!assignment || assignment.assignmentStatus !== 'ACCEPTED') {
        if (input.bookingId) {
          throw new ForbiddenError('You are not actively assigned to the specified booking.');
        }
        bookingId = null;
      }
    }

    const now = new Date();

    const liveLocation = await prisma.$transaction(async (tx) => {
      const live = await tx.partnerLiveLocation.upsert({
        where: { partnerId: partner.id },
        create: {
          partnerId: partner.id,
          latitude: input.latitude,
          longitude: input.longitude,
          heading: input.heading ?? null,
          speedKph: input.speedKph ?? null,
          accuracyMeters: input.accuracyMeters ?? null,
          batteryPercentage: input.batteryPercentage ?? null,
          recordedAt: now,
        },
        update: {
          latitude: input.latitude,
          longitude: input.longitude,
          heading: input.heading ?? null,
          speedKph: input.speedKph ?? null,
          accuracyMeters: input.accuracyMeters ?? null,
          batteryPercentage: input.batteryPercentage ?? null,
          recordedAt: now,
        },
      });

      await tx.partnerAvailability.upsert({
        where: { partnerId: partner.id },
        create: {
          partnerId: partner.id,
          isOnline: false,
          lastHeartbeatAt: now,
        },
        update: {
          lastHeartbeatAt: now,
        },
      });

      if (bookingId !== null) {
        await tx.partnerLocationHistory.create({
          data: {
            partnerId: partner.id,
            bookingId,
            latitude: input.latitude,
            longitude: input.longitude,
            heading: input.heading ?? null,
            speedKph: input.speedKph ?? null,
            recordedAt: now,
          },
        });
      }

      return live;
    });

    if (isRedisAvailable && redisClient && partner.availability?.isOnline) {
      try {
        await redisClient.geoadd(
          GEO_PARTNERS_KEY,
          input.longitude,
          input.latitude,
          partner.id.toString()
        );
      } catch {
        // Ignore Redis error
      }
    }

    return {
      partnerId: liveLocation.partnerId.toString(),
      latitude: Number(liveLocation.latitude),
      longitude: Number(liveLocation.longitude),
      heading: liveLocation.heading ? Number(liveLocation.heading) : null,
      speedKph: liveLocation.speedKph ? Number(liveLocation.speedKph) : null,
      batteryPercentage: liveLocation.batteryPercentage,
      bookingId: bookingId ? bookingId.toString() : null,
      recordedAt: liveLocation.recordedAt.toISOString(),
    };
  }

  public async getLiveTrackingForBooking(
    userIdStr: string,
    roles: string[],
    bookingIdStr: string
  ) {
    const userId = BigInt(userIdStr);
    const bookingId = BigInt(bookingIdStr);

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: { select: { userId: true } },
        assignments: {
          where: { assignmentStatus: 'ACCEPTED' },
          include: {
            partner: {
              include: { liveLocation: true },
            },
            worker: {
              include: { availability: true },
            },
          },
        },
      },
    });

    if (!booking) throw new NotFoundError('Booking not found.');

    const isAdmin = roles.includes(UserRole.ADMIN) || roles.includes(UserRole.SUPER_ADMIN);
    const isCustomer = booking.customer.userId === userId;
    const isProvider = booking.assignments.some(
      (a) => a.partner?.userId === userId || a.worker?.userId === userId
    );
    if (!isAdmin && !isCustomer && !isProvider) {
      throw new ForbiddenError('You do not have permission to view tracking for this booking.');
    }

    const activeAssignment = booking.assignments[0];
    if (!activeAssignment) {
      return {
        bookingId: booking.id.toString(),
        bookingStatus: booking.bookingStatus,
        assignedPartner: null,
        assignedWorker: null,
        liveLocation: null,
        breadcrumbs: [],
      };
    }

    if (activeAssignment.partner && activeAssignment.partnerId) {
      const breadcrumbs = await prisma.partnerLocationHistory.findMany({
        where: { bookingId, partnerId: activeAssignment.partnerId },
        orderBy: { recordedAt: 'desc' },
        take: 50,
      });

      const live = activeAssignment.partner.liveLocation;

      return {
        bookingId: booking.id.toString(),
        bookingStatus: booking.bookingStatus,
        assignedPartner: {
          partnerId: activeAssignment.partner.id.toString(),
          businessName: activeAssignment.partner.businessName || activeAssignment.partner.legalName,
        },
        assignedWorker: null,
        liveLocation: live
          ? {
              latitude: Number(live.latitude),
              longitude: Number(live.longitude),
              heading: live.heading ? Number(live.heading) : null,
              speedKph: live.speedKph ? Number(live.speedKph) : null,
              recordedAt: live.recordedAt.toISOString(),
            }
          : null,
        breadcrumbs: breadcrumbs.map((b) => ({
          latitude: Number(b.latitude),
          longitude: Number(b.longitude),
          heading: b.heading ? Number(b.heading) : null,
          speedKph: b.speedKph ? Number(b.speedKph) : null,
          recordedAt: b.recordedAt.toISOString(),
        })),
      };
    }

    const worker = activeAssignment.worker;
    const avail = worker?.availability;
    return {
      bookingId: booking.id.toString(),
      bookingStatus: booking.bookingStatus,
      assignedPartner: null,
      assignedWorker: worker
        ? {
            workerId: worker.id.toString(),
            firstName: worker.firstName,
          }
        : null,
      liveLocation:
        avail && avail.currentLatitude && avail.currentLongitude
          ? {
              latitude: Number(avail.currentLatitude),
              longitude: Number(avail.currentLongitude),
              heading: null,
              speedKph: null,
              recordedAt: avail.lastHeartbeatAt.toISOString(),
            }
          : null,
      breadcrumbs: [],
    };
  }

  public async findNearbyPartners(
    latitude: number,
    longitude: number,
    radiusKm = 10,
    limit = 20
  ) {
    if (isNaN(latitude) || isNaN(longitude)) {
      throw new BadRequestError('Valid latitude and longitude are required.');
    }

    const candidates = await prisma.partnerProfile.findMany({
      where: {
        approvalStatus: 'APPROVED',
        availability: { isOnline: true, isBusy: false },
        liveLocation: { isNot: null },
      },
      include: {
        liveLocation: true,
        availability: true,
      },
    });

    const ranked = candidates
      .map((p) => {
        const dist = haversineKm(
          latitude,
          longitude,
          Number(p.liveLocation!.latitude),
          Number(p.liveLocation!.longitude)
        );
        return {
          partnerId: p.id.toString(),
          businessName: p.businessName || p.legalName,
          distanceKm: Math.round(dist * 100) / 100,
          latitude: Number(p.liveLocation!.latitude),
          longitude: Number(p.liveLocation!.longitude),
          lastHeartbeatAt: p.availability!.lastHeartbeatAt.toISOString(),
        };
      })
      .filter((p) => p.distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, limit);

    return ranked;
  }
}

export const trackingService = new TrackingService();
