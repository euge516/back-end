import { Request, Response, Router } from 'express';
import { AuthToken } from '../../Middlewares/authtoken';
import { requireRole } from '../../Middlewares/require-role';
import { prisma } from '../../data';
import { CustomError } from '../../helpers/error/custom.error';
import { ADMIN_ROLES, STAFF_ROLES } from '../../config/roles';
import { canTransition, isOrderStatus, ORDER_STATUSES } from '../../domain/orders/status';
import { notifications } from '../../services/service/notification.service';

const handle = (fn: (req: Request) => Promise<any>) => (req: Request, res: Response) =>
    fn(req).then(body => res.json(body)).catch(error => {
        if (error instanceof CustomError)
            return res.status(error.statusCode).json({ message: error.message });
        console.error('[orders]', error?.message ?? error);
        res.status(500).json({ message: 'Error inesperado' });
    });

async function viewOrders(where: object) {
    const sales = await prisma.sales.findMany({
        where: { IsOnline: true, State: 1, ...where },
        include: { saleDetails: true, Points: true, account: { include: { User: true } } },
        orderBy: { CreatedAt: 'desc' },
        take: 100,
    });
    const ids = [...new Set(sales.flatMap(s => s.saleDetails.map(d => d.ProductId)))];
    const products = await prisma.products.findMany({ where: { Id: { in: ids } }, select: { Id: true, Name: true, ImageUrl: true } });
    const byId = new Map(products.map(p => [p.Id, p]));

    return sales.map(s => ({
        id: s.Id,
        trackingCode: s.TrackingCode,
        status: s.FulfillmentStatus,
        statusUpdatedAt: s.StatusUpdatedAt,
        createdAt: s.CreatedAt,
        total: Number(s.Total),
        customer: `${s.account.User.FirstName} ${s.account.User.LastName}`.trim(),
        email: s.CustomerEmail,
        pointsEarned: s.Points.filter(p => p.Kind === 'EARN').reduce((a, p) => a + Number(p.Point), 0),
        items: s.saleDetails.map(d => ({
            productId: d.ProductId,
            name: byId.get(d.ProductId)?.Name ?? 'Producto',
            imageUrl: byId.get(d.ProductId)?.ImageUrl ?? null,
            quantity: d.Quantity,
            unitPrice: Number(d.Price),
        })),
    }));
}

export class OrdersRoutes {
    static get route(): Router {
        const router = Router();
        router.use(AuthToken);

        /** Historial del cliente autenticado, con el estado de cada pedido. */
        router.get('/mine', handle(req => viewOrders({ AccountId: (req as any).userlogin.Id })));

        /** Backoffice: pedidos online (filtro opcional ?status=). */
        router.get('/', requireRole(...STAFF_ROLES), handle(async req => {
            const status = req.query.status;
            if (status !== undefined && !isOrderStatus(status)) throw CustomError.badRequest('Estado inválido');
            return viewOrders(status ? { FulfillmentStatus: status } : {});
        }));

        /** Cambia el estado. Solo avanza; los admins pueden además retroceder para corregir errores. */
        router.patch('/:id/status', requireRole(...STAFF_ROLES), handle(async req => {
            const to = req.body?.status;
            if (!isOrderStatus(to)) throw CustomError.badRequest(`Estado inválido. Opciones: ${ORDER_STATUSES.join(', ')}`);

            const account = (req as any).userlogin;
            const isAdmin = (ADMIN_ROLES as string[]).includes(account.Role?.Name);
            const sale = await prisma.sales.findFirst({ where: { Id: req.params.id, IsOnline: true } });
            if (!sale) throw CustomError.notFound('Pedido no encontrado');
            const from = sale.FulfillmentStatus;
            if (!isOrderStatus(from) || !canTransition(from, to, isAdmin))
                throw CustomError.badRequest(`No se puede pasar de ${from} a ${to}`);

            // Condicional sobre el estado leído: si dos empleados cambian a la vez, solo uno gana.
            const { count } = await prisma.sales.updateMany({
                where: { Id: sale.Id, FulfillmentStatus: from },
                data: { FulfillmentStatus: to, StatusUpdatedAt: new Date() },
            });
            if (count === 0) throw CustomError.badRequest('El pedido cambió de estado; recargá la lista');

            const payload = { saleId: sale.Id, trackingCode: sale.TrackingCode, status: to };
            notifications.toAccount(sale.AccountId, 'order:status', payload);   // el cliente lo ve al instante
            notifications.toStaff('order:status', payload);                     // y se sincronizan otras pantallas
            return payload;
        }));

        return router;
    }
}
