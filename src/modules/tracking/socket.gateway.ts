import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { TokenUtil } from '../../common/utils/token.util';
import { prisma } from '../../config/db.config';
import { logger } from '../../config/logger.config';
import { trackingService } from './tracking.service';
import { UserRole } from '../../common/constants';

let ioInstance: SocketIOServer | null = null;

export function initializeSocketGateway(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    path: '/socket.io',
  });

  io.use(async (socket: Socket, next) => {
    try {
      const authToken =
        (socket.handshake.auth?.token as string | undefined) ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.split(' ')[1]
          : undefined);

      if (!authToken) {
        return next(new Error('Authentication token missing'));
      }

      const payload = TokenUtil.verifyAccessToken(authToken);
      const session = await prisma.userSession.findUnique({
        where: { id: BigInt(payload.sessionId) },
      });

      if (!session || session.revokedAt !== null || session.expiresAt < new Date()) {
        return next(new Error('Session expired or revoked'));
      }

      (socket as any).user = payload;
      next();
    } catch (err: any) {
      next(new Error(err?.message || 'Unauthorized socket connection'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = (socket as any).user;
    if (user?.userId) {
      socket.join(`user:${user.userId}`);
    }

    socket.on('booking:join', async (data: { bookingId: string }, cb?: (res: any) => void) => {
      try {
        const bookingId = BigInt(data.bookingId);
        const userId = BigInt(user.userId);
        const roles: string[] = user.roles || [];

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

        if (!booking) {
          return cb?.({ ok: false, error: 'Booking not found' });
        }

        const isAdmin = roles.includes(UserRole.ADMIN) || roles.includes(UserRole.SUPER_ADMIN);
        const isCustomer = booking.customer.userId === userId;
        const isAssigned = booking.assignments.some(
          (a) => a.partner?.userId === userId || a.worker?.userId === userId
        );

        if (!isAdmin && !isCustomer && !isAssigned) {
          return cb?.({ ok: false, error: 'Forbidden' });
        }

        socket.join(`booking:${data.bookingId}`);
        cb?.({ ok: true, room: `booking:${data.bookingId}` });
      } catch (err: any) {
        cb?.({ ok: false, error: err.message });
      }
    });

    socket.on(
      'location:update',
      async (
        data: {
          latitude: number;
          longitude: number;
          heading?: number;
          speedKph?: number;
          batteryPercentage?: number;
          bookingId?: string;
        },
        cb?: (res: any) => void
      ) => {
        try {
          const result = await trackingService.updatePartnerLocation(user.userId, data);
          if (result.bookingId) {
            io.to(`booking:${result.bookingId}`).emit('booking:location', result);
          }
          cb?.({ ok: true, data: result });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message });
        }
      }
    );
  });

  ioInstance = io;
  logger.info('[Socket.IO] Real-time telemetry & booking gateway initialized.');
  return io;
}

export function getSocketGateway(): SocketIOServer | null {
  return ioInstance;
}

export function emitBookingEvent(bookingId: string | bigint, event: string, payload: any): void {
  if (!ioInstance) return;
  ioInstance.to(`booking:${bookingId.toString()}`).emit(event, payload);
}

export function emitUserEvent(userId: string | bigint, event: string, payload: any): void {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId.toString()}`).emit(event, payload);
}

export async function closeSocketGateway(): Promise<void> {
  if (ioInstance) {
    await new Promise<void>((resolve) => {
      ioInstance!.close(() => resolve());
    });
    ioInstance = null;
  }
}
