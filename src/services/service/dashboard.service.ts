import { Prisma } from '@prisma/client';
import { prisma } from '../../data';
import { envs } from '../../config/envs';
import { DateRange, addDaysKey, buildRange, localDateKey, localHour, previousRange } from '../../utils/business-time';
import { expectedCashOf } from './cash.service';

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (d: Prisma.Decimal | number | bigint | null | undefined) => (d == null ? 0 : Number(d));

/** Alcance de los datos: un cajero solo ve lo suyo (POS); un admin ve todo. */
export interface Scope { accountId?: string; }

export type AlertLevel = 'critical' | 'warning' | 'info';
export interface DashboardAlert { level: AlertLevel; code: string; message: string; }

/** Dashboard: solo lecturas agregadas. Todas las fechas se calculan en la zona del negocio (BUSINESS_TZ). */
export class DashboardService {

    private salesWhere(r: DateRange, scope: Scope): Prisma.SalesWhereInput {
        return {
            State: 1, FinalizeSale: true, CreatedAt: { gte: r.from, lt: r.to },
            ...(scope.accountId ? { AccountId: scope.accountId, SaleType: 'POS' } : {}),
        };
    }

    private async salesTotals(r: DateRange, scope: Scope) {
        const a = await prisma.sales.aggregate({ where: this.salesWhere(r, scope), _sum: { Total: true }, _count: { _all: true } });
        const total = round2(num(a._sum.Total));
        const count = a._count._all;
        return { total, count, avgTicket: count ? round2(total / count) : 0 };
    }

    /** Tarjetas principales: ventas, tickets, ticket promedio (vs período anterior), métodos de pago, cajas, dinero dejado. */
    async summary(r: DateRange, scope: Scope) {
        const prev = previousRange(r);
        const [cur, before, methods, openCashes, pendingLeftover, leftoverToday] = await Promise.all([
            this.salesTotals(r, scope),
            this.salesTotals(prev, scope),
            this.paymentMethods(r, scope),
            prisma.cashSessions.count({ where: { ClosedAt: null, ...(scope.accountId ? { AccountId: scope.accountId } : {}) } }),
            prisma.cashLeftovers.findFirst({
                where: { ConsumedAt: null, session: { ClosedAt: { not: null } } },
                orderBy: { CreatedAt: 'desc' },
                include: { session: { select: { account: { select: { UserName: true } } } } },
            }),
            prisma.cashLeftovers.aggregate({
                where: { CreatedAt: { gte: r.from, lt: r.to }, ...(scope.accountId ? { session: { AccountId: scope.accountId } } : {}) },
                _sum: { Amount: true }, _count: { _all: true },
            }),
        ]);
        return {
            range: { from: r.fromKey, to: r.toKey, timeZone: envs.BUSINESS_TZ, currency: envs.CURRENCY.toUpperCase() },
            scope: scope.accountId ? 'own' : 'all',
            sales: cur,
            previous: { from: prev.fromKey, to: prev.toKey, ...before },
            byMethod: methods,
            openCashes,
            leftover: {
                pendingAmount: pendingLeftover ? num(pendingLeftover.Amount) : 0,
                pendingFrom: pendingLeftover?.session.account.UserName ?? null,
                registeredAmount: round2(num(leftoverToday._sum.Amount)),
                registeredCount: leftoverToday._count._all,
            },
        };
    }

    async paymentMethods(r: DateRange, scope: Scope) {
        const rows = await prisma.payDetails.groupBy({
            by: ['PaymentTypeId'],
            where: { state: 1, sale: this.salesWhere(r, scope) },
            _sum: { Amount: true }, _count: { _all: true },
        });
        return rows
            .map(x => ({ method: x.PaymentTypeId, amount: round2(num(x._sum.Amount)), count: x._count._all }))
            .sort((a, b) => b.amount - a.amount);
    }

    /** Ventas por hora local (24 baldes, con ceros) para detectar horas pico. */
    async hourly(r: DateRange, scope: Scope) {
        const sales = await prisma.sales.findMany({ where: this.salesWhere(r, scope), select: { CreatedAt: true, Total: true } });
        const buckets = Array.from({ length: 24 }, (_, hour) => ({ hour, total: 0, count: 0 }));
        for (const s of sales) {
            const b = buckets[localHour(s.CreatedAt)];
            b.total += num(s.Total);
            b.count += 1;
        }
        buckets.forEach(b => (b.total = round2(b.total)));
        const peak = buckets.reduce((m, b) => (b.total > m.total ? b : m), buckets[0]);
        return { hours: buckets, peakHour: peak.total > 0 ? peak.hour : null };
    }

