import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/db.config';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors';
import { UserRole } from '../../common/constants';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const PLATFORM_COMMISSION_RATE = 0.15; // 15% platform commission

export class PaymentsService {
  private serializePayment(p: any) {
    return {
      id: p.id.toString(),
      bookingId: p.bookingId.toString(),
      paymentMethod: p.paymentMethod,
      paymentStatus: p.paymentStatus,
      amount: Number(p.amount),
      currency: p.currency,
      gatewayName: p.gatewayName,
      gatewayOrderId: p.gatewayOrderId,
      gatewayPaymentId: p.gatewayPaymentId,
      idempotencyKey: p.idempotencyKey,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    };
  }

  public async initiatePayment(
    userIdStr: string,
    input: {
      bookingId: string | number;
      paymentMethod: 'ONLINE_RAZORPAY' | 'CASH_ON_DELIVERY' | 'WALLET' | 'UPI';
      amount?: number;
      idempotencyKey: string;
      gatewayName?: string;
    }
  ) {
    const userId = BigInt(userIdStr);
    const bookingId = BigInt(input.bookingId);

    // 1. Idempotency check
    const existingByKey = await prisma.payment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existingByKey) {
      if (existingByKey.bookingId !== bookingId) {
        throw new ConflictError('Idempotency key already used for a different booking.');
      }
      return this.serializePayment(existingByKey);
    }

