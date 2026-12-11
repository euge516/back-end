import { prisma } from '../../data';
import { company } from '../../config/company';
import { envs } from '../../config/envs';
import { CustomError } from '../../helpers/error/custom.error';
import { pointsBalance } from './points.service';
import { POINT_VALUE } from './order.service';

export interface TicketData {
    company: typeof company;
    number: string;
    date: Date;
    cashier: string;
    items: { name: string; quantity: number; unitPrice: number; subtotal: number }[];
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    /** Cliente identificado en el mostrador (puntos). */
    customer?: { userName: string; pointsEarned: number; pointsRedeemed: number; pointsValue: number; balance: number };
    /** Lo cobrado en el medio de pago (total menos puntos canjeados). */
    toPay: number;
    paymentMethod: string;
    /** Solo en la venta original (el vuelto no se guarda para reimpresiones). */
    amountReceived?: number;
    change?: number;
    currency: string;
    reprint: boolean;
}

/** Arma los datos de impresión de una venta ya registrada. */
export async function buildTicket(trackingCode: string, opts: { reprint: boolean; amountReceived?: number; change?: number }): Promise<TicketData> {
    const sale = await prisma.sales.findUnique({
        where: { TrackingCode: trackingCode },
        include: { saleDetails: true, PayDetail: true, Points: { include: { account: { select: { UserName: true } } } }, account: { select: { UserName: true } } },
    });
    if (!sale) throw CustomError.notFound('Ticket no encontrado');

    // Puntos de una venta de mostrador: los movimientos pertenecen al cliente, no al cajero.
    let customer: TicketData['customer'];
    if (!sale.IsOnline && sale.Points.length) {
        const accountId = sale.Points[0].AccountId;
        const earned = sale.Points.filter(x => x.Kind === 'EARN').reduce((a, x) => a + Number(x.Point), 0);
        const redeemed = -sale.Points.filter(x => x.Kind === 'REDEEM').reduce((a, x) => a + Number(x.Point), 0);
        customer = {
            userName: sale.Points[0].account.UserName, pointsEarned: earned, pointsRedeemed: redeemed,
            pointsValue: redeemed * POINT_VALUE, balance: (await pointsBalance(accountId)).balance,
        };
    }
    const main = sale.PayDetail.find(d => d.PaymentTypeId !== 'POINTS');

    const products = await prisma.products.findMany({
        where: { Id: { in: sale.saleDetails.map(d => d.ProductId) } }, select: { Id: true, Name: true },
    });
    const names = new Map(products.map(p => [p.Id, p.Name]));

    return {
        company,
        number: sale.TrackingCode ?? sale.InvoiceCode,
        date: sale.CreatedAt,
        cashier: sale.account.UserName,
        items: sale.saleDetails.map(d => ({
            name: names.get(d.ProductId) ?? 'Producto',
            quantity: d.Quantity,
            unitPrice: Number(d.Price),
            subtotal: Math.round(Number(d.Price) * d.Quantity * 100) / 100,
        })),
        subtotal: Number(sale.Subtotal ?? 0),
        discount: Number(sale.Discount ?? 0),
        tax: Number(sale.Tax ?? 0),
        total: Number(sale.Total),
        customer,
        toPay: Number(main?.Amount ?? 0),
        paymentMethod: main?.PaymentTypeId ?? sale.PayDetail[0]?.PaymentTypeId ?? '',
        amountReceived: opts.amountReceived,
        change: opts.change,
        currency: envs.CURRENCY,
        reprint: opts.reprint,
    };
}
