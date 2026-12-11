import Stripe from 'stripe';
import { createHash } from 'crypto';
import { prisma } from '../../data';
import { envs } from '../../config/envs';
import { EmailService } from '../../config/email.service';
import { CustomError } from '../../helpers/error/custom.error';
import { CartItemInput, cartFromMetadata, cartToMetadata } from '../../domain/checkout/cart-items';
import { fromCents } from '../../domain/checkout/pricing';
import { OrderService, POINT_VALUE, Quote } from './order.service';
import { pointsBalance } from './points.service';
import { maxRedeemPoints } from '../../domain/checkout/redeem';
import { notifications } from './notification.service';
import {
    OrderEmailData, orderEmailSubject, renderOrderHtml, renderOrderText,
} from '../../config/email-templates/order-confirmation';

export interface Buyer {
    accountId: string;
    email: string;
    name: string;
}

const toBreakdown = (q: Quote) => ({
    items: q.lines.map(l => ({
        productId: l.productId, name: l.name, imageUrl: l.imageUrl,
        quantity: l.quantity, unitPrice: l.unitPrice, subtotal: l.unitPrice * l.quantity,
    })),
    subtotal: fromCents(q.totals.subtotalCents),
    tax: fromCents(q.totals.taxCents),
    shipping: fromCents(q.totals.shippingCents),
    total: fromCents(q.totals.totalCents),
    currency: envs.CURRENCY,
});

/** Puntos que se pueden canjear: el saldo, sin bajar el cobro con tarjeta del mínimo que acepta Stripe. */
const maxRedeemFor = (balance: number, totalCents: number) =>
    maxRedeemPoints(balance, fromCents(totalCents), envs.MIN_ONLINE_CHARGE, POINT_VALUE);

export class CheckoutService {
    // El SDK de Stripe usa su apiVersion por defecto (la fijada por la versión instalada).
    private readonly stripe = new Stripe(envs.STRIPE_SECRET_KEY);
    private readonly orders = new OrderService();
    private readonly mailer = new EmailService(
        envs.MAILER_SERVICE, envs.MAILER_EMAIL, envs.MAILER_SECRET_KEY, envs.SEND_EMAIL);

    /** Vista previa de totales (misma lógica que el cobro). No toca Stripe. */
    async preview(items: CartItemInput[]) {
        return toBreakdown(await this.orders.quote(items, true));
    }

    /**
     * Crea el PaymentIntent con el monto calculado por el servidor.
     * `clientKey` (Idempotency-Key del navegador) + cuenta + carrito → misma clave Stripe,
     * así un doble clic o un reintento de red NO crea otro cobro.
     */
    async createIntent(buyer: Buyer, items: CartItemInput[], clientKey: string, redeemPoints = 0) {
        const quote = await this.orders.quote(items, true);
        if (quote.totals.totalCents <= 0) throw CustomError.badRequest('El total debe ser mayor a cero');

        // Canje de puntos: el servidor decide cuánto se cobra (nunca el navegador).
        if (!Number.isInteger(redeemPoints) || redeemPoints < 0)
            throw CustomError.badRequest('Los puntos a canjear deben ser un entero positivo');
        const { balance } = await pointsBalance(buyer.accountId);
        const maxRedeem = maxRedeemFor(balance, quote.totals.totalCents);
        if (redeemPoints > balance) throw CustomError.badRequest(`Saldo de puntos insuficiente (${balance})`);
        if (redeemPoints > maxRedeem)
            throw CustomError.badRequest(`Podés canjear hasta ${maxRedeem} puntos en esta compra (el cobro mínimo con tarjeta es ${envs.MIN_ONLINE_CHARGE})`);
        const redeemCents = Math.round(redeemPoints * POINT_VALUE * 100);
        const chargeCents = quote.totals.totalCents - redeemCents;

        const canonical = [...items].sort((a, b) => a.productId.localeCompare(b.productId))
            .map(i => `${i.productId}:${i.quantity}`).join(',');
        const idempotencyKey = 'pi_' + createHash('sha256')
            .update(`${buyer.accountId}|${canonical}|${quote.totals.totalCents}|${redeemPoints}|${clientKey}`)
            .digest('hex');

        const intent = await this.stripe.paymentIntents.create({
            amount: chargeCents,
            currency: envs.CURRENCY,
            automatic_payment_methods: { enabled: true },
            receipt_email: buyer.email,
            metadata: { accountId: buyer.accountId, redeemPoints: String(redeemPoints), ...cartToMetadata(items) },
        }, { idempotencyKey });

        return {
            clientSecret: intent.client_secret!, paymentIntentId: intent.id, ...toBreakdown(quote),
            points: {
                balance, pointValue: POINT_VALUE, maxRedeem, redeemed: redeemPoints,
                redeemValue: fromCents(redeemCents), toPay: fromCents(chargeCents),
            },
        };
    }

