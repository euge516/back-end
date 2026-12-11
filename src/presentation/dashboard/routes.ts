import { Request, Response, Router } from 'express';
import { AuthToken } from '../../Middlewares/authtoken';
import { requireRole } from '../../Middlewares/require-role';
import { ADMIN_ROLES, STAFF_ROLES } from '../../config/roles';
import { CustomError } from '../../helpers/error/custom.error';
import { CashService, Actor } from '../../services/service/cash.service';
import { DashboardService, Scope } from '../../services/service/dashboard.service';
import { buildRange } from '../../utils/business-time';

const dashboard = new DashboardService();
const cash = new CashService();

const handle = (fn: (req: Request) => Promise<any>) => (req: Request, res: Response) =>
    fn(req).then(body => res.json(body)).catch(error => {
        if (error instanceof CustomError)
            return res.status(error.statusCode).json({ message: error.message });
        console.error('[dashboard]', error?.message ?? error);
        res.status(500).json({ message: 'Error inesperado en el dashboard' });
    });

const viewerOf = (req: Request) => {
    const account = (req as any).userlogin;
    const isAdmin = (ADMIN_ROLES as string[]).includes(account.Role?.Name);
    const actor: Actor = { id: account.Id, userName: account.UserName, isAdmin };
    // Un cajero solo ve lo suyo; el admin ve todo.
    const scope: Scope = isAdmin ? {} : { accountId: account.Id };
    return { actor, scope };
};
const rangeOf = (req: Request) => buildRange(req.query.from, req.query.to);
const optionalAmount = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v));

/**
 * Dashboard del personal (EMPLEADO / ADMIN / SUPER_ADMIN). El COMPRADOR recibe 403.
 * La autorización real vive acá: el front solo oculta botones.
 */
export class DashboardRoutes {
    static get route(): Router {
        const router = Router();
        router.use(AuthToken, requireRole(...STAFF_ROLES));

        router.get('/summary', handle(async req => { const v = viewerOf(req); return dashboard.summary(rangeOf(req), v.scope); }));
        router.get('/charts/hourly', handle(async req => dashboard.hourly(rangeOf(req), viewerOf(req).scope)));
        router.get('/charts/last7', handle(async req => dashboard.last7(rangeOf(req), viewerOf(req).scope)));
        router.get('/charts/payments', handle(async req => dashboard.paymentMethods(rangeOf(req), viewerOf(req).scope)));
        router.get('/charts/top-products', handle(async req => dashboard.topProducts(rangeOf(req), viewerOf(req).scope)));
        router.get('/low-stock', handle(async () => dashboard.lowStock()));
        router.get('/alerts', handle(async req => dashboard.alerts(rangeOf(req), viewerOf(req).scope)));

        // Cajas
        router.get('/cash/open', handle(async req => {
            const { actor, scope } = viewerOf(req);
            return dashboard.openCashes(scope, actor);
        }));
        router.get('/leftovers', handle(async req => {
            const { scope } = viewerOf(req);
            const accountId = typeof req.query.accountId === 'string' ? req.query.accountId : undefined;
            return dashboard.leftovers(rangeOf(req), scope, accountId);
        }));
        router.post('/cash/:id/close', handle(async req => {
            const { actor } = viewerOf(req);
            const closingAmount = optionalAmount(req.body?.closingAmount);
            if (closingAmount === undefined) throw CustomError.badRequest('Ingresá el monto contado en caja');
            return cash.closeSession(req.params.id, actor, {
                closingAmount, note: req.body?.note, leftoverAmount: optionalAmount(req.body?.leftoverAmount),
            });
        }));
        router.post('/cash/:id/leftover', handle(async req => {
            const { actor } = viewerOf(req);
            const row = await cash.leaveMoney(req.params.id, actor, Number(req.body?.amount), req.body?.note);
            return { id: row.Id, amount: Number(row.Amount), createdAt: row.CreatedAt };
        }));

        // Solo administradores
        router.get('/differences', requireRole(...ADMIN_ROLES), handle(async req => dashboard.differences(rangeOf(req))));
        router.get('/audit', requireRole(...ADMIN_ROLES), handle(async req => dashboard.audit(rangeOf(req))));

        return router;
    }
}