    // 2. Verify booking ownership
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: { select: { userId: true } },
        fareBreakdown: true,
      },
    });
    if (!booking) throw new NotFoundError('Booking not found.');
    if (booking.customer.userId !== userId) {
      throw new ForbiddenError('Only the booking customer can initiate payment.');
    }
    if (booking.bookingStatus === 'CANCELLED') {
      throw new BadRequestError('Cannot initiate payment for a cancelled booking.');
    }

    const expectedTotal = booking.fareBreakdown ? Number(booking.fareBreakdown.totalFare) : 0;
    const amount = input.amount !== undefined ? round2(input.amount) : expectedTotal;
    if (amount < 0) {
      throw new BadRequestError('Payment amount cannot be negative.');
    }

    const gatewayOrderId =
      input.paymentMethod === 'CASH_ON_DELIVERY'
        ? null
        : `order_${crypto.randomBytes(8).toString('hex')}`;

    const payment = await prisma.payment.create({
      data: {
        bookingId,
        paymentMethod: input.paymentMethod,
        paymentStatus: 'PENDING',
        amount,
        currency: 'INR',
        gatewayName:
          input.gatewayName ||
          (input.paymentMethod === 'ONLINE_RAZORPAY' ? 'RAZORPAY' : input.paymentMethod),
        gatewayOrderId,
        idempotencyKey: input.idempotencyKey,
      },
    });

    return this.serializePayment(payment);
  }

  public async capturePayment(
    userIdStr: string,
    roles: string[],
    paymentIdStr: string,
    input: { gatewayPaymentId?: string; gatewaySignature?: string }
  ) {
    const userId = BigInt(userIdStr);
    const paymentId = BigInt(paymentIdStr);

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        booking: {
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
        },
      },
    });

    if (!payment) throw new NotFoundError('Payment record not found.');

    const isAdmin = roles.includes(UserRole.ADMIN) || roles.includes(UserRole.SUPER_ADMIN);
    const isCustomer = payment.booking.customer.userId === userId;
    const isProvider = payment.booking.assignments.some(
      (a) => a.partner?.userId === userId || a.worker?.userId === userId
    );
    if (!isAdmin && !isCustomer && !isProvider) {
      throw new ForbiddenError('You do not have permission to capture this payment.');
    }

    if (payment.paymentStatus === 'CAPTURED') {
      return this.serializePayment(payment);
    }
    if (!['PENDING', 'AUTHORIZED'].includes(payment.paymentStatus)) {
      throw new ConflictError(`Cannot capture payment in status '${payment.paymentStatus}'.`);
    }

    const updated = await prisma.payment.update({
      where: { id: paymentId },
      data: {
        paymentStatus: 'CAPTURED',
        gatewayPaymentId:
          input.gatewayPaymentId || `pay_${crypto.randomBytes(8).toString('hex')}`,
        gatewaySignature: input.gatewaySignature || null,
        paidAt: new Date(),
      },
    });

    return this.serializePayment(updated);
  }

  public async getBookingPayments(userIdStr: string, roles: string[], bookingIdStr: string) {
    const userId = BigInt(userIdStr);
    const bookingId = BigInt(bookingIdStr);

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

    const isAdmin = roles.includes(UserRole.ADMIN) || roles.includes(UserRole.SUPER_ADMIN);
    const isCustomer = booking.customer.userId === userId;
    const isProvider = booking.assignments.some(
      (a) => a.partner?.userId === userId || a.worker?.userId === userId
    );
    if (!isAdmin && !isCustomer && !isProvider) {
      throw new ForbiddenError('Access denied for booking payments.');
    }

    const payments = await prisma.payment.findMany({
      where: { bookingId },
      include: { refunds: true },
      orderBy: { createdAt: 'desc' },
    });

    return payments.map((p) => ({
      ...this.serializePayment(p),
      refunds: p.refunds.map((r) => ({
        id: r.id.toString(),
        refundAmount: Number(r.refundAmount),
        refundReason: r.refundReason,
        refundStatus: r.refundStatus,
        processedAt: r.processedAt ? r.processedAt.toISOString() : null,
      })),
    }));
  }

  public async processRefund(
    adminUserIdStr: string,
    paymentIdStr: string,
    input: { refundAmount: number; refundReason: string }
  ) {
    const adminUserId = BigInt(adminUserIdStr);
    const paymentId = BigInt(paymentIdStr);

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { refunds: true },
    });
    if (!payment) throw new NotFoundError('Payment not found.');

    if (!['CAPTURED', 'PARTIALLY_REFUNDED'].includes(payment.paymentStatus)) {
      throw new BadRequestError(`Payment in status '${payment.paymentStatus}' cannot be refunded.`);
    }

    const alreadyRefunded = payment.refunds
      .filter((r) => r.refundStatus === 'PROCESSED')
      .reduce((acc, r) => acc + Number(r.refundAmount), 0);

    if (alreadyRefunded + input.refundAmount > Number(payment.amount) + 0.001) {
      throw new BadRequestError('Refund amount exceeds remaining captured payment balance.');
    }

    const newTotalRefunded = round2(alreadyRefunded + input.refundAmount);
    const nextPaymentStatus =
      newTotalRefunded >= Number(payment.amount) - 0.001 ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

    const result = await prisma.$transaction(async (tx) => {
      const refund = await tx.refund.create({
        data: {
          paymentId,
          bookingId: payment.bookingId,
          refundAmount: round2(input.refundAmount),
          currency: payment.currency,
          gatewayRefundId: `rfnd_${crypto.randomBytes(8).toString('hex')}`,
          refundReason: input.refundReason.trim(),
          refundStatus: 'PROCESSED',
          processedBy: adminUserId,
          processedAt: new Date(),
        },
      });

      const updatedPayment = await tx.payment.update({
        where: { id: paymentId },
        data: { paymentStatus: nextPaymentStatus },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'PAYMENT_REFUNDED',
          entityName: 'payments',
          entityId: paymentId,
          oldValues: { paymentStatus: payment.paymentStatus },
          newValues: {
            paymentStatus: nextPaymentStatus,
            refundId: refund.id.toString(),
            refundAmount: Number(refund.refundAmount),
          },
        },
      });

      return { refund, updatedPayment };
    });

    return {
      refund: {
        id: result.refund.id.toString(),
        paymentId: result.refund.paymentId.toString(),
        bookingId: result.refund.bookingId.toString(),
        refundAmount: Number(result.refund.refundAmount),
        refundStatus: result.refund.refundStatus,
        refundReason: result.refund.refundReason,
        processedAt: result.refund.processedAt?.toISOString() ?? null,
      },
      paymentStatus: result.updatedPayment.paymentStatus,
    };
  }

  /**
   * Credits partner wallet inside transaction upon booking completion (idempotent per booking).
   */
  public async creditPartnerEarningForBooking(
    partnerId: bigint,
    bookingId: bigint,
    grossAmount: number,
    tx: Prisma.TransactionClient
  ) {
    if (grossAmount <= 0) return null;

    // Idempotency guard per booking
    const existingCredit = await tx.walletTransaction.findFirst({
      where: { bookingId, transactionType: 'CREDIT_BOOKING_EARNING' },
    });
    if (existingCredit) return null;

    const wallet = await tx.partnerWallet.upsert({
      where: { partnerId },
      create: { partnerId, availableBalance: 0, lockedBalance: 0, totalEarned: 0, totalWithdrawn: 0 },
      update: {},
    });

    const commission = round2(grossAmount * PLATFORM_COMMISSION_RATE);
    const netEarning = round2(grossAmount - commission);
    const openBal = Number(wallet.availableBalance);
    const afterCredit = round2(openBal + grossAmount);
    const afterCommission = round2(afterCredit - commission);

    await tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        bookingId,
        transactionType: 'CREDIT_BOOKING_EARNING',
        amount: round2(grossAmount),
        openingBalance: openBal,
        closingBalance: afterCredit,
        description: `Gross booking earning for booking #${bookingId.toString()}`,
      },
    });

    if (commission > 0) {
      await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          bookingId,
          transactionType: 'DEBIT_COMMISSION',
          amount: commission,
          openingBalance: afterCredit,
          closingBalance: afterCommission,
          description: `Platform commission (${PLATFORM_COMMISSION_RATE * 100}%) for booking #${bookingId.toString()}`,
        },
      });
    }

    await tx.partnerWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: afterCommission,
        totalEarned: round2(Number(wallet.totalEarned) + netEarning),
      },
    });

    return { grossAmount, commission, netEarning, closingBalance: afterCommission };
  }

  public async getMyWallet(partnerUserIdStr: string) {
    const partner = await prisma.partnerProfile.findUnique({
      where: { userId: BigInt(partnerUserIdStr) },
    });
    if (!partner) throw new ForbiddenError('Partner profile not found.');

    const wallet = await prisma.partnerWallet.upsert({
      where: { partnerId: partner.id },
      create: { partnerId: partner.id },
      update: {},
      include: {
        transactions: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    });

    return {
      id: wallet.id.toString(),
      partnerId: wallet.partnerId.toString(),
      availableBalance: Number(wallet.availableBalance),
      lockedBalance: Number(wallet.lockedBalance),
      totalEarned: Number(wallet.totalEarned),
      totalWithdrawn: Number(wallet.totalWithdrawn),
      currency: wallet.currency,
      transactions: wallet.transactions.map((t) => ({
        id: t.id.toString(),
        bookingId: t.bookingId ? t.bookingId.toString() : null,
        transactionType: t.transactionType,
        amount: Number(t.amount),
        openingBalance: Number(t.openingBalance),
        closingBalance: Number(t.closingBalance),
        referenceId: t.referenceId,
        description: t.description,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  }

  public async withdrawFromWallet(
    partnerUserIdStr: string,
    input: { amount: number; referenceId?: string; description?: string }
  ) {
    const partner = await prisma.partnerProfile.findUnique({
      where: { userId: BigInt(partnerUserIdStr) },
    });
    if (!partner || partner.approvalStatus !== 'APPROVED') {
      throw new ForbiddenError('Only approved partners can withdraw wallet funds.');
    }

    const withdrawAmount = round2(input.amount);

    return prisma.$transaction(async (tx) => {
      const wallet = await tx.partnerWallet.findUnique({ where: { partnerId: partner.id } });
      if (!wallet) throw new NotFoundError('Partner wallet not found.');

      const openingBalance = Number(wallet.availableBalance);
      if (openingBalance < withdrawAmount) {
        throw new BadRequestError('Insufficient available wallet balance for withdrawal.');
      }

      const closingBalance = round2(openingBalance - withdrawAmount);

      // Conditional atomic decrement to prevent race-condition overdrafts
      const updateRes = await tx.partnerWallet.updateMany({
        where: { id: wallet.id, availableBalance: { gte: withdrawAmount } },
        data: {
          availableBalance: closingBalance,
          totalWithdrawn: round2(Number(wallet.totalWithdrawn) + withdrawAmount),
        },
      });
      if (updateRes.count === 0) {
        throw new ConflictError('Wallet balance changed concurrently. Please retry.');
      }

      const txRecord = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          transactionType: 'DEBIT_WITHDRAWAL',
          amount: withdrawAmount,
          openingBalance,
          closingBalance,
          referenceId: input.referenceId || `wd_${crypto.randomBytes(6).toString('hex')}`,
          description: input.description || 'Partner wallet payout withdrawal',
        },
      });

      return {
        transactionId: txRecord.id.toString(),
        amount: withdrawAmount,
        openingBalance,
        closingBalance,
        referenceId: txRecord.referenceId,
      };
    });
  }
}

export const paymentsService = new PaymentsService();
