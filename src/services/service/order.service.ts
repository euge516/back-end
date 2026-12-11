import { Prisma } from '@prisma/client';
import { prisma } from '../../data';
import { envs } from '../../config/envs';
import { CustomError } from '../../helpers/error/custom.error';
import { CartItemInput } from '../../domain/checkout/cart-items';
import { computeTotals, fromCents, PricingConfig, Totals } from '../../domain/checkout/pricing';
import { generateTrackingCode } from '../../domain/checkout/tracking-code';
import { lockAccount, pointsBalance } from './points.service';

/** 1 punto cada $10 gastados; 1 punto canjeado = $1 de descuento. */
export const POINTS_PER_CURRENCY_UNIT = 10;
export const POINT_VALUE = 1;

export const pricingConfig = (): PricingConfig => ({
    taxRate: envs.TAX_RATE,
    shippingFlat: envs.SHIPPING_FLAT,
    freeShippingThreshold: envs.FREE_SHIPPING_THRESHOLD,
});

export interface QuoteLine {
    productId: string;
    name: string;
    imageUrl: string | null;
    subCategoryId: string;
    quantity: number;
    unitPrice: number;
    unitCost: number;
    /** Lotes activos con stock, en orden FIFO (se consumen en este orden). */
    lots: { id: string; stock: number }[];
}

export interface Quote {
    lines: QuoteLine[];
    totals: Totals;
}

export interface FinalizeParams {
    accountId: string;
    customerEmail: string | null;
    quote: Quote;
    isOnline: boolean;
    /** Código de medio de pago: STRIPE_CARD, CASH, CARD_POS... */
    paymentType: string;
    paymentReference: string;
    paymentIntentId?: string;
    /** Turno de caja (solo ventas de mostrador). */
    cashSessionId?: string;
    /** Mostrador: cliente identificado por usuario; acumula puntos y puede canjearlos. */
    customer?: { accountId: string; redeemPoints: number };
}

/**
 * Núcleo compartido por el checkout online y el POS: precios y stock siempre
 * se resuelven en el servidor, nunca con datos del cliente.
 */
export class OrderService {

    /** Valida productos/stock y calcula totales a partir de la BD. */
    async quote(items: CartItemInput[], shippingApplies: boolean, discountPercent = 0): Promise<Quote> {
        const products = await prisma.products.findMany({
            where: { Id: { in: items.map(i => i.productId) }, State: 1 },
            include: { lots: { where: { State: 1 }, orderBy: { CreatedDate: 'asc' } } },
        });
        const byId = new Map(products.map(p => [p.Id, p]));

        const lines: QuoteLine[] = items.map(item => {
            const product = byId.get(item.productId);
            if (!product) throw CustomError.badRequest('Uno de los productos ya no está disponible');

            const lots = product.lots.filter(l => Number(l.stock) > 0);
            const available = lots.reduce((acc, l) => acc + Number(l.stock), 0);
            if (available < item.quantity) {
                throw CustomError.badRequest(
                    available === 0
                        ? `"${product.Name}" está agotado`
                        : `Solo quedan ${available} unidades de "${product.Name}"`);
            }
            return {
                productId: product.Id,
                name: product.Name,
                imageUrl: product.ImageUrl,
                subCategoryId: product.SubCategoryId,
                quantity: item.quantity,
                unitPrice: Number(lots[0].SalePrice),
                unitCost: Number(lots[0].PurchasePrice),
                lots: lots.map(l => ({ id: l.Id, stock: Number(l.stock) })),
            };
        });

        const totals = computeTotals(lines, pricingConfig(), { shippingApplies, discountPercent });
        return { lines, totals };
    }

