import { z } from 'zod';

export const initiatePaymentSchema = z
  .object({
    bookingId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    paymentMethod: z.enum(['ONLINE_RAZORPAY', 'CASH_ON_DELIVERY', 'WALLET', 'UPI']),
    amount: z.number().min(0).optional(),
    idempotencyKey: z.string().trim().min(8).max(100),
    gatewayName: z.string().trim().max(50).optional(),
  })
  .strict();

export const capturePaymentSchema = z
  .object({
    gatewayPaymentId: z.string().trim().min(3).max(100).optional(),
    gatewaySignature: z.string().trim().max(255).optional(),
  })
  .strict();

export const refundPaymentSchema = z
  .object({
    refundAmount: z.number().positive(),
    refundReason: z.string().trim().min(3).max(500),
  })
  .strict();

export const walletWithdrawSchema = z
  .object({
    amount: z.number().positive(),
    referenceId: z.string().trim().max(100).optional(),
    description: z.string().trim().max(300).optional(),
  })
  .strict();
