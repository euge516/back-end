import { NextFunction, Request, Response, Router } from 'express';
import { AuthToken } from '../../Middlewares/authtoken';
import { requireRole } from '../../Middlewares/require-role';
import { parseCartItems } from '../../domain/checkout/cart-items';
import { TRACKING_CODE_REGEX } from '../../domain/checkout/tracking-code';
import { CheckoutService, Buyer } from '../../services/service/checkout.service';
import { CustomError } from '../../helpers/error/custom.error';
import { prisma } from '../../data';
import { ADMIN_ROLES, ONLINE_BUYER_ROLES } from '../../config/roles';

const service = new CheckoutService();

const handle = (fn: (req: Request, res: Response) => Promise<any>, serverErrorMessage = 'Error inesperado al procesar el pedido') =>
    (req: Request, res: Response, next: NextFunction) =>
        fn(req, res).then(body => res.json(body)).catch(error => {
            if (error instanceof CustomError)
                return res.status(error.statusCode).json({ message: error.message });
            console.error('[checkout]', error?.message ?? error);
            res.status(500).json({ message: serverErrorMessage });
        });

async function buyerOf(req: Request): Promise<Buyer> {
    const account = (req as any).userlogin;
    const user = await prisma.users.findUnique({ where: { Id: account.UserId } });
    if (!user) throw CustomError.notFound('Usuario no encontrado');
    return { accountId: account.Id, email: user.Email, name: user.FirstName };
}

export class CheckoutRoutes {
    static get route(): Router {
        const router = Router();

        // Vista previa de totales: pública (el carrito de invitado también ve su resumen).
        router.post('/preview', handle(req => service.preview(parseCartItems(req.body?.items))));

        // Pagar: solo clientes (y Admin para pruebas). Un Empleado/POS NO puede cerrar compras online.
        router.use(AuthToken, requireRole(...ONLINE_BUYER_ROLES));

        router.post('/intent', handle(async req => {
            const key = String(req.header('Idempotency-Key') ?? '');
            if (key.length < 8 || key.length > 100) throw CustomError.badRequest('Falta Idempotency-Key');
            const redeemPoints = Number(req.body?.redeemPoints ?? 0);
            return service.createIntent(await buyerOf(req), parseCartItems(req.body?.items), key, redeemPoints);
        }));

        router.post('/confirm', handle(async req =>
            service.confirm(await buyerOf(req), String(req.body?.paymentIntentId ?? '')),
            'Recibimos tu pago pero todavía no pudimos registrar el pedido. No pagues de nuevo: lo reintentamos automáticamente y te avisamos por correo.'));

        router.get('/orders/:trackingCode', handle(async req => {
            const code = String(req.params.trackingCode).toUpperCase();
            if (!TRACKING_CODE_REGEX.test(code)) throw CustomError.badRequest('Código de seguimiento inválido');
            const account = (req as any).userlogin;
            return service.getOrder(account.Id, code, ADMIN_ROLES.includes(account.Role?.Name));
        }));

        return router;
    }
}

/**
 * POST /api/<v>/checkout/webhook — llamado por Stripe (sin JWT; la autenticidad la da la firma).
 * Se monta en server.ts ANTES de express.json() porque necesita el body crudo (Buffer).
 */
export const stripeWebhookHandler = (req: Request, res: Response) => {
    service.handleWebhook(req.body as Buffer, req.header('stripe-signature'))
        .then(result => res.json({ received: true, result }))
        .catch(error => {
            if (error instanceof CustomError)
                return res.status(error.statusCode).json({ message: error.message });
            // 500 → Stripe reintenta el evento (con backoff) hasta ~3 días.
            console.error('[webhook]', error?.message ?? error);
            res.status(500).json({ message: 'Error procesando el webhook' });
        });
};
