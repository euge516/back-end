import { Server as HttpServer } from 'http';
import { Server as IoServer, Socket } from 'socket.io';
import { JwtAdapter } from '../../config/jwt.adapter';
import { prisma } from '../../data';
import { STAFF_ROLES } from '../../config/roles';

export const STAFF_ROOM = 'staff';
export const accountRoom = (accountId: string) => `account:${accountId}`;

export type NotificationEvent = 'order:new' | 'order:status';

/**
 * Notificaciones en tiempo real (Socket.IO). El cliente se autentica con su JWT en el handshake:
 *  - personal (EMPLEADO/ADMIN/SUPER_ADMIN) entra a la sala "staff" y recibe los pedidos nuevos;
 *  - cada cuenta entra a su sala privada y recibe los cambios de estado de SUS pedidos.
 * Si el socket no está iniciado (tests, scripts) emitir no hace nada.
 */
class NotificationService {
    private io: IoServer | null = null;

    init(server: HttpServer, corsOrigin: string | string[] = '*') {
        this.io = new IoServer(server, { cors: { origin: corsOrigin } });

        this.io.use(async (socket, next) => {
            try {
                const token = String(socket.handshake.auth?.token ?? '');
                const payload = await JwtAdapter.validateToken(token) as { Id?: string } | null;
                if (!payload?.Id) return next(new Error('unauthorized'));
                const account = await prisma.accounts.findUnique({ where: { Id: payload.Id }, include: { Role: true } });
                if (!account || account.State !== 1) return next(new Error('unauthorized'));
                socket.data.accountId = account.Id;
                socket.data.role = account.Role.Name;
                next();
            } catch { next(new Error('unauthorized')); }
        });

        this.io.on('connection', (socket: Socket) => {
            socket.join(accountRoom(socket.data.accountId));
            if ((STAFF_ROLES as readonly string[]).includes(socket.data.role)) socket.join(STAFF_ROOM);
        });
    }

    toStaff(event: NotificationEvent, payload: unknown) {
        this.io?.to(STAFF_ROOM).emit(event, payload);
    }

    toAccount(accountId: string, event: NotificationEvent, payload: unknown) {
        this.io?.to(accountRoom(accountId)).emit(event, payload);
    }
}

export const notifications = new NotificationService();
