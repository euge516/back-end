import { Request, Response, Router } from 'express';
import { AuthToken } from '../../Middlewares/authtoken';
import { requireRole } from '../../Middlewares/require-role';
import { parseCartItems } from '../../domain/checkout/cart-items';
import { fromCents } from '../../domain/checkout/pricing';
import { OrderService, POINT_VALUE } from '../../services/service/order.service';
import { CashService } from '../../services/service/cash.service';
import { buildTicket } from '../../services/service/ticket.service';
import { CustomError } from '../../helpers/error/custom.error';
import { prisma } from '../../data';
import { ADMIN_ROLES, STAFF_ROLES } from '../../config/roles';
import { envs } from '../../config/envs';

const orders = new OrderService();
const cash = new CashService();
const PAYMENT_METHODS = ['CASH', 'CARD_POS', 'TRANSFER'] as const;
const MAX_DISCOUNT_PERCENT = 50;

const handle = (fn: (req: Request) => Promise<any>) => (req: Request, res: Response) =>
    fn(req).then(body => res.json(body)).catch(error => {
        if (error instanceof CustomError)
            return res.status(error.statusCode).json({ message: error.message });
        console.error('[pos]', error?.message ?? error);
        res.status(500).json({ message: 'Error inesperado en la venta' });
    });

export class PosRoutes {
    static get route(): Router {
        const router = Router();

        // Solo personal de mostrador. Un cliente (rol COMPRADOR) recibe 403.
        router.use(AuthToken, requireRole(...STAFF_ROLES));

        /** Búsqueda por código de barras (ProductCode) o nombre. Sirve a la venta y a "Consulta de precios". */
        router.get('/products', handle(async req => {
            const q = String(req.query.q ?? '').trim();
            const lots = await prisma.lots.findMany({
                where: {
                    State: 1, Product: { State: 1 },
                    ...(q ? { OR: [{ ProductCode: q }, { ProductCode: { contains: q } }, { Product: { Name: { contains: q } } }] } : {}),
                },
                include: { Product: { select: { Id: true, Name: true, ImageUrl: true } } },
                orderBy: { CreatedDate: 'asc' },
                take: 200,
            });
            // Un producto puede tener varios lotes: stock total y precio del lote vigente (FIFO).
            const byProduct = new Map<string, any>();
            for (const l of lots) {
                const cur = byProduct.get(l.ProductId) ?? {
                    id: l.ProductId, name: l.Product.Name, imageUrl: l.Product.ImageUrl,
                    code: l.ProductCode, price: null as number | null, stock: 0,
                };
                const stock = Number(l.stock);
                cur.stock += stock;
                if (cur.price === null && stock > 0) { cur.price = Number(l.SalePrice); cur.code = l.ProductCode; }
                byProduct.set(l.ProductId, cur);
            }
            const list = [...byProduct.values()].map(p => {
                const price = p.price ?? 0;
                return { ...p, price, priceWithTax: Math.round(price * (1 + envs.TAX_RATE) * 100) / 100 };
            });
            return list.slice(0, 40);
        }));

        /** Venta presencial: precios y stock del servidor; abre el turno de caja si no hay uno. */
        router.post('/sales', handle(async req => {
            const items = parseCartItems(req.body?.items);
            const method = String(req.body?.paymentMethod ?? '');
            if (!(PAYMENT_METHODS as readonly string[]).includes(method))
                throw CustomError.badRequest('Medio de pago inválido');

            const discountPercent = Number(req.body?.discountPercent ?? 0);
            if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > MAX_DISCOUNT_PERCENT)
                throw CustomError.badRequest(`El descuento debe estar entre 0 y ${MAX_DISCOUNT_PERCENT}%`);

            const account = (req as any).userlogin;
            const quote = await orders.quote(items, false, discountPercent);   // en mostrador no hay envío
            const total = fromCents(quote.totals.totalCents);

            // Cliente identificado por usuario: acumula puntos y (opcional) los canjea (1 punto = $1).
            const customerUserName = String(req.body?.customerUserName ?? '').trim();
            const redeemPoints = Number(req.body?.redeemPoints ?? 0);
            if (!Number.isInteger(redeemPoints) || redeemPoints < 0)
                throw CustomError.badRequest('Los puntos a canjear deben ser un entero positivo');
            if (redeemPoints > 0 && !customerUserName)
                throw CustomError.badRequest('Para canjear puntos indicá el usuario del cliente');
            if (redeemPoints * POINT_VALUE > total)
                throw CustomError.badRequest('No se pueden canjear más puntos que el total de la venta');
            let customer: { accountId: string; redeemPoints: number } | undefined;
            if (customerUserName) {
                const found = await prisma.accounts.findFirst({ where: { UserName: customerUserName, State: 1 } });
                if (!found) throw CustomError.notFound('No existe un cliente con ese usuario');
                customer = { accountId: found.Id, redeemPoints };
            }
            const toPay = Math.round((total - redeemPoints * POINT_VALUE) * 100) / 100;   // lo que se cobra en el medio de pago

            let received: number | undefined;
            let change = 0;
            if (method === 'CASH') {
                received = Number(req.body?.amountReceived);
                if (!Number.isFinite(received) || received < toPay)
                    throw CustomError.badRequest('El efectivo recibido no alcanza para cubrir el total');
                change = Math.round((received - toPay) * 100) / 100;
            }

            const session = await cash.getOrOpen(account.Id);
            const { sale } = await orders.finalize({
                accountId: account.Id, customerEmail: null, quote, isOnline: false,
                paymentType: method, paymentReference: method, cashSessionId: session.Id, customer,
            });
            return buildTicket(sale.TrackingCode!, { reprint: false, amountReceived: received, change });
        }));