    /**
     * Se llama después de que Stripe Elements confirmó el pago en el navegador.
     * Nunca confía en el cliente: consulta el PaymentIntent a Stripe y valida
     * estado, dueño y monto antes de crear la orden.
     */
    async confirm(buyer: Buyer, paymentIntentId: string) {
        if (!/^pi_[A-Za-z0-9_]+$/.test(paymentIntentId))
            throw CustomError.badRequest('Identificador de pago inválido');

        const existing = await this.orders.findByPaymentIntent(paymentIntentId);
        if (existing) {
            if (existing.AccountId !== buyer.accountId) throw CustomError.forbidden('Pago no pertenece al usuario');
            return this.toOrderView(existing);
        }

        const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
        if (intent.metadata?.accountId !== buyer.accountId)
            throw CustomError.forbidden('Pago no pertenece al usuario');

        // Con webhook configurado, él es quien crea la orden: esperamos un momento a que llegue
        // (evita competir con él). Si no llega, se crea acá mismo (idempotente), así que
        // el cliente nunca queda sin su pedido ni en desarrollo sin webhook.
        if (envs.STRIPE_WEBHOOK_SECRET && intent.status === 'succeeded') {
            const sale = await this.waitForOrder(paymentIntentId);
            if (sale) return this.toOrderView(sale);
        }
        return this.fulfill(intent, buyer);
    }

    private async waitForOrder(paymentIntentId: string, attempts = this.webhookWaitAttempts, delayMs = 500) {
        for (let i = 0; i < attempts; i++) {
            const sale = await this.orders.findByPaymentIntent(paymentIntentId);
            if (sale) return sale;
            await new Promise(r => setTimeout(r, delayMs));
        }
        return null;
    }

    /** Intentos de espera al webhook en confirm() (x500 ms). Configurable para tests. */
    webhookWaitAttempts = 8;

    /**
     * Webhook de Stripe: respaldo si el navegador se cierra tras pagar.
     * `rawBody` debe ser el Buffer SIN parsear (la firma se calcula sobre los bytes originales).
     * Devuelve 'ignored' | 'fulfilled' | 'already' para el log/respuesta.
     */
    async handleWebhook(rawBody: Buffer, signature: string | undefined): Promise<string> {
        if (!envs.STRIPE_WEBHOOK_SECRET || !signature)
            throw CustomError.badRequest('Webhook sin firma o sin secreto configurado');

        let event: Stripe.Event;
        try {
            event = this.stripe.webhooks.constructEvent(rawBody, signature, envs.STRIPE_WEBHOOK_SECRET);
        } catch {
            throw CustomError.badRequest('Firma de webhook inválida');
        }

        if (event.type === 'payment_intent.payment_failed') {
            const pi = event.data.object as Stripe.PaymentIntent;
            console.warn(`[webhook] pago fallido ${pi.id} (${pi.last_payment_error?.code ?? 'sin código'})`);
            return 'ignored';
        }
        if (event.type !== 'payment_intent.succeeded') return 'ignored';

        const intent = event.data.object as Stripe.PaymentIntent;
        // Solo pagos creados por nuestro checkout (llevan accountId en metadata).
        const accountId = intent.metadata?.accountId;
        if (!accountId) return 'ignored';
        if (await this.orders.findByPaymentIntent(intent.id)) return 'already';

        const account = await prisma.accounts.findUnique({ where: { Id: accountId }, include: { User: true } });
        if (!account) {
            console.error(`[webhook] cuenta inexistente para ${intent.id}; se reembolsa`);
            await this.safeRefund(intent.id);
            return 'ignored';
        }
        try {
            await this.fulfill(intent, { accountId, email: account.User.Email, name: account.User.FirstName });
        } catch (error) {
            // Rechazo de negocio (sin stock, precio cambió): fulfill ya reembolsó. Responder 200
            // para que Stripe no reintente el evento durante días. Errores inesperados sí se propagan (→ 500, reintento).
            if (error instanceof CustomError) {
                console.warn(`[webhook] pedido de ${intent.id} rechazado y reembolsado: ${error.message}`);
                return 'rejected';
            }
            throw error;
        }
        return 'fulfilled';
    }

