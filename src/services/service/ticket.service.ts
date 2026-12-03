import { prisma } from '../../data';
import { company } from '../../config/company';
import { envs } from '../../config/envs';
import { CustomError } from '../../helpers/error/custom.error';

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
        include: { saleDetails: true, PayDetail: true, account: { select: { UserName: true } } },
    });
    if (!sale) throw CustomError.notFound('Ticket no encontrado');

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
        paymentMethod: sale.PayDetail[0]?.PaymentTypeId ?? '',
        amountReceived: opts.amountReceived,
        change: opts.change,
        currency: envs.CURRENCY,
        reprint: opts.reprint,
    };
}