        /** Turno actual del usuario: ventas, total y total por medio de pago. */
        router.get('/cash/current', handle(req => cash.current((req as any).userlogin.Id)));

        /** Abre la caja con un monto inicial. */
        router.post('/cash/open', handle(async req => {
            // Sin monto: se usa el dinero que dejó el cajero anterior (si hay).
            const raw = req.body?.openingAmount;
            const amount = raw === undefined || raw === null || raw === '' ? undefined : Number(raw);
            if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) throw CustomError.badRequest('Monto inicial inválido');
            const id = (req as any).userlogin.Id;
            await cash.open(id, amount === undefined ? undefined : Math.round(amount * 100) / 100);
            return cash.current(id);
        }));

        /** Cierra la caja y devuelve el reporte Z. */
        router.post('/cash/close', handle(req => {
            const account = (req as any).userlogin;
            return cash.close(account.Id, account.UserName);
        }));

        /** Reportes Z anteriores del usuario (los admins ven todos). */
        router.get('/cash/reports', handle(async req => {
            const account = (req as any).userlogin;
            const isAdmin = (ADMIN_ROLES as string[]).includes(account.Role?.Name);
            const rows = await prisma.cashSessions.findMany({
                where: { ClosedAt: { not: null }, ...(isAdmin ? {} : { AccountId: account.Id }) },
                orderBy: { ZNumber: 'desc' }, take: 20,
            });
            return rows.map(r => r.ZReport);
        }));

        /** Tickets recientes (los admins ven los de todos; un empleado, los suyos). */
        router.get('/tickets', handle(async req => {
            const account = (req as any).userlogin;
            const isAdmin = (ADMIN_ROLES as string[]).includes(account.Role?.Name);
            const sales = await prisma.sales.findMany({
                where: { SaleType: 'POS', State: 1, ...(isAdmin ? {} : { AccountId: account.Id }) },
                include: { PayDetail: true, account: { select: { UserName: true } } },
                orderBy: { CreatedAt: 'desc' }, take: 50,
            });
            return sales.map(s => ({
                number: s.TrackingCode, total: Number(s.Total), createdAt: s.CreatedAt,
                cashier: s.account.UserName, method: s.PayDetail[0]?.PaymentTypeId ?? null,
            }));
        }));

        /** Datos completos para reimprimir un ticket. */
        router.get('/tickets/:number', handle(async req => {
            const account = (req as any).userlogin;
            const isAdmin = (ADMIN_ROLES as string[]).includes(account.Role?.Name);
            const sale = await prisma.sales.findUnique({ where: { TrackingCode: req.params.number } });
            if (!sale || sale.SaleType !== 'POS' || (!isAdmin && sale.AccountId !== account.Id))
                throw CustomError.notFound('Ticket no encontrado');
            return buildTicket(req.params.number, { reprint: true });
        }));

        return router;
    }
}
