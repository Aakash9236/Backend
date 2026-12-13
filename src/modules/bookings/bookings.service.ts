import crypto from 'crypto';
import { prisma } from '../../config/db.config';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors';
import { UserRole } from '../../common/constants';
import { catalogPricingService } from '../services/services.service';
import { notificationService } from '../notifications/notifications.service';
import { paymentsService } from '../payments/payments.service';
import { emitBookingEvent } from '../tracking/socket.gateway';

const CANCELLABLE_STATUSES = [
  'REQUESTED',
  'SEARCHING_PARTNER',
  'ASSIGNED',
  'ACCEPTED',
  'PARTNER_ON_THE_WAY',
];

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  REQUESTED: ['SEARCHING_PARTNER', 'ASSIGNED'],
  SEARCHING_PARTNER: ['ASSIGNED', 'ACCEPTED'],
  ASSIGNED: ['ACCEPTED', 'PARTNER_ON_THE_WAY'],
  ACCEPTED: ['PARTNER_ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'],
  PARTNER_ON_THE_WAY: ['ARRIVED'],
  ARRIVED: ['IN_PROGRESS'],
  IN_PROGRESS: ['COMPLETED'],
};

function generateBookingNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BK-${datePart}-${randPart}`;
}

export class BookingService {
  private async getOrCreateCustomerProfile(userId: bigint) {
    let profile = await prisma.customerProfile.findUnique({ where: { userId } });
    if (!profile) {
      profile = await prisma.customerProfile.create({
        data: { userId, firstName: 'Customer' },
      });
    }
    return profile;
  }

  private async verifyAddressOwnership(addressId: bigint, userId: bigint, label: string) {
    const addr = await prisma.userAddress.findUnique({ where: { id: addressId } });
    if (!addr) throw new NotFoundError(`${label} address not found.`);
    if (addr.userId !== userId) {
      throw new ForbiddenError(`You do not have permission to use this ${label} address.`);
    }
    return addr;
  }

  private serializeBooking(b: any) {
    return {
      id: b.id.toString(),
      bookingNumber: b.bookingNumber,
      customerId: b.customerId.toString(),
      serviceCategoryId: b.serviceCategoryId.toString(),
      cityId: b.cityId.toString(),
      bookingType: b.bookingType,
      bookingStatus: b.bookingStatus,
      scheduledAt: b.scheduledAt.toISOString(),
      pickupAddressId: b.pickupAddressId.toString(),
      dropAddressId: b.dropAddressId ? b.dropAddressId.toString() : null,
      vehicleTypeId: b.vehicleTypeId ? b.vehicleTypeId.toString() : null,
      couponId: b.couponId ? b.couponId.toString() : null,
      specialInstructions: b.specialInstructions,
      estimatedDurationMinutes: b.estimatedDurationMinutes,
      cancellationReason: b.cancellationReason,
      cancelledAt: b.cancelledAt ? b.cancelledAt.toISOString() : null,
      completedAt: b.completedAt ? b.completedAt.toISOString() : null,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
      ...(b.fareBreakdown
        ? {
            fareBreakdown: {
              id: b.fareBreakdown.id.toString(),
              baseFare: Number(b.fareBreakdown.baseFare),
              distanceFare: Number(b.fareBreakdown.distanceFare),
              itemsFare: Number(b.fareBreakdown.itemsFare),
              inventoryVolumeFare: Number(b.fareBreakdown.inventoryVolumeFare),
              laborCharge: Number(b.fareBreakdown.laborCharge),
              floorCharge: Number(b.fareBreakdown.floorCharge),
              packingCharge: Number(b.fareBreakdown.packingCharge),
              waitingCharge: Number(b.fareBreakdown.waitingCharge),
              surgeCharge: Number(b.fareBreakdown.surgeCharge),
              discountAmount: Number(b.fareBreakdown.discountAmount),
              taxesAndFees: Number(b.fareBreakdown.taxesAndFees),
              totalFare: Number(b.fareBreakdown.totalFare),
            },
          }
        : {}),
      ...(b.bookingItems
        ? {
            bookingItems: b.bookingItems.map((i: any) => ({
              id: i.id.toString(),
              serviceId: i.serviceId.toString(),
              quantity: i.quantity,
              unitPrice: Number(i.unitPrice),
              totalPrice: Number(i.totalPrice),
            })),
          }
        : {}),
      ...(b.inventoryItems
        ? {
            inventoryItems: b.inventoryItems.map((i: any) => ({
              id: i.id.toString(),
              inventoryItemId: i.inventoryItemId.toString(),
              quantity: i.quantity,
              needsPacking: i.needsPacking,
              needsDismantling: i.needsDismantling,
              itemVolumeCuft: Number(i.itemVolumeCuft),
              packingCharge: Number(i.packingCharge),
            })),
          }
        : {}),
      ...(b.laborDetails
        ? {
            laborDetails: {
              pickupFloor: b.laborDetails.pickupFloor,
              pickupHasElevator: b.laborDetails.pickupHasElevator,
              dropFloor: b.laborDetails.dropFloor,
              dropHasElevator: b.laborDetails.dropHasElevator,
              helpersCountRequested: b.laborDetails.helpersCountRequested,
              laborCharge: Number(b.laborDetails.laborCharge),
              floorCharge: Number(b.laborDetails.floorCharge),
              packingCharge: Number(b.laborDetails.packingCharge),
            },
          }
        : {}),
      ...(b.assignments
        ? {
            assignments: b.assignments.map((a: any) => ({
              id: a.id.toString(),
              partnerId: a.partnerId ? a.partnerId.toString() : null,
              workerId: a.workerId ? a.workerId.toString() : null,
              roleAssigned: a.roleAssigned,
              assignmentStatus: a.assignmentStatus,
              assignedAt: a.assignedAt.toISOString(),
              respondedAt: a.respondedAt ? a.respondedAt.toISOString() : null,
            })),
          }
        : {}),
      ...(b.statusHistory
        ? {
            statusHistory: b.statusHistory.map((h: any) => ({
              id: h.id.toString(),
              fromStatus: h.fromStatus,
              toStatus: h.toStatus,
              changedBy: h.changedBy ? h.changedBy.toString() : null,
              comment: h.comment,
              changedAt: h.changedAt.toISOString(),
            })),
          }
        : {}),
    };
  }

  public async createHomeServiceBooking(
    customerUserIdStr: string,
    input: {
      serviceCategoryId: string | number;
      cityId: string | number;
      scheduledAt: string;
      pickupAddressId: string | number;
      specialInstructions?: string | null;
      couponCode?: string | null;
      items: Array<{ serviceId: string | number; quantity: number }>;
    }
  ) {
    const userId = BigInt(customerUserIdStr);
    const customer = await this.getOrCreateCustomerProfile(userId);
    const categoryId = BigInt(input.serviceCategoryId);
    const cityId = BigInt(input.cityId);
    const pickupAddressId = BigInt(input.pickupAddressId);

    await this.verifyAddressOwnership(pickupAddressId, userId, 'pickup');

    const estimate = await catalogPricingService.estimateFare({
      bookingType: 'HOME_SERVICE',
      cityId,
      serviceCategoryId: categoryId,
      items: input.items,
      couponCode: input.couponCode,
      customerId: customer.id,
    });

    const created = await prisma.$transaction(async (tx) => {
      const booking = await tx.booking.create({
        data: {
          bookingNumber: generateBookingNumber(),
          customerId: customer.id,
          serviceCategoryId: categoryId,
          cityId,
          bookingType: 'HOME_SERVICE',
          bookingStatus: 'REQUESTED',
          scheduledAt: new Date(input.scheduledAt),
          pickupAddressId,
          couponId: estimate.appliedCoupon ? BigInt(estimate.appliedCoupon.id) : null,
          specialInstructions: input.specialInstructions ?? null,
          bookingItems: {
            create: estimate.itemBreakdowns.map((item) => ({
              serviceId: BigInt(item.serviceId),
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              totalPrice: item.totalPrice,
            })),
          },
          fareBreakdown: {
            create: {
              baseFare: estimate.baseFare,
              itemsFare: estimate.itemsFare,
              discountAmount: estimate.discountAmount,
              taxesAndFees: estimate.taxesAndFees,
              totalFare: estimate.totalFare,
            },
          },
          statusHistory: {
            create: {
              fromStatus: null,
              toStatus: 'REQUESTED',
              changedBy: userId,
              comment: 'Home service booking created by customer',
            },
          },
        },
        include: {
          fareBreakdown: true,
          bookingItems: true,
          statusHistory: true,
        },
      });

      if (estimate.appliedCoupon) {
        await tx.coupon.update({
          where: { id: BigInt(estimate.appliedCoupon.id) },
          data: { currentUsageCount: { increment: 1 } },
        });
      }

      await notificationService.send(
        {
          userId,
          bookingId: booking.id,
          title: 'Booking Requested',
          message: `Your booking ${booking.bookingNumber} has been created.`,
          notificationType: 'BOOKING_CREATED',
        },
        tx
      );

      return booking;
    });

    return this.serializeBooking(created);
  }

  public async createShiftingBooking(
    customerUserIdStr: string,
    input: {
      bookingType: 'HOME_SHIFTING' | 'OFFICE_SHIFTING';
      serviceCategoryId: string | number;
      cityId: string | number;
      scheduledAt: string;
      pickupAddressId: string | number;
      dropAddressId: string | number;
      vehicleTypeId: string | number;
      distanceKm: number;
      specialInstructions?: string | null;
      couponCode?: string | null;
      inventoryItems?: Array<{
        inventoryItemId: string | number;
        quantity: number;
        needsPacking?: boolean;
        needsDismantling?: boolean;
      }>;
      laborDetails?: {
        pickupFloor: number;
        pickupHasElevator: boolean;
        dropFloor: number;
        dropHasElevator: boolean;
        helpersCountRequested: number;
      };
    }
  ) {
    const userId = BigInt(customerUserIdStr);
    const customer = await this.getOrCreateCustomerProfile(userId);
    const categoryId = BigInt(input.serviceCategoryId);
    const cityId = BigInt(input.cityId);
    const pickupAddressId = BigInt(input.pickupAddressId);
    const dropAddressId = BigInt(input.dropAddressId);
    const vehicleTypeId = BigInt(input.vehicleTypeId);

    await Promise.all([
      this.verifyAddressOwnership(pickupAddressId, userId, 'pickup'),
      this.verifyAddressOwnership(dropAddressId, userId, 'drop'),
    ]);

    const labor = input.laborDetails || {
      pickupFloor: 0,
      pickupHasElevator: false,
      dropFloor: 0,
      dropHasElevator: false,
      helpersCountRequested: 0,
    };

    const estimate = await catalogPricingService.estimateFare({
      bookingType: input.bookingType,
      cityId,
      serviceCategoryId: categoryId,
      vehicleTypeId,
      distanceKm: input.distanceKm,
      inventoryItems: input.inventoryItems,
      helpersCount: labor.helpersCountRequested,
      pickupFloor: labor.pickupFloor,
      pickupHasElevator: labor.pickupHasElevator,
      dropFloor: labor.dropFloor,
      dropHasElevator: labor.dropHasElevator,
      couponCode: input.couponCode,
      customerId: customer.id,
    });

    const created = await prisma.$transaction(async (tx) => {
      const booking = await tx.booking.create({
        data: {
          bookingNumber: generateBookingNumber(),
          customerId: customer.id,
          serviceCategoryId: categoryId,
          cityId,
          bookingType: input.bookingType,
          bookingStatus: 'REQUESTED',
          scheduledAt: new Date(input.scheduledAt),
          pickupAddressId,
          dropAddressId,
          vehicleTypeId,
          couponId: estimate.appliedCoupon ? BigInt(estimate.appliedCoupon.id) : null,
          specialInstructions: input.specialInstructions ?? null,
          inventoryItems: {
            create: (input.inventoryItems || []).map((reqItem, idx) => {
              const bd = estimate.inventoryBreakdowns[idx];
              return {
                inventoryItemId: BigInt(reqItem.inventoryItemId),
                quantity: reqItem.quantity,
                needsPacking: reqItem.needsPacking !== false,
                needsDismantling: !!reqItem.needsDismantling,
                itemVolumeCuft: bd ? bd.itemVolumeCuft : 0,
                packingCharge: bd ? bd.packingCharge : 0,
              };
            }),
          },
          laborDetails: {
            create: {
              pickupFloor: labor.pickupFloor,
              pickupHasElevator: labor.pickupHasElevator,
              dropFloor: labor.dropFloor,
              dropHasElevator: labor.dropHasElevator,
              helpersCountRequested: labor.helpersCountRequested,
              laborCharge: estimate.laborCharge,
              floorCharge: estimate.floorCharge,
              packingCharge: estimate.packingCharge,
            },
          },
          fareBreakdown: {
            create: {
              baseFare: estimate.baseFare,
              distanceFare: estimate.distanceFare,
              inventoryVolumeFare: estimate.inventoryVolumeFare,
              laborCharge: estimate.laborCharge,
              floorCharge: estimate.floorCharge,
              packingCharge: estimate.packingCharge,
              surgeCharge: estimate.surgeCharge,
              discountAmount: estimate.discountAmount,
              taxesAndFees: estimate.taxesAndFees,
              totalFare: estimate.totalFare,
            },
          },
          statusHistory: {
            create: {
              fromStatus: null,
              toStatus: 'REQUESTED',
              changedBy: userId,
              comment: `${input.bookingType} booking created by customer`,
            },
          },
        },
        include: {
          fareBreakdown: true,
          inventoryItems: true,
          laborDetails: true,
          statusHistory: true,
        },
      });

      if (estimate.appliedCoupon) {
        await tx.coupon.update({
          where: { id: BigInt(estimate.appliedCoupon.id) },
          data: { currentUsageCount: { increment: 1 } },
        });
      }

      return booking;
    });

    return this.serializeBooking(created);
  }

  public async createVehicleRentalBooking(
    customerUserIdStr: string,
    input: {
      serviceCategoryId: string | number;
      cityId: string | number;
      scheduledAt: string;
      pickupAddressId: string | number;
      dropAddressId?: string | number | null;
      vehicleTypeId: string | number;
      distanceKm: number;
      estimatedDurationMinutes?: number;
      specialInstructions?: string | null;
      couponCode?: string | null;
    }
  ) {
    const userId = BigInt(customerUserIdStr);
    const customer = await this.getOrCreateCustomerProfile(userId);
    const categoryId = BigInt(input.serviceCategoryId);
    const cityId = BigInt(input.cityId);
    const pickupAddressId = BigInt(input.pickupAddressId);
    const dropAddressId = input.dropAddressId ? BigInt(input.dropAddressId) : null;
    const vehicleTypeId = BigInt(input.vehicleTypeId);

    await this.verifyAddressOwnership(pickupAddressId, userId, 'pickup');
    if (dropAddressId) await this.verifyAddressOwnership(dropAddressId, userId, 'drop');

    const estimate = await catalogPricingService.estimateFare({
      bookingType: 'VEHICLE_RENTAL',
      cityId,
      serviceCategoryId: categoryId,
      vehicleTypeId,
      distanceKm: input.distanceKm,
      couponCode: input.couponCode,
      customerId: customer.id,
    });

    const created = await prisma.$transaction(async (tx) => {
      const booking = await tx.booking.create({
        data: {
          bookingNumber: generateBookingNumber(),
          customerId: customer.id,
          serviceCategoryId: categoryId,
          cityId,
          bookingType: 'VEHICLE_RENTAL',
          bookingStatus: 'REQUESTED',
          scheduledAt: new Date(input.scheduledAt),
          pickupAddressId,
          dropAddressId,
          vehicleTypeId,
          couponId: estimate.appliedCoupon ? BigInt(estimate.appliedCoupon.id) : null,
          specialInstructions: input.specialInstructions ?? null,
          estimatedDurationMinutes: input.estimatedDurationMinutes ?? 120,
          fareBreakdown: {
            create: {
              baseFare: estimate.baseFare,
              distanceFare: estimate.distanceFare,
              surgeCharge: estimate.surgeCharge,
              discountAmount: estimate.discountAmount,
              taxesAndFees: estimate.taxesAndFees,
              totalFare: estimate.totalFare,
            },
          },
          statusHistory: {
            create: {
              fromStatus: null,
              toStatus: 'REQUESTED',
              changedBy: userId,
              comment: 'Vehicle rental booking created by customer',
            },
          },
        },
        include: {
          fareBreakdown: true,
          statusHistory: true,
        },
      });

      if (estimate.appliedCoupon) {
        await tx.coupon.update({
          where: { id: BigInt(estimate.appliedCoupon.id) },
          data: { currentUsageCount: { increment: 1 } },
        });
      }

      return booking;
    });

    return this.serializeBooking(created);
  }

  public async listBookings(
    userIdStr: string,
    activeRole: string | undefined,
    page = 1,
    limit = 20,
    status?: string,
    bookingType?: string
  ) {
    const userId = BigInt(userIdStr);
    const skip = (page - 1) * limit;
    const baseFilters = {
      ...(status ? { bookingStatus: status } : {}),
      ...(bookingType ? { bookingType } : {}),
    };

    let where: any = {};
    if (activeRole === UserRole.PARTNER) {
      const partner = await prisma.partnerProfile.findUnique({ where: { userId } });
      if (!partner) throw new ForbiddenError('Partner profile not found.');
      where = {
        assignments: { some: { partnerId: partner.id, assignmentStatus: 'ACCEPTED' } },
        ...baseFilters,
      };
    } else if (activeRole === UserRole.WORKER) {
      const worker = await prisma.workerProfile.findUnique({ where: { userId } });
      if (!worker) throw new ForbiddenError('Worker profile not found.');
      where = {
        assignments: { some: { workerId: worker.id, assignmentStatus: 'ACCEPTED' } },
        ...baseFilters,
      };
    } else if (activeRole === UserRole.ADMIN || activeRole === UserRole.SUPER_ADMIN) {
      where = { ...baseFilters };
    } else {
      const customer = await prisma.customerProfile.findUnique({ where: { userId } });
      if (!customer) return { items: [], total: 0, page, limit, totalPages: 0 };
      where = {
        customerId: customer.id,
        ...baseFilters,
      };
    }

    const [items, total] = await Promise.all([
      prisma.booking.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { fareBreakdown: true },
      }),
      prisma.booking.count({ where }),
    ]);

    return {
      items: items.map((b) => this.serializeBooking(b)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  public async getBookingById(userIdStr: string, roles: string[], bookingIdStr: string) {
    const userId = BigInt(userIdStr);
    const bookingId = BigInt(bookingIdStr);

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: { select: { userId: true } },
        fareBreakdown: true,
        bookingItems: true,
        inventoryItems: true,
        laborDetails: true,
        assignments: {
          include: {
            partner: { select: { userId: true } },
            worker: { select: { userId: true } },
          },
        },
        statusHistory: { orderBy: { changedAt: 'asc' } },
      },
    });

    if (!booking) throw new NotFoundError('Booking not found.');

    const isAdmin = roles.includes(UserRole.ADMIN) || roles.includes(UserRole.SUPER_ADMIN);
    const isCustomer = booking.customer.userId === userId;
    const isProvider = booking.assignments.some(
      (a) => a.partner?.userId === userId || a.worker?.userId === userId
    );
    if (!isAdmin && !isCustomer && !isProvider) {
      throw new ForbiddenError('You do not have permission to view this booking.');
    }

    return this.serializeBooking(booking);
  }

  public async cancelBooking(
    userIdStr: string,
    roles: string[],
    bookingIdStr: string,
    reason: string
  ) {
    const userId = BigInt(userIdStr);
    const bookingId = BigInt(bookingIdStr);

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: { select: { userId: true } },
        assignments: true,
      },
    });
    if (!booking) throw new NotFoundError('Booking not found.');

    const isAdmin = roles.includes(UserRole.ADMIN) || roles.includes(UserRole.SUPER_ADMIN);
    const isCustomer = booking.customer.userId === userId;
    if (!isAdmin && !isCustomer) {
      throw new ForbiddenError('Only the booking customer or an admin can cancel this booking.');
    }

    if (!CANCELLABLE_STATUSES.includes(booking.bookingStatus)) {
      throw new ConflictError(
        `Booking in status '${booking.bookingStatus}' cannot be cancelled.`
      );
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const bk = await tx.booking.update({
        where: { id: bookingId },
        data: {
          bookingStatus: 'CANCELLED',
          cancellationReason: reason.trim(),
          cancelledBy: userId,
          cancelledAt: now,
        },
        include: { fareBreakdown: true, statusHistory: true },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId,
          fromStatus: booking.bookingStatus,
          toStatus: 'CANCELLED',
          changedBy: userId,
          comment: reason.trim(),
        },
      });

      const acceptedPartners = booking.assignments
        .filter((a) => a.assignmentStatus === 'ACCEPTED' && a.partnerId !== null)
        .map((a) => a.partnerId!);
      const acceptedWorkers = booking.assignments
        .filter((a) => a.assignmentStatus === 'ACCEPTED' && a.workerId !== null)
        .map((a) => a.workerId!);

      await tx.bookingAssignment.updateMany({
        where: { bookingId, assignmentStatus: { in: ['OFFERED', 'ACCEPTED'] } },
        data: { assignmentStatus: 'UNASSIGNED' },
      });

      if (acceptedPartners.length > 0) {
        await tx.partnerAvailability.updateMany({
          where: { partnerId: { in: acceptedPartners }, currentBookingId: bookingId },
          data: { isBusy: false, currentBookingId: null },
        });
      }
      if (acceptedWorkers.length > 0) {
        await tx.workerAvailability.updateMany({
          where: { workerId: { in: acceptedWorkers } },
          data: { isBusy: false },
        });
      }

      if (booking.couponId) {
        await tx.coupon.updateMany({
          where: { id: booking.couponId, currentUsageCount: { gt: 0 } },
          data: { currentUsageCount: { decrement: 1 } },
        });
      }

      return bk;
    });

    return this.serializeBooking(updated);
  }

  public async transitionBookingStatus(
    userIdStr: string,
    roles: string[],
    bookingIdStr: string,
    toStatus: string,
    comment?: string
  ) {
    const userId = BigInt(userIdStr);
    const bookingId = BigInt(bookingIdStr);

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: { select: { userId: true } },
        fareBreakdown: true,
        assignments: {
          where: { assignmentStatus: 'ACCEPTED' },
          include: {
            partner: { select: { id: true, userId: true } },
            worker: { select: { id: true, userId: true } },
          },
        },
      },
    });
    if (!booking) throw new NotFoundError('Booking not found.');

    const isAdmin = roles.includes(UserRole.ADMIN) || roles.includes(UserRole.SUPER_ADMIN);
    const assignedProvider = booking.assignments.find(
      (a) => a.partner?.userId === userId || a.worker?.userId === userId
    );
    if (!isAdmin && !assignedProvider) {
      throw new ForbiddenError('Only the assigned partner/worker or an admin can update booking status.');
    }

    const allowedNext = ALLOWED_TRANSITIONS[booking.bookingStatus] || [];
    if (!allowedNext.includes(toStatus)) {
      throw new BadRequestError(
        `Invalid booking transition from '${booking.bookingStatus}' to '${toStatus}'.`
      );
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const bk = await tx.booking.update({
        where: { id: bookingId },
        data: {
          bookingStatus: toStatus,
          ...(toStatus === 'COMPLETED' ? { completedAt: now } : {}),
        },
        include: { fareBreakdown: true, statusHistory: { orderBy: { changedAt: 'asc' } } },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId,
          fromStatus: booking.bookingStatus,
          toStatus,
          changedBy: userId,
          comment: comment || `Transitioned to ${toStatus}`,
        },
      });

      if (toStatus === 'COMPLETED') {
        const partnerIds = booking.assignments
          .filter((a) => a.partnerId !== null)
          .map((a) => a.partnerId!);
        const workerIds = booking.assignments
          .filter((a) => a.workerId !== null)
          .map((a) => a.workerId!);

        if (partnerIds.length > 0) {
          await tx.partnerAvailability.updateMany({
            where: { partnerId: { in: partnerIds }, currentBookingId: bookingId },
            data: { isBusy: false, currentBookingId: null },
          });

          const totalFare = booking.fareBreakdown ? Number(booking.fareBreakdown.totalFare) : 0;
          await paymentsService.creditPartnerEarningForBooking(
            partnerIds[0],
            bookingId,
            totalFare,
            tx
          );
        }

        if (workerIds.length > 0) {
          await tx.workerAvailability.updateMany({
            where: { workerId: { in: workerIds } },
            data: { isBusy: false },
          });
        }

        await notificationService.send(
          {
            userId: booking.customer.userId,
            bookingId,
            title: 'Booking Completed',
            message: `Your booking ${booking.bookingNumber} is completed. Please leave a rating!`,
            notificationType: 'BOOKING_COMPLETED',
          },
          tx
        );
      }

      return bk;
    });

    emitBookingEvent(bookingId, 'booking:status', {
      bookingId: bookingId.toString(),
      bookingStatus: updated.bookingStatus,
    });

    return this.serializeBooking(updated);
  }
}

export const bookingService = new BookingService();