    /**
     * Registra la venta de forma atómica: descuenta stock (condicional, sin sobreventa),
     * crea venta + detalle + pago + puntos. Si ya existe una venta para el mismo
     * PaymentIntent devuelve esa (idempotente).
     */
    async finalize(p: FinalizeParams) {
        if (p.paymentIntentId) {
            const existing = await this.findByPaymentIntent(p.paymentIntentId);
            if (existing) return { sale: existing, created: false };
        }

        const trackingCode = generateTrackingCode();
        const { totals, lines } = p.quote;
        const totalProfit = lines.reduce(
            (acc, l) => acc + (l.unitPrice - l.unitCost) * l.quantity, 0);

        try {
            const sale = await prisma.$transaction(async tx => {
                const redeem = p.customer?.redeemPoints ?? 0;
                const redeemValue = Math.round(redeem * POINT_VALUE * 100) / 100;
                const total = fromCents(totals.totalCents);
                if (p.customer && redeem > 0) {
                    if (redeemValue > total) throw CustomError.badRequest('No se pueden canjear más puntos que el total de la venta');
                    await lockAccount(tx, p.customer.accountId);
                    const { balance } = await pointsBalance(p.customer.accountId, tx);
                    if (redeem > balance) throw CustomError.badRequest(`Saldo de puntos insuficiente (${balance})`);
                }
                const paid = Math.round((total - redeemValue) * 100) / 100;
                // Venta de mostrador: el turno debe seguir abierto. FOR SHARE se serializa con el cierre de caja (FOR UPDATE).
                if (p.cashSessionId) {
                    const open = await tx.$queryRaw<{ Id: string }[]>`SELECT Id FROM CashSessions WHERE Id = ${p.cashSessionId} AND ClosedAt IS NULL FOR SHARE`;
                    if (open.length === 0) throw new CustomError(409, 'La caja se cerró mientras vendías: reintentá la venta');
                }
                for (const line of lines) await this.consumeStock(tx, line);

                return tx.sales.create({
                    data: {
                        AccountId: p.accountId,
                        InvoiceCode: trackingCode,
                        TrackingCode: trackingCode,
                        PaymentIntentId: p.paymentIntentId,
                        CustomerEmail: p.customerEmail,
                        OpenWorkTurnId: p.cashSessionId,
                        IsOnline: p.isOnline,
                        SaleType: p.isOnline ? 'ONLINE' : 'POS',
                        FinalizeSale: true,
                        Subtotal: fromCents(totals.subtotalCents),
                        Tax: fromCents(totals.taxCents),
                        Shipping: fromCents(totals.shippingCents),
                        Discount: fromCents(totals.discountCents),
                        Total: fromCents(totals.totalCents),
                        TotalProfit: Math.round(totalProfit * 100) / 100,
                        saleDetails: {
                            create: lines.map(l => ({
                                ProductId: l.productId,
                                Quantity: l.quantity,
                                Price: l.unitPrice,
                                Profit: Math.round((l.unitPrice - l.unitCost) * l.quantity * 100) / 100,
                                SubCategoryId: l.subCategoryId,
                            })),
                        },
                        PayDetail: {
                            create: [
                                ...(paid > 0 || redeemValue === 0 ? [{ PaymentTypeId: p.paymentType, Amount: paid, CodeLotePayment: p.paymentReference }] : []),
                                ...(redeemValue > 0 ? [{ PaymentTypeId: 'POINTS', Amount: redeemValue, CodeLotePayment: 'POINTS' }] : []),
                            ],
                        },
                        Points: (p.isOnline || p.customer) ? {
                            create: [
                                {
                                    AccountId: p.isOnline ? p.accountId : p.customer!.accountId,
                                    Kind: 'EARN',
                                    // Se gana sobre lo efectivamente pagado (no sobre lo cubierto con puntos).
                                    Point: BigInt(Math.floor(paid / POINTS_PER_CURRENCY_UNIT)),
                                    ExpiredDatePoint: new Date(new Date().setFullYear(new Date().getFullYear() + 1)),
                                },
                                ...(redeem > 0 ? [{
                                    AccountId: p.customer!.accountId, Kind: 'REDEEM', Point: BigInt(-redeem),
                                    ExpiredDatePoint: new Date('2999-12-31'),
                                }] : []),
                            ],
                        } : undefined,
                    },
                    include: { saleDetails: true, Points: true },
                });
            });
            return { sale, created: true };
        } catch (error: any) {
            // Carrera: otra petición creó la venta del mismo PaymentIntent entre medias.
            if (p.paymentIntentId && error?.code === 'P2002') {
                const existing = await this.findByPaymentIntent(p.paymentIntentId);
                if (existing) return { sale: existing, created: false };
            }
            throw error;
        }
    }

    findByPaymentIntent(paymentIntentId: string) {
        return prisma.sales.findUnique({
            where: { PaymentIntentId: paymentIntentId },
            include: { saleDetails: true, Points: true },
        });
    }

    /** Descuenta stock FIFO con UPDATE condicional (stock >= take) → imposible quedar negativo. */
    private async consumeStock(tx: Prisma.TransactionClient, line: QuoteLine) {
        let remaining = line.quantity;
        for (const lot of line.lots) {
            if (remaining === 0) break;
            const take = Math.min(remaining, lot.stock);
            const { count } = await tx.lots.updateMany({
                where: { Id: lot.id, stock: { gte: take } },
                data: { stock: { decrement: take } },
            });
            if (count === 0)
                throw CustomError.badRequest(`El stock de "${line.name}" cambió; revisá tu carrito`);
            remaining -= take;
        }
        if (remaining > 0)
            throw CustomError.badRequest(`No hay stock suficiente de "${line.name}"`);
    }
}
