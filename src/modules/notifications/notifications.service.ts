import { Prisma } from '@prisma/client';
import { prisma } from '../../config/db.config';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors';
import { logger } from '../../config/logger.config';

export class NotificationService {
  public async send(
    input: {
      userId: bigint;
      bookingId?: bigint | null;
      title: string;
      message: string;
      notificationType: string;
      channel?: 'IN_APP' | 'PUSH' | 'SMS' | 'EMAIL';
      payload?: Prisma.InputJsonValue;
    },
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || prisma;
    try {
      const notif = await client.notification.create({
        data: {
          userId: input.userId,
          bookingId: input.bookingId ?? null,
          title: input.title.slice(0, 200),
          message: input.message,
          notificationType: input.notificationType.slice(0, 50),
          channel: input.channel || 'IN_APP',
          payload: input.payload ?? Prisma.DbNull,
        },
      });
      return notif;
    } catch (err: any) {
      logger.warn(`[NotificationService] Failed to persist notification: ${err.message}`);
      return null;
    }
  }

  public async listMyNotifications(userIdStr: string, page = 1, limit = 20) {
    const userId = BigInt(userIdStr);
    const skip = (page - 1) * limit;

    const [items, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.notification.count({ where: { userId } }),
      prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    return {
      items: items.map((n) => ({
        id: n.id.toString(),
        bookingId: n.bookingId ? n.bookingId.toString() : null,
        title: n.title,
        message: n.message,
        notificationType: n.notificationType,
        channel: n.channel,
        payload: n.payload,
        isRead: n.isRead,
        readAt: n.readAt ? n.readAt.toISOString() : null,
        createdAt: n.createdAt.toISOString(),
      })),
      unreadCount,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  public async markRead(userIdStr: string, notificationIdStr: string) {
    const userId = BigInt(userIdStr);
    const notificationId = BigInt(notificationIdStr);

    const existing = await prisma.notification.findUnique({ where: { id: notificationId } });
    if (!existing) throw new NotFoundError('Notification not found.');
    if (existing.userId !== userId) {
      throw new ForbiddenError('You do not have permission to update this notification.');
    }

    const updated = await prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: existing.readAt ?? new Date() },
    });

    return {
      id: updated.id.toString(),
      isRead: updated.isRead,
      readAt: updated.readAt ? updated.readAt.toISOString() : null,
    };
  }

  public async markAllRead(userIdStr: string) {
    const userId = BigInt(userIdStr);
    const result = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { markedCount: result.count };
  }
}

export class ReviewService {
  public async submitReview(
    reviewerUserIdStr: string,
    input: {
      bookingId: string | number;
      revieweeUserId?: string | number;
      rating: number;
      reviewTitle?: string | null;
      comment?: string | null;
      tags?: string[];
      isPublic?: boolean;
    }
  ) {
    const reviewerUserId = BigInt(reviewerUserIdStr);
    const bookingId = BigInt(input.bookingId);

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: { select: { userId: true } },
        assignments: {
          where: { assignmentStatus: 'ACCEPTED' },
          include: {
            partner: { select: { userId: true } },
            worker: { select: { userId: true } },
          },
        },
      },
    });

    if (!booking) throw new NotFoundError('Booking not found.');
    if (booking.bookingStatus !== 'COMPLETED') {
      throw new BadRequestError('Reviews can only be submitted after booking completion.');
    }

    const customerUserId = booking.customer.userId;
    const providerUserIds = booking.assignments
      .map((a) => a.partner?.userId ?? a.worker?.userId)
      .filter((id): id is bigint => id !== undefined && id !== null);

    const isCustomer = reviewerUserId === customerUserId;
    const isAssignedProvider = providerUserIds.includes(reviewerUserId);
    if (!isCustomer && !isAssignedProvider) {
      throw new ForbiddenError('Only booking participants can submit a review.');
    }

    let revieweeUserId: bigint;
    if (input.revieweeUserId) {
      revieweeUserId = BigInt(input.revieweeUserId);
      const validCounterparty = isCustomer
        ? providerUserIds.includes(revieweeUserId)
        : revieweeUserId === customerUserId;
      if (!validCounterparty) {
        throw new BadRequestError('Specified revieweeUserId is not a valid counterparty for this booking.');
      }
    } else {
      if (isCustomer) {
        if (providerUserIds.length === 0) {
          throw new BadRequestError('No assigned partner or worker found on this booking to review.');
        }
        revieweeUserId = providerUserIds[0];
      } else {
        revieweeUserId = customerUserId;
      }
    }

    const existing = await prisma.reviewRating.findUnique({
      where: { bookingId_reviewerUserId: { bookingId, reviewerUserId } },
    });
    if (existing) {
      throw new ConflictError('You have already submitted a review for this booking.');
    }

    const created = await prisma.reviewRating.create({
      data: {
        bookingId,
        reviewerUserId,
        revieweeUserId,
        rating: input.rating,
        reviewTitle: input.reviewTitle ?? null,
        comment: input.comment ?? null,
        tags: input.tags ?? [],
        isPublic: input.isPublic ?? true,
      },
    });

    return {
      id: created.id.toString(),
      bookingId: created.bookingId.toString(),
      reviewerUserId: created.reviewerUserId.toString(),
      revieweeUserId: created.revieweeUserId.toString(),
      rating: created.rating,
      reviewTitle: created.reviewTitle,
      comment: created.comment,
      tags: created.tags,
      isPublic: created.isPublic,
      createdAt: created.createdAt.toISOString(),
    };
  }

  public async getUserRatings(userIdStr: string) {
    const revieweeUserId = BigInt(userIdStr);
    const [agg, reviews] = await Promise.all([
      prisma.reviewRating.aggregate({
        where: { revieweeUserId, isPublic: true },
        _avg: { rating: true },
        _count: { rating: true },
      }),
      prisma.reviewRating.findMany({
        where: { revieweeUserId, isPublic: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    return {
      userId: userIdStr,
      averageRating: agg._avg.rating ? Math.round(agg._avg.rating * 100) / 100 : 0,
      totalReviews: agg._count.rating,
      reviews: reviews.map((r) => ({
        id: r.id.toString(),
        bookingId: r.bookingId.toString(),
        rating: r.rating,
        reviewTitle: r.reviewTitle,
        comment: r.comment,
        tags: r.tags,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  public async getBookingReviews(bookingIdStr: string) {
    const bookingId = BigInt(bookingIdStr);
    const reviews = await prisma.reviewRating.findMany({
      where: { bookingId },
      orderBy: { createdAt: 'desc' },
    });
    return reviews.map((r) => ({
      id: r.id.toString(),
      bookingId: r.bookingId.toString(),
      reviewerUserId: r.reviewerUserId.toString(),
      revieweeUserId: r.revieweeUserId.toString(),
      rating: r.rating,
      reviewTitle: r.reviewTitle,
      comment: r.comment,
      tags: r.tags,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}

export const notificationService = new NotificationService();
export const reviewService = new ReviewService();
