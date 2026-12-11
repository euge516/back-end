import { Prisma } from '@prisma/client';
import { prisma } from '../../data';
import { CustomError } from '../../helpers/error/custom.error';

const round2 = (n: number) => Math.round(n * 100) / 100;
const conflict = (message: string) => new CustomError(409, message);

type Db = Prisma.TransactionClient | typeof prisma;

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
    /** Presentes cuando el cierre se hizo con conteo (Dashboard). */
    openingAmount?: number;
    expectedCash?: number;
    closingAmount?: number | null;
    difference?: number | null;
    closedBy?: string;
    leftoverAmount?: number;
}

export interface Actor { id: string; userName: string; isAdmin: boolean; }
export interface CloseInput { closingAmount?: number; note?: string; leftoverAmount?: number; }

/** Efectivo que debería haber en el cajón: fondo inicial + ventas cobradas en efectivo (ya sin vuelto). */
export const expectedCashOf = (openingAmount: number, byMethod: Record<string, number>) =>
    round2(openingAmount + (byMethod['CASH'] ?? 0));

/** Registra una acción sensible. Recibe el cliente de la transacción para quedar atómico con el cambio. */
export const audit = (db: Db, action: string, entityType: string, entityId: string, actorAccountId: string, payload?: object) =>
    db.auditLogs.create({ data: { Action: action, EntityType: entityType, EntityId: entityId, ActorAccountId: actorAccountId, Payload: payload as any } });

/** Turno de caja del empleado: se abre con la primera venta y se cierra con el reporte Z. */
export class CashService {

    findOpen(accountId: string) {
        return prisma.cashSessions.findFirst({ where: { AccountId: accountId, ClosedAt: null }, orderBy: { OpenedAt: 'desc' } });
    }

    /**
     * Abre un turno. Si el cajero anterior dejó dinero (CashLeftovers sin tomar), ese monto es el fondo inicial
     * por defecto; un monto explícito lo reemplaza pero el sobrante queda igualmente consumido.
     */
    private createSession(accountId: string, openingAmount?: number) {
        return prisma.$transaction(async tx => {
            const pending = await tx.cashLeftovers.findFirst({
                where: { ConsumedAt: null, session: { ClosedAt: { not: null } } },
                orderBy: { CreatedAt: 'desc' },
            });
            const session = await tx.cashSessions.create({
                data: { AccountId: accountId, OpeningAmount: openingAmount ?? (pending ? Number(pending.Amount) : 0) },
            });
            if (pending) {
                const now = new Date();
                await tx.cashLeftovers.update({ where: { Id: pending.Id }, data: { ConsumedBySessionId: session.Id, ConsumedAt: now } });
                // Los sobrantes más viejos que nadie tomó quedan descartados (ConsumedAt sin turno).
                await tx.cashLeftovers.updateMany({
                    where: { ConsumedAt: null, Id: { not: pending.Id }, CreatedAt: { lte: pending.CreatedAt }, session: { ClosedAt: { not: null } } },
                    data: { ConsumedAt: now },
                });
            }
            return session;
        });
    }

    /** Apertura explícita con monto inicial (si ya hay una abierta, se devuelve esa). */
    async open(accountId: string, openingAmount?: number) {
        return (await this.findOpen(accountId)) ?? this.createSession(accountId, openingAmount);
    }

    async getOrOpen(accountId: string) {
        return (await this.findOpen(accountId)) ?? this.createSession(accountId);
    }

