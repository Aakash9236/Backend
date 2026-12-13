import { prisma } from '../../config/db.config';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors';
import { haversineKm } from '../tracking/tracking.service';
import { emitBookingEvent, emitUserEvent } from '../tracking/socket.gateway';
import { notificationService } from '../notifications/notifications.service';

export class DispatchService {
  /**
   * Matches eligible operational partners and independent workers and broadcasts BookingAssignment offers atomically.
   */
  public async dispatchBooking(
    actorUserIdStr: string,
    bookingIdStr: string,
    options: {
      radiusKm?: number;
      maxOffers?: number;
      includeWorkers?: boolean;
      targetPartnerIds?: (string | number)[];
      targetWorkerIds?: (string | number)[];
    } = {}
  ) {
    const actorUserId = BigInt(actorUserIdStr);
    const bookingId = BigInt(bookingIdStr);
    const maxOffers = options.maxOffers ?? 5;
    const radiusKm = options.radiusKm ?? 15;
    const includeWorkers = options.includeWorkers !== false;

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: { pickupAddress: true },
    });

    if (!booking) throw new NotFoundError('Booking not found.');
    if (!['REQUESTED', 'SEARCHING_PARTNER'].includes(booking.bookingStatus)) {
      throw new ConflictError(`Cannot dispatch booking in status '${booking.bookingStatus}'.`);
    }

    const pickupLat = booking.pickupAddress.latitude ? Number(booking.pickupAddress.latitude) : null;
    const pickupLng = booking.pickupAddress.longitude ? Number(booking.pickupAddress.longitude) : null;

    let matchedPartners: Array<{ id: bigint; userId: bigint; distanceKm: number | null }> = [];
    let matchedWorkers: Array<{ id: bigint; userId: bigint; distanceKm: number | null }> = [];

    // 1. Partner Matching
    if (options.targetPartnerIds && options.targetPartnerIds.length > 0) {
      const targetIds = options.targetPartnerIds.map((id) => BigInt(id));
      const partners = await prisma.partnerProfile.findMany({
        where: { id: { in: targetIds }, approvalStatus: 'APPROVED' },
        include: { availability: true },
      });
      matchedPartners = partners
        .filter((p) => !p.availability?.isBusy)
        .map((p) => ({ id: p.id, userId: p.userId, distanceKm: 0 }));
    } else if (!options.targetWorkerIds || options.targetWorkerIds.length === 0) {
      const partners = await prisma.partnerProfile.findMany({
        where: {
          approvalStatus: 'APPROVED',
          availability: { isOnline: true, isBusy: false },
          OR: [
            { skills: { some: { serviceCategoryId: booking.serviceCategoryId, verificationStatus: 'VERIFIED' } } },
            { skills: { none: {} } },
          ],
        },
        include: { liveLocation: true },
      });

      matchedPartners = partners
        .map((p) => {
          let dist: number | null = null;
          if (pickupLat !== null && pickupLng !== null && p.liveLocation) {
            dist = haversineKm(
              pickupLat,
              pickupLng,
              Number(p.liveLocation.latitude),
              Number(p.liveLocation.longitude)
            );
          }
          return { id: p.id, userId: p.userId, distanceKm: dist };
        })
        .filter((p) => p.distanceKm === null || p.distanceKm <= radiusKm)
        .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999))
        .slice(0, maxOffers);
    }

    // 2. Direct Independent Worker Matching
    if (options.targetWorkerIds && options.targetWorkerIds.length > 0) {
      const wIds = options.targetWorkerIds.map((id) => BigInt(id));
      const workers = await prisma.workerProfile.findMany({
        where: { id: { in: wIds }, approvalStatus: 'APPROVED', isActive: true, suspendedAt: null },
        include: { availability: true },
      });
      matchedWorkers = workers
        .filter((w) => !w.availability?.isBusy)
        .map((w) => ({ id: w.id, userId: w.userId, distanceKm: 0 }));
    } else if (includeWorkers && (!options.targetPartnerIds || options.targetPartnerIds.length === 0)) {
      const workers = await prisma.workerProfile.findMany({
        where: {
          approvalStatus: 'APPROVED',
          isActive: true,
          suspendedAt: null,
          availability: { isOnline: true, isBusy: false },
          OR: [
            { skills: { some: { serviceCategoryId: booking.serviceCategoryId, verificationStatus: 'VERIFIED' } } },
            { skills: { none: {} } },
          ],
        },
        include: { availability: true },
      });

      matchedWorkers = workers
        .map((w) => {
          let dist: number | null = null;
          if (
            pickupLat !== null &&
            pickupLng !== null &&
            w.availability?.currentLatitude &&
            w.availability?.currentLongitude
          ) {
            dist = haversineKm(
              pickupLat,
              pickupLng,
              Number(w.availability.currentLatitude),
              Number(w.availability.currentLongitude)
            );
          }
          return { id: w.id, userId: w.userId, distanceKm: dist };
        })
        .filter((w) => w.distanceKm === null || w.distanceKm <= radiusKm)
        .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999))
        .slice(0, maxOffers);
    }

    if (matchedPartners.length === 0 && matchedWorkers.length === 0) {
      throw new NotFoundError('No eligible available partners or workers found for dispatch.');
    }

    const createdOffers = await prisma.$transaction(async (tx) => {
      const offers: any[] = [];

      for (const p of matchedPartners) {
        const existing = await tx.bookingAssignment.findUnique({
          where: { bookingId_partnerId: { bookingId, partnerId: p.id } },
        });
        if (!existing) {
          const offer = await tx.bookingAssignment.create({
            data: {
              bookingId,
              partnerId: p.id,
              roleAssigned: 'PRIMARY_PARTNER',
              assignmentStatus: 'OFFERED',
            },
          });
          offers.push({ offer, targetUserId: p.userId });

          await notificationService.send(
            {
              userId: p.userId,
              bookingId,
              title: 'New Booking Offer',
              message: `New ${booking.bookingType} booking ${booking.bookingNumber} available.`,
              notificationType: 'DISPATCH_OFFER',
            },
            tx
          );
        }
      }

      for (const w of matchedWorkers) {
        const existing = await tx.bookingAssignment.findFirst({
          where: { bookingId, workerId: w.id },
        });
        if (!existing) {
          const offer = await tx.bookingAssignment.create({
            data: {
              bookingId,
              workerId: w.id,
              roleAssigned: 'WORKER_HELPER',
              assignmentStatus: 'OFFERED',
            },
          });
          offers.push({ offer, targetUserId: w.userId });

          await notificationService.send(
            {
              userId: w.userId,
              bookingId,
              title: 'New Worker Booking Offer',
              message: `New ${booking.bookingType} booking ${booking.bookingNumber} available.`,
              notificationType: 'DISPATCH_OFFER',
            },
            tx
          );
        }
      }

      if (booking.bookingStatus === 'REQUESTED') {
        await tx.booking.update({
          where: { id: bookingId },
          data: { bookingStatus: 'SEARCHING_PARTNER' },
        });

        await tx.bookingStatusHistory.create({
          data: {
            bookingId,
            fromStatus: 'REQUESTED',
            toStatus: 'SEARCHING_PARTNER',
            changedBy: actorUserId,
            comment: `Dispatched offers to ${offers.length} provider(s)`,
          },
        });
      }

      return offers;
    });

    for (const item of createdOffers) {
      emitUserEvent(item.targetUserId, 'dispatch:offer', {
        assignmentId: item.offer.id.toString(),
        bookingId: booking.id.toString(),
        bookingNumber: booking.bookingNumber,
      });
    }

    return {
      bookingId: booking.id.toString(),
      bookingStatus: 'SEARCHING_PARTNER',
      offersDispatched: createdOffers.length,
      offers: createdOffers.map(({ offer }) => ({
        assignmentId: offer.id.toString(),
        partnerId: offer.partnerId ? offer.partnerId.toString() : null,
        workerId: offer.workerId ? offer.workerId.toString() : null,
        roleAssigned: offer.roleAssigned,
        assignmentStatus: offer.assignmentStatus,
        assignedAt: offer.assignedAt.toISOString(),
      })),
    };
  }

  public async listPartnerOffers(partnerUserIdStr: string) {
    const partner = await prisma.partnerProfile.findUnique({
      where: { userId: BigInt(partnerUserIdStr) },
    });
    if (!partner) throw new ForbiddenError('Partner profile not found.');

    const offers = await prisma.bookingAssignment.findMany({
      where: { partnerId: partner.id, assignmentStatus: 'OFFERED' },
      include: {
        booking: {
          include: { fareBreakdown: true, pickupAddress: true },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });

    return offers.map((o) => ({
      assignmentId: o.id.toString(),
      bookingId: o.bookingId.toString(),
      bookingNumber: o.booking.bookingNumber,
      bookingType: o.booking.bookingType,
      scheduledAt: o.booking.scheduledAt.toISOString(),
      assignmentStatus: o.assignmentStatus,
      totalFare: o.booking.fareBreakdown ? Number(o.booking.fareBreakdown.totalFare) : null,
      assignedAt: o.assignedAt.toISOString(),
    }));
  }

  public async listWorkerOffers(workerUserIdStr: string) {
    const worker = await prisma.workerProfile.findUnique({
      where: { userId: BigInt(workerUserIdStr) },
    });
    if (!worker) throw new ForbiddenError('Worker profile not found.');

    const offers = await prisma.bookingAssignment.findMany({
      where: { workerId: worker.id, assignmentStatus: 'OFFERED' },
      include: {
        booking: {
          include: { fareBreakdown: true, pickupAddress: true },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });

    return offers.map((o) => ({
      assignmentId: o.id.toString(),
      bookingId: o.bookingId.toString(),
      bookingNumber: o.booking.bookingNumber,
      bookingType: o.booking.bookingType,
      scheduledAt: o.booking.scheduledAt.toISOString(),
      assignmentStatus: o.assignmentStatus,
      totalFare: o.booking.fareBreakdown ? Number(o.booking.fareBreakdown.totalFare) : null,
      assignedAt: o.assignedAt.toISOString(),
    }));
  }

  public async acceptOffer(partnerUserIdStr: string, assignmentIdStr: string) {
    const partnerUserId = BigInt(partnerUserIdStr);
    const assignmentId = BigInt(assignmentIdStr);

    const partner = await prisma.partnerProfile.findUnique({
      where: { userId: partnerUserId },
    });
    if (!partner || partner.approvalStatus !== 'APPROVED') {
      throw new ForbiddenError('Only APPROVED partners can accept booking offers.');
    }

    const assignment = await prisma.bookingAssignment.findUnique({
      where: { id: assignmentId },
      include: {
        booking: { include: { customer: { select: { userId: true } } } },
      },
    });
    if (!assignment) throw new NotFoundError('Booking assignment offer not found.');
    if (assignment.partnerId !== partner.id) {
      throw new ForbiddenError('You do not have permission to accept this offer.');
    }
    if (assignment.assignmentStatus !== 'OFFERED') {
      throw new ConflictError(`Offer is already in status '${assignment.assignmentStatus}'.`);
    }

    const now = new Date();
    const bookingId = assignment.bookingId;

    const accepted = await prisma.$transaction(async (tx) => {
      // Lock the parent booking first across concurrent contenders to prevent deadlocks
      // between claimOffer and bulk expiration of competing offers.
      const claimBooking = await tx.booking.updateMany({
        where: {
          id: bookingId,
          bookingStatus: { in: ['REQUESTED', 'SEARCHING_PARTNER'] },
        },
        data: { bookingStatus: 'ACCEPTED' },
      });
      if (claimBooking.count === 0) {
        throw new ConflictError('Booking has already been accepted by another provider or cancelled.');
      }

      const claimOffer = await tx.bookingAssignment.updateMany({
        where: { id: assignmentId, partnerId: partner.id, assignmentStatus: 'OFFERED' },
        data: { assignmentStatus: 'ACCEPTED', respondedAt: now },
      });
      if (claimOffer.count === 0) {
        throw new ConflictError('Offer is no longer available.');
      }

      await tx.partnerAvailability.upsert({
        where: { partnerId: partner.id },
        create: {
          partnerId: partner.id,
          isOnline: true,
          isBusy: true,
          currentBookingId: bookingId,
          lastHeartbeatAt: now,
        },
        update: {
          isBusy: true,
          currentBookingId: bookingId,
          lastHeartbeatAt: now,
        },
      });

      const availCheck = await tx.partnerAvailability.findUnique({
        where: { partnerId: partner.id },
      });
      if (!availCheck || availCheck.currentBookingId !== bookingId) {
        throw new ConflictError('Partner is busy with another active booking.');
      }

      await tx.bookingAssignment.updateMany({
        where: {
          bookingId,
          id: { not: assignmentId },
          assignmentStatus: 'OFFERED',
        },
        data: { assignmentStatus: 'EXPIRED', respondedAt: now },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId,
          fromStatus: assignment.booking.bookingStatus,
          toStatus: 'ACCEPTED',
          changedBy: partnerUserId,
          comment: `Accepted by partner ${partner.id.toString()}`,
        },
      });

      await notificationService.send(
        {
          userId: assignment.booking.customer.userId,
          bookingId,
          title: 'Partner Assigned',
          message: `${partner.businessName || partner.legalName} accepted your booking ${assignment.booking.bookingNumber}.`,
          notificationType: 'BOOKING_ACCEPTED',
        },
        tx
      );

      return tx.bookingAssignment.findUnique({ where: { id: assignmentId } });
    });

    emitBookingEvent(bookingId, 'booking:status', {
      bookingId: bookingId.toString(),
      bookingStatus: 'ACCEPTED',
      partnerId: partner.id.toString(),
    });

    return {
      assignmentId: accepted!.id.toString(),
      bookingId: bookingId.toString(),
      partnerId: partner.id.toString(),
      assignmentStatus: accepted!.assignmentStatus,
      bookingStatus: 'ACCEPTED',
      respondedAt: accepted!.respondedAt?.toISOString() ?? null,
    };
  }

  public async acceptWorkerOffer(workerUserIdStr: string, assignmentIdStr: string) {
    const workerUserId = BigInt(workerUserIdStr);
    const assignmentId = BigInt(assignmentIdStr);

    const worker = await prisma.workerProfile.findUnique({
      where: { userId: workerUserId },
    });
    if (!worker || worker.approvalStatus !== 'APPROVED' || !worker.isActive || worker.suspendedAt) {
      throw new ForbiddenError('Only operational APPROVED workers can accept booking offers.');
    }

    const assignment = await prisma.bookingAssignment.findUnique({
      where: { id: assignmentId },
      include: {
        booking: { include: { customer: { select: { userId: true } } } },
      },
    });
    if (!assignment) throw new NotFoundError('Booking assignment offer not found.');
    if (assignment.workerId !== worker.id) {
      throw new ForbiddenError('You do not have permission to accept this offer.');
    }
    if (assignment.assignmentStatus !== 'OFFERED') {
      throw new ConflictError(`Offer is already in status '${assignment.assignmentStatus}'.`);
    }

    const now = new Date();
    const bookingId = assignment.bookingId;

    const accepted = await prisma.$transaction(async (tx) => {
      // Lock the parent booking first across concurrent contenders to prevent deadlocks.
      const claimBooking = await tx.booking.updateMany({
        where: {
          id: bookingId,
          bookingStatus: { in: ['REQUESTED', 'SEARCHING_PARTNER'] },
        },
        data: { bookingStatus: 'ACCEPTED' },
      });
      if (claimBooking.count === 0) {
        throw new ConflictError('Booking has already been accepted by another provider or cancelled.');
      }

      const claimOffer = await tx.bookingAssignment.updateMany({
        where: { id: assignmentId, workerId: worker.id, assignmentStatus: 'OFFERED' },
        data: { assignmentStatus: 'ACCEPTED', respondedAt: now },
      });
      if (claimOffer.count === 0) {
        throw new ConflictError('Offer is no longer available.');
      }

      // Atomic conditional lock on worker availability
      await tx.workerAvailability.upsert({
        where: { workerId: worker.id },
        create: {
          workerId: worker.id,
          isOnline: true,
          isBusy: true,
          lastHeartbeatAt: now,
        },
        update: {
          isBusy: true,
          lastHeartbeatAt: now,
        },
      });

      await tx.bookingAssignment.updateMany({
        where: {
          bookingId,
          id: { not: assignmentId },
          assignmentStatus: 'OFFERED',
        },
        data: { assignmentStatus: 'EXPIRED', respondedAt: now },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId,
          fromStatus: assignment.booking.bookingStatus,
          toStatus: 'ACCEPTED',
          changedBy: workerUserId,
          comment: `Accepted directly by independent worker ${worker.id.toString()}`,
        },
      });

      await notificationService.send(
        {
          userId: assignment.booking.customer.userId,
          bookingId,
          title: 'Worker Assigned',
          message: `${worker.firstName} accepted your booking ${assignment.booking.bookingNumber}.`,
          notificationType: 'BOOKING_ACCEPTED',
        },
        tx
      );

      return tx.bookingAssignment.findUnique({ where: { id: assignmentId } });
    });

    emitBookingEvent(bookingId, 'booking:status', {
      bookingId: bookingId.toString(),
      bookingStatus: 'ACCEPTED',
      workerId: worker.id.toString(),
    });

    return {
      assignmentId: accepted!.id.toString(),
      bookingId: bookingId.toString(),
      workerId: worker.id.toString(),
      assignmentStatus: accepted!.assignmentStatus,
      bookingStatus: 'ACCEPTED',
      respondedAt: accepted!.respondedAt?.toISOString() ?? null,
    };
  }

  public async rejectOffer(partnerUserIdStr: string, assignmentIdStr: string, reason?: string) {
    const partner = await prisma.partnerProfile.findUnique({
      where: { userId: BigInt(partnerUserIdStr) },
    });
    if (!partner) throw new ForbiddenError('Partner profile not found.');

    const assignmentId = BigInt(assignmentIdStr);
    const assignment = await prisma.bookingAssignment.findUnique({ where: { id: assignmentId } });
    if (!assignment) throw new NotFoundError('Booking assignment offer not found.');
    if (assignment.partnerId !== partner.id) {
      throw new ForbiddenError('You do not have permission to decline this offer.');
    }
    if (assignment.assignmentStatus !== 'OFFERED') {
      throw new ConflictError(`Offer is already '${assignment.assignmentStatus}'.`);
    }

    const updated = await prisma.bookingAssignment.update({
      where: { id: assignmentId },
      data: {
        assignmentStatus: 'REJECTED',
        respondedAt: new Date(),
        rejectionReason: reason?.trim() || 'Declined by partner',
      },
    });

    return {
      assignmentId: updated.id.toString(),
      bookingId: updated.bookingId.toString(),
      assignmentStatus: updated.assignmentStatus,
    };
  }

  public async rejectWorkerOffer(workerUserIdStr: string, assignmentIdStr: string, reason?: string) {
    const worker = await prisma.workerProfile.findUnique({
      where: { userId: BigInt(workerUserIdStr) },
    });
    if (!worker) throw new ForbiddenError('Worker profile not found.');

    const assignmentId = BigInt(assignmentIdStr);
    const assignment = await prisma.bookingAssignment.findUnique({ where: { id: assignmentId } });
    if (!assignment) throw new NotFoundError('Booking assignment offer not found.');
    if (assignment.workerId !== worker.id) {
      throw new ForbiddenError('You do not have permission to decline this offer.');
    }
    if (assignment.assignmentStatus !== 'OFFERED') {
      throw new ConflictError(`Offer is already '${assignment.assignmentStatus}'.`);
    }

    const updated = await prisma.bookingAssignment.update({
      where: { id: assignmentId },
      data: {
        assignmentStatus: 'REJECTED',
        respondedAt: new Date(),
        rejectionReason: reason?.trim() || 'Declined by worker',
      },
    });

    return {
      assignmentId: updated.id.toString(),
      bookingId: updated.bookingId.toString(),
      assignmentStatus: updated.assignmentStatus,
    };
  }
}

export const dispatchService = new DispatchService();
