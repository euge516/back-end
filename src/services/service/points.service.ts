import { Prisma } from '@prisma/client';
import { prisma } from '../../data';

/** Saldo = suma de movimientos vigentes (EARN suma, REDEEM resta); los vencidos no cuentan. */
export async function pointsBalance(accountId: string, db: Pick<typeof prisma, 'points'> = prisma) {
    const rows = await db.points.findMany({
        where: { AccountId: accountId, state: 1, OR: [{ Kind: 'REDEEM' }, { ExpiredDatePoint: { gt: new Date() } }] },
        orderBy: { createdAt: 'desc' },
    });
    const balance = rows.reduce((a, p) => a + Number(p.Point), 0);
    return { balance: Math.max(0, balance), rows };
}

/** Bloquea la fila de la cuenta: dos canjes simultáneos no pueden gastar el mismo saldo. */
export const lockAccount = (tx: Prisma.TransactionClient, accountId: string) =>
    tx.$queryRaw`SELECT Id FROM Accounts WHERE Id = ${accountId} FOR UPDATE`;