    /** Últimos 7 días locales terminando en el fin del rango, con ceros en días sin ventas. */
    async last7(r: DateRange, scope: Scope) {
        const startKey = addDaysKey(r.toKey, -6);
        const range = buildRange(startKey, r.toKey);
        const sales = await prisma.sales.findMany({ where: this.salesWhere(range, scope), select: { CreatedAt: true, Total: true } });
        const byDay = new Map<string, { total: number; count: number }>();
        for (let i = 0; i < 7; i++) byDay.set(addDaysKey(startKey, i), { total: 0, count: 0 });
        for (const s of sales) {
            const d = byDay.get(localDateKey(s.CreatedAt));
            if (d) { d.total += num(s.Total); d.count += 1; }
        }
        return { days: [...byDay].map(([date, v]) => ({ date, total: round2(v.total), count: v.count })) };
    }

    async topProducts(r: DateRange, scope: Scope, limit = 5) {
        const rows = await prisma.saleDetails.groupBy({
            by: ['ProductId'],
            where: { State: 1, sale: this.salesWhere(r, scope) },
            _sum: { Quantity: true, Price: true },
            orderBy: { _sum: { Quantity: 'desc' } },
            take: limit,
        });
        const products = await prisma.products.findMany({ where: { Id: { in: rows.map(x => x.ProductId) } }, select: { Id: true, Name: true } });
        const names = new Map(products.map(p => [p.Id, p.Name]));
        return rows.map(x => ({ productId: x.ProductId, name: names.get(x.ProductId) ?? 'Producto eliminado', quantity: x._sum.Quantity ?? 0 }));
    }

    /** Productos activos cuyo stock total (suma de lotes) está en o por debajo del umbral. */
    async lowStock(limit = 20) {
        const rows = await prisma.lots.groupBy({
            by: ['ProductId'],
            where: { State: 1, Product: { State: 1 } },
            _sum: { stock: true },
            having: { stock: { _sum: { lte: envs.LOW_STOCK_THRESHOLD } } },
        });
        const sorted = rows.map(x => ({ productId: x.ProductId, stock: num(x._sum.stock) })).sort((a, b) => a.stock - b.stock);
        const top = sorted.slice(0, limit);
        const products = await prisma.products.findMany({ where: { Id: { in: top.map(x => x.productId) } }, select: { Id: true, Name: true } });
        const names = new Map(products.map(p => [p.Id, p.Name]));
        return {
            threshold: envs.LOW_STOCK_THRESHOLD, criticalThreshold: envs.CRITICAL_STOCK_THRESHOLD,
            total: sorted.length,
            criticalCount: sorted.filter(x => x.stock <= envs.CRITICAL_STOCK_THRESHOLD).length,
            items: top.map(x => ({
                ...x, name: names.get(x.productId) ?? '—',
                level: x.stock <= envs.CRITICAL_STOCK_THRESHOLD ? 'critical' : 'low',
            })),
        };
    }

    /** Cierres con diferencia (solo admin). */
    async differences(r: DateRange) {
        const rows = await prisma.cashSessions.findMany({
            where: { ClosedAt: { gte: r.from, lt: r.to }, Difference: { not: null }, NOT: { Difference: 0 } },
            include: { account: { select: { UserName: true } } },
            orderBy: { ClosedAt: 'desc' }, take: 50,
        });
        const items = rows.map(x => ({
            sessionId: x.Id, cashier: x.account.UserName, closedAt: x.ClosedAt, zNumber: x.ZNumber,
            expected: num(x.ExpectedCash), counted: num(x.ClosingAmount), difference: num(x.Difference), note: x.CloseNote,
        }));
        return { total: round2(items.reduce((a, i) => a + i.difference, 0)), count: items.length, items };
    }

    /** Cajas abiertas con lo necesario para decidir (y qué puede hacer quien consulta). */
    async openCashes(scope: Scope, viewer: { id: string; isAdmin: boolean }) {
        const sessions = await prisma.cashSessions.findMany({
            where: { ClosedAt: null, ...(scope.accountId ? { AccountId: scope.accountId } : {}) },
            include: {
                account: { select: { UserName: true, User: { select: { FirstName: true, LastName: true } } } },
                leftovers: { orderBy: { CreatedAt: 'desc' }, take: 1 },
            },
            orderBy: { OpenedAt: 'asc' },
        });
        const sales = sessions.length
            ? await prisma.sales.findMany({
                where: { OpenWorkTurnId: { in: sessions.map(s => s.Id) }, State: 1 },
                include: { PayDetail: true },
            })
            : [];
        return sessions.map(s => {
            const mine = sales.filter(x => x.OpenWorkTurnId === s.Id);
            const byMethod: Record<string, number> = {};
            for (const x of mine) for (const p of x.PayDetail) byMethod[p.PaymentTypeId] = round2((byMethod[p.PaymentTypeId] ?? 0) + num(p.Amount));
            const opening = num(s.OpeningAmount);
            const isOwner = s.AccountId === viewer.id;
            return {
                id: s.Id, cashier: s.account.UserName,
                cashierName: `${s.account.User.FirstName} ${s.account.User.LastName}`.trim(),
                openedAt: s.OpenedAt, openingAmount: opening,
                salesCount: mine.length, salesTotal: round2(mine.reduce((a, x) => a + num(x.Total), 0)),
                cashSales: byMethod['CASH'] ?? 0, byMethod,
                expectedCash: expectedCashOf(opening, byMethod),
                leftoverAmount: s.leftovers[0] ? num(s.leftovers[0].Amount) : 0,
                status: 'ABIERTA' as const,
                canClose: viewer.isAdmin || isOwner,
                canLeaveMoney: viewer.isAdmin || isOwner,
            };
        });
    }

