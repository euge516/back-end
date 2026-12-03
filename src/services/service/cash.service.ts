import { prisma } from '../../data';
import { CustomError } from '../../helpers/error/custom.error';

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface ZReport {
    zNumber: number;
    cashier: string;
    openedAt: Date;
    closedAt: Date;
    salesCount: number;
    discountTotal: number;
    taxTotal: number;
    total: number;
    byMethod: Record<string, number>;
}

/** Turno de caja del empleado: se abre con la primera venta y se cierra con el reporte Z. */
export class CashService {

    findOpen(accountId: string) {
        return prisma.cashSessions.findFirst({ where: { AccountId: accountId, ClosedAt: null }, orderBy: { OpenedAt: 'desc' } });
    }

    /** Apertura explícita con monto inicial (si ya hay una abierta, se devuelve esa). */
    async open(accountId: string, openingAmount: number) {
        const existing = await this.findOpen(accountId);
        if (existing) return existing;
        return prisma.cashSessions.create({ data: { AccountId: accountId, OpeningAmount: openingAmount } });
    }

    async getOrOpen(accountId: string) {
        return (await this.findOpen(accountId))
            ?? prisma.cashSessions.create({ data: { AccountId: accountId } });
    }

    /** Totales de un turno (abierto o cerrado). Solo cuenta ventas válidas del mostrador. */
    async summarize(sessionId: string) {
        const sales = await prisma.sales.findMany({
            where: { OpenWorkTurnId: sessionId, State: 1 },
            include: { PayDetail: true },
            orderBy: { CreatedAt: 'asc' },
        });
        const byMethod: Record<string, number> = {};
        for (const s of sales)
            for (const p of s.PayDetail)
                byMethod[p.PaymentTypeId] = round2((byMethod[p.PaymentTypeId] ?? 0) + Number(p.Amount));
        return {
            sales,
            salesCount: sales.length,
            total: round2(sales.reduce((a, s) => a + Number(s.Total), 0)),
            taxTotal: round2(sales.reduce((a, s) => a + Number(s.Tax ?? 0), 0)),
            discountTotal: round2(sales.reduce((a, s) => a + Number(s.Discount ?? 0), 0)),
            byMethod,
        };
    }

    /** Estado del turno actual para mostrar en pantalla. */
    async current(accountId: string) {
        const session = await this.findOpen(accountId);
        if (!session) return { open: false as const, salesCount: 0, total: 0, byMethod: {}, sales: [] };
        const s = await this.summarize(session.Id);
        return {
            open: true as const, sessionId: session.Id, openedAt: session.OpenedAt, openingAmount: Number(session.OpeningAmount),
            salesCount: s.salesCount, total: s.total, byMethod: s.byMethod,
            sales: s.sales.map(x => ({
                code: x.TrackingCode, total: Number(x.Total), createdAt: x.CreatedAt,
                method: x.PayDetail[0]?.PaymentTypeId ?? null,
            })),
        };
    }

    /** Cierra el turno y devuelve el reporte Z (queda guardado, numerado y no editable). */
    async close(accountId: string, cashierName: string): Promise<ZReport> {
        const session = await this.findOpen(accountId);
        if (!session) throw CustomError.badRequest('No hay una caja abierta: registrá una venta para abrirla');

        const s = await this.summarize(session.Id);
        const closedAt = new Date();

        return prisma.$transaction(async tx => {
            // Numeración correlativa de reportes Z (única por instalación).
            const last = await tx.cashSessions.aggregate({ _max: { ZNumber: true } });
            const zNumber = (last._max.ZNumber ?? 0) + 1;
            const report: ZReport = {
                zNumber, cashier: cashierName, openedAt: session.OpenedAt, closedAt,
                salesCount: s.salesCount, discountTotal: s.discountTotal, taxTotal: s.taxTotal,
                total: s.total, byMethod: s.byMethod,
            };
            // updateMany condicional: si dos cierres compiten, solo uno gana.
            const { count } = await tx.cashSessions.updateMany({
                where: { Id: session.Id, ClosedAt: null },
                data: { ClosedAt: closedAt, ZNumber: zNumber, ZReport: report as any },
            });
            if (count === 0) throw CustomError.badRequest('La caja ya fue cerrada');
            return report;
        });
    }
}