    /**
     * Núcleo común de confirm() y del webhook: valida monto, crea la orden de forma
     * idempotente y envía el correo. Si otro camino (navegador/webhook) ya la creó
     * mientras tanto, devuelve esa orden en vez de reembolsar.
     */
    private async fulfill(intent: Stripe.PaymentIntent, buyer: Buyer) {
        if (intent.status !== 'succeeded')
            throw CustomError.badRequest(`El pago no fue completado (estado: ${intent.status})`);

        const alreadyCreated = async () => {
            const sale = await this.orders.findByPaymentIntent(intent.id);
            return sale ? this.toOrderView(sale) : null;
        };

        const items = cartFromMetadata(intent.metadata as Record<string, string>);
        const redeemPoints = Number(intent.metadata?.redeemPoints ?? 0) || 0;
        let quote: Quote;
        try {
            quote = await this.orders.quote(items, true);
            if (quote.totals.totalCents - Math.round(redeemPoints * POINT_VALUE * 100) !== intent.amount_received)
                throw CustomError.badRequest('Los precios cambiaron mientras pagabas');
        } catch (error) {
            const done = await alreadyCreated();
            if (done) return done;
            // Solo un rechazo de negocio (sin stock, precio cambió, producto retirado) reembolsa.
            // Un fallo técnico (BD caída...) se propaga SIN reembolsar: el pago es válido y se reintenta.
            if (!(error instanceof CustomError)) throw error;
            await this.safeRefund(intent.id);
            throw error;
        }

        let result;
        try {
            result = await this.orders.finalize({
                accountId: buyer.accountId, customerEmail: buyer.email, quote, isOnline: true,
                paymentType: 'STRIPE_CARD', paymentReference: intent.id, paymentIntentId: intent.id,
                // El saldo se vuelve a validar (con la cuenta bloqueada) al registrar el pedido; si ya no alcanza, se reembolsa.
                customer: redeemPoints > 0 ? { accountId: buyer.accountId, redeemPoints } : undefined,
            });
        } catch (error) {
            const done = await alreadyCreated();
            if (done) return done;
            if (!(error instanceof CustomError)) throw error;   // técnico: reintentar, no reembolsar
            await this.safeRefund(intent.id);                   // cobrado pero sin stock → devolver el dinero
            throw error;
        }

        const view = this.toOrderView(result.sale, quote);
        if (result.created) {
            void this.sendConfirmationEmail(buyer, quote, result.sale.TrackingCode!, redeemPoints);
            // Aviso en tiempo real a empleados y admins (no debe romper la compra si falla).
            try {
                notifications.toStaff('order:new', {
                    saleId: result.sale.Id, trackingCode: result.sale.TrackingCode,
                    customer: buyer.name, total: view.total, items: quote.lines.length,
                    status: 'PENDIENTE', createdAt: result.sale.CreatedAt,
                });
            } catch (e) { console.error('[checkout] notificación no enviada'); }
        }
        return view;
    }

    async getOrder(accountId: string, trackingCode: string, isAdmin: boolean) {
        const sale = await prisma.sales.findUnique({
            where: { TrackingCode: trackingCode },
            include: { saleDetails: true, Points: true },
        });
        if (!sale || (sale.AccountId !== accountId && !isAdmin))
            throw CustomError.notFound('Pedido no encontrado');
        const products = await prisma.products.findMany({
            where: { Id: { in: sale.saleDetails.map(d => d.ProductId) } },
            select: { Id: true, Name: true },
        });
        const names = new Map(products.map(p => [p.Id, p.Name]));
        const view = this.toOrderView(sale);
        view.items = view.items.map((i: any) => ({ ...i, name: names.get(i.productId) ?? 'Producto' }));
        return view;
    }

    private toOrderView(sale: any, quote?: Quote) {
        const redeemed = -((sale.Points ?? []) as any[]).filter(p => p.Kind === 'REDEEM').reduce((a, p) => a + Number(p.Point), 0);
        return {
            pointsRedeemed: redeemed,
            pointsValue: redeemed * POINT_VALUE,
            paid: Math.round((Number(sale.Total) - redeemed * POINT_VALUE) * 100) / 100,
            trackingCode: sale.TrackingCode,
            total: Number(sale.Total),
            subtotal: Number(sale.Subtotal ?? 0),
            tax: Number(sale.Tax ?? 0),
            shipping: Number(sale.Shipping ?? 0),
            currency: envs.CURRENCY,
            status: sale.FulfillmentStatus ?? 'PENDIENTE',
            createdAt: sale.CreatedAt,
            items: quote
                ? quote.lines.map(l => ({ name: l.name, quantity: l.quantity, unitPrice: l.unitPrice }))
                : (sale.saleDetails ?? []).map((d: any) => ({
                    productId: d.ProductId, quantity: d.Quantity, unitPrice: Number(d.Price) })),
        };
    }

    private async safeRefund(paymentIntentId: string) {
        try {
            await this.stripe.refunds.create({ payment_intent: paymentIntentId });
        } catch (e) {
            // Nunca loguear datos de tarjeta; solo el id del intento para conciliación manual.
            console.error(`[checkout] REEMBOLSO MANUAL REQUERIDO para ${paymentIntentId}`);
        }
    }

    private async sendConfirmationEmail(buyer: Buyer, quote: Quote, trackingCode: string, redeemPointsUsed = 0) {
        const data: OrderEmailData = {
            customerName: buyer.name,
            trackingCode,
            items: quote.lines.map(l => ({ name: l.name, quantity: l.quantity, unitPrice: l.unitPrice })),
            subtotal: fromCents(quote.totals.subtotalCents),
            tax: fromCents(quote.totals.taxCents),
            shipping: fromCents(quote.totals.shippingCents),
            total: fromCents(quote.totals.totalCents),
            pointsValue: Math.round(redeemPointsUsed * POINT_VALUE * 100) / 100,
            currency: envs.CURRENCY,
            trackingUrl: `${envs.FRONTEND_URL}/products/order/${trackingCode}`,
        };
        try {
            await this.mailer.sendEmail({
                to: buyer.email,
                subject: orderEmailSubject(trackingCode),
                htmlBody: renderOrderHtml(data),
                textBody: renderOrderText(data),
            });
        } catch (e) {
            console.error(`[checkout] Falló el correo del pedido ${trackingCode}`);
        }
    }
}