    /** Dinero dejado, con filtro por rango y (admin) por cajero. */
    async leftovers(r: DateRange, scope: Scope, accountId?: string) {
        const rows = await prisma.cashLeftovers.findMany({
            where: {
                CreatedAt: { gte: r.from, lt: r.to },
                ...(scope.accountId || accountId ? { session: { AccountId: scope.accountId ?? accountId } } : {}),
            },
            include: { session: { select: { OpenedAt: true, ClosedAt: true, account: { select: { UserName: true } } } } },
            orderBy: { CreatedAt: 'desc' }, take: 200,
        });
        return rows.map(x => ({
            id: x.Id, cashSessionId: x.CashSessionId, cashier: x.session.account.UserName,
            amount: num(x.Amount), note: x.Note, createdAt: x.CreatedAt,
            sessionOpenedAt: x.session.OpenedAt, sessionClosed: !!x.session.ClosedAt,
            taken: !!x.ConsumedBySessionId, discarded: !!x.ConsumedAt && !x.ConsumedBySessionId,
        }));
    }

    /** Alertas operativas derivadas de lo anterior. */
    async alerts(r: DateRange, scope: Scope): Promise<DashboardAlert[]> {
        const alerts: DashboardAlert[] = [];
        const isAdmin = !scope.accountId;
        const [stock, open, diffs, today] = await Promise.all([
            this.lowStock(1),
            prisma.cashSessions.findMany({ where: { ClosedAt: null, ...(scope.accountId ? { AccountId: scope.accountId } : {}) }, select: { OpenedAt: true } }),
            isAdmin ? this.differences(r) : Promise.resolve(null),
            this.salesTotals(r, scope),
        ]);
        if (stock.criticalCount > 0)
            alerts.push({ level: 'critical', code: 'STOCK_CRITICAL', message: `${stock.criticalCount} producto(s) con stock crítico (≤ ${stock.criticalThreshold})` });
        else if (stock.total > 0)
            alerts.push({ level: 'warning', code: 'STOCK_LOW', message: `${stock.total} producto(s) con stock bajo (≤ ${stock.threshold})` });

        const stale = open.filter(s => Date.now() - s.OpenedAt.getTime() > 12 * 3_600_000).length;
        if (stale > 0)
            alerts.push({ level: 'warning', code: 'CASH_STALE', message: `${stale} caja(s) abierta(s) hace más de 12 horas` });

        if (diffs && diffs.count > 0)
            alerts.push({
                level: 'warning', code: 'CASH_DIFF',
                message: `${diffs.count} cierre(s) con diferencia en el período (neto ${diffs.total.toFixed(2)})`,
            });
        if (today.count === 0 && r.toKey === localDateKey(new Date()) && localHour(new Date()) >= 12)
            alerts.push({ level: 'info', code: 'NO_SALES', message: 'Todavía no hay ventas hoy' });
        return alerts;
    }

    /** Auditoría reciente (solo admin). */
    async audit(r: DateRange, limit = 100) {
        const rows = await prisma.auditLogs.findMany({
            where: { CreatedAt: { gte: r.from, lt: r.to } }, orderBy: { CreatedAt: 'desc' }, take: limit,
        });
        const actors = await prisma.accounts.findMany({ where: { Id: { in: [...new Set(rows.map(x => x.ActorAccountId))] } }, select: { Id: true, UserName: true } });
        const names = new Map(actors.map(a => [a.Id, a.UserName]));
        return rows.map(x => ({
            id: x.Id, action: x.Action, entityType: x.EntityType, entityId: x.EntityId,
            actor: names.get(x.ActorAccountId) ?? x.ActorAccountId, payload: x.Payload, createdAt: x.CreatedAt,
        }));
    }
}