    /** Totales de un turno (abierto o cerrado). Solo cuenta ventas válidas del mostrador. */
    async summarize(sessionId: string, db: Db = prisma) {
        const sales = await db.sales.findMany({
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

    /** Cierre del turno propio sin conteo (flujo clásico de la pantalla Caja). */
    async close(accountId: string, cashierName: string): Promise<ZReport> {
        const session = await this.findOpen(accountId);
        if (!session) throw CustomError.badRequest('No hay una caja abierta: registrá una venta para abrirla');
        return this.closeSession(session.Id, { id: accountId, userName: cashierName, isAdmin: false });
    }

    /**
     * Cierra un turno concreto (el propio o, siendo admin, el de otro) con conteo opcional.
     *
     * Concurrencia: la fila del turno se bloquea con FOR UPDATE antes de calcular totales; las ventas del POS
     * toman el mismo turno con FOR SHARE (ver OrderService.finalize), así que o entran antes del cierre
     * (y se cuentan) o fallan con 409. Un segundo cierre simultáneo no encuentra el turno abierto → 409.
     */
    async closeSession(sessionId: string, actor: Actor, input: CloseInput = {}): Promise<ZReport> {
        const session = await prisma.cashSessions.findUnique({ where: { Id: sessionId }, include: { account: { select: { UserName: true } } } });
        if (!session) throw CustomError.notFound('Caja no encontrada');
        if (session.ClosedAt) throw conflict('La caja ya fue cerrada');
        if (!actor.isAdmin && session.AccountId !== actor.id)
            throw CustomError.forbidden('Solo un administrador puede cerrar la caja de otro cajero');

        const { closingAmount, leftoverAmount } = input;
        const note = input.note?.trim() || undefined;
        if (closingAmount !== undefined && (!Number.isFinite(closingAmount) || closingAmount < 0))
            throw CustomError.badRequest('El monto final es inválido');
        if (leftoverAmount !== undefined && (!Number.isFinite(leftoverAmount) || leftoverAmount < 0))
            throw CustomError.badRequest('El dinero a dejar es inválido');
        if (note && note.length > 250) throw CustomError.badRequest('La observación admite hasta 250 caracteres');

        return prisma.$transaction(async tx => {
            const locked = await tx.$queryRaw<{ Id: string }[]>`SELECT Id FROM CashSessions WHERE Id = ${sessionId} AND ClosedAt IS NULL FOR UPDATE`;
            if (locked.length === 0) throw conflict('La caja ya fue cerrada');

            const pendingSales = await tx.sales.count({ where: { OpenWorkTurnId: sessionId, State: 1, FinalizeSale: false } });
            if (pendingSales > 0)
                throw CustomError.badRequest(`No se puede cerrar: hay ${pendingSales} venta(s) pendientes de finalizar en este turno`);

            const s = await this.summarize(sessionId, tx);
            const opening = Number(session.OpeningAmount);
            const expected = expectedCashOf(opening, s.byMethod);
            const difference = closingAmount === undefined ? null : round2(closingAmount - expected);
            if (difference !== null && difference !== 0 && !note)
                throw CustomError.badRequest('Hay diferencia de caja: ingresá una observación que la explique');
            if (leftoverAmount && leftoverAmount > (closingAmount ?? expected))
                throw CustomError.badRequest('No podés dejar más dinero del que hay en la caja');

            const closedAt = new Date();
            const last = await tx.cashSessions.aggregate({ _max: { ZNumber: true } });
            const zNumber = (last._max.ZNumber ?? 0) + 1;
            const report: ZReport = {
                zNumber, cashier: session.account.UserName, openedAt: session.OpenedAt, closedAt,
                salesCount: s.salesCount, discountTotal: s.discountTotal, taxTotal: s.taxTotal,
                total: s.total, byMethod: s.byMethod,
                openingAmount: opening, expectedCash: expected,
                closingAmount: closingAmount ?? null, difference,
                closedBy: actor.userName, leftoverAmount: leftoverAmount || 0,
            };
            await tx.cashSessions.update({
                where: { Id: sessionId },
                data: {
                    ClosedAt: closedAt, ZNumber: zNumber, ZReport: report as any,
                    ClosingAmount: closingAmount ?? null, ExpectedCash: expected, Difference: difference,
                    ClosedByAccountId: actor.id, CloseNote: note ?? null,
                },
            });
            if (leftoverAmount && leftoverAmount > 0) {
                const row = await tx.cashLeftovers.create({
                    data: { CashSessionId: sessionId, CreatedById: actor.id, Amount: round2(leftoverAmount), Note: note ?? null },
                });
                await audit(tx, 'CASH_LEFTOVER', 'CashSession', sessionId, actor.id, { leftoverId: row.Id, amount: round2(leftoverAmount), atClose: true });
            }
            await audit(tx, actor.id === session.AccountId ? 'CASH_CLOSE' : 'CASH_FORCE_CLOSE', 'CashSession', sessionId, actor.id, {
                cashier: session.account.UserName, zNumber, expected, closingAmount: closingAmount ?? null, difference,
                leftoverAmount: leftoverAmount || 0, note: note ?? null,
            });
            return report;
        });
    }

    /** Registra dinero dejado para el próximo cajero (turno abierto o recién cerrado). */
    async leaveMoney(sessionId: string, actor: Actor, amount: number, noteRaw?: string) {
        const note = noteRaw?.trim() || undefined;
        if (!Number.isFinite(amount) || amount <= 0) throw CustomError.badRequest('El monto debe ser mayor a 0');
        if (note && note.length > 250) throw CustomError.badRequest('La observación admite hasta 250 caracteres');

        const session = await prisma.cashSessions.findUnique({ where: { Id: sessionId } });
        if (!session) throw CustomError.notFound('Caja no encontrada');
        if (!actor.isAdmin && session.AccountId !== actor.id)
            throw CustomError.forbidden('Solo podés dejar dinero de tu propia caja');
        if (session.ClosedAt) throw conflict('La caja ya está cerrada: el dinero se deja al cerrarla');

        return prisma.$transaction(async tx => {
            const s = await this.summarize(sessionId, tx);
            const available = expectedCashOf(Number(session.OpeningAmount), s.byMethod);
            if (round2(amount) > available)
                throw CustomError.badRequest(`No podés dejar más que el efectivo de la caja (${available.toFixed(2)})`);
            const row = await tx.cashLeftovers.create({
                data: { CashSessionId: sessionId, CreatedById: actor.id, Amount: round2(amount), Note: note ?? null },
            });
            await audit(tx, 'CASH_LEFTOVER', 'CashSession', sessionId, actor.id, { leftoverId: row.Id, amount: round2(amount), note: note ?? null });
            return row;
        });
    }
}
