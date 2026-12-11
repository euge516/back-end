import { Request, Response, Router } from 'express';
import { AuthToken } from '../../Middlewares/authtoken';
import { requireRole } from '../../Middlewares/require-role';
import { prisma } from '../../data';
import { CustomError } from '../../helpers/error/custom.error';
import { STAFF_ROLES } from '../../config/roles';
import { POINT_VALUE } from '../../services/service/order.service';
import { lockAccount, pointsBalance } from '../../services/service/points.service';

const handle = (fn: (req: Request) => Promise<any>) => (req: Request, res: Response) =>
    fn(req).then(body => res.json(body)).catch(error => {
        if (error instanceof CustomError)
            return res.status(error.statusCode).json({ message: error.message });
        console.error('[points]', error?.message ?? error);
        res.status(500).json({ message: 'Error inesperado' });
    });

export class PointsRoutes {
    static get route(): Router {
        const router = Router();
        router.use(AuthToken);

        router.get('/me', handle(async req => {
            const { balance, rows } = await pointsBalance((req as any).userlogin.Id);
            return {
                balance, pointValue: POINT_VALUE,
                history: rows.slice(0, 50).map(p => ({
                    kind: p.Kind, points: Number(p.Point), createdAt: p.createdAt, expiresAt: p.ExpiredDatePoint,
                })),
            };
        }));

        /** Mostrador: busca un cliente por usuario y devuelve su saldo para ofrecer el canje. */
        router.get('/customer/:userName', requireRole(...STAFF_ROLES), handle(async req => {
            const account = await prisma.accounts.findFirst({
                where: { UserName: String(req.params.userName).trim(), State: 1 },
                include: { User: { select: { FirstName: true, LastName: true } } },
            });
            if (!account) throw CustomError.notFound('No existe un cliente con ese usuario');
            const { balance } = await pointsBalance(account.Id);
            return { userName: account.UserName, fullName: [account.User?.FirstName, account.User?.LastName].filter(Boolean).join(' '), balance, pointValue: POINT_VALUE };
        }));

        /** Canje en mostrador: el empleado descuenta puntos de un cliente y obtiene el importe a bonificar. */
        router.post('/redeem', requireRole(...STAFF_ROLES), handle(async req => {
            const userName = String(req.body?.userName ?? '').trim();
            const points = Number(req.body?.points);
            if (!userName || !Number.isInteger(points) || points <= 0)
                throw CustomError.badRequest('Indicá el usuario y una cantidad de puntos entera mayor a 0');

            const account = await prisma.accounts.findFirst({ where: { UserName: userName, State: 1 } });
            if (!account) throw CustomError.notFound('Cliente no encontrado');

            return prisma.$transaction(async tx => {
                // Bloquea la cuenta: dos canjes simultáneos no pueden gastar el mismo saldo.
                await lockAccount(tx, account.Id);
                const { balance } = await pointsBalance(account.Id, tx);
                if (points > balance) throw CustomError.badRequest(`Saldo insuficiente (${balance} puntos)`);
                await tx.points.create({
                    data: {
                        AccountId: account.Id, Kind: 'REDEEM', Point: BigInt(-points),
                        ExpiredDatePoint: new Date('2999-12-31'),
                    },
                });
                return { redeemed: points, discountAmount: points * POINT_VALUE, remaining: balance - points };
            });
        }));

        return router;
    }
}
