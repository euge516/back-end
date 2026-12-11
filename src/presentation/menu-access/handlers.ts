import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../data';
import { ROLES } from '../../config/roles';
import { CustomError } from '../../helpers/error/custom.error';
import { menuTreeForAccount, publicMenuTree, replaceAccountMenus } from '../../domain/menu-access/menu-access';

const assignSchema = z.object({
    menus: z.array(z.object({
        menuId: z.string().min(1).max(100),
        subMenuIds: z.array(z.string().min(1).max(100)).max(200).default([]),
    })).max(100),
}).strict();

const run = (fn: (req: Request) => Promise<unknown>) => (req: Request, res: Response) =>
    fn(req).then(body => res.json(body)).catch(error => {
        if (error instanceof CustomError) return res.status(error.statusCode).json({ message: error.message });
        console.error('[menu-access]', error?.message ?? error);
        res.status(500).json({ message: 'Error inesperado al procesar los menús' });
    });

/** GET /menus/public → menú de la tienda para visitantes (sin sesión). */
export const getPublicMenus = run(async () => ({ menus: await publicMenuTree(prisma) }));

/** GET /menus/me → árbol de menús asignados a la cuenta autenticada. */
export const getMyMenus = run(async req => {
    const account = (req as any).userlogin;
    return { role: account.Role?.Name, menus: await menuTreeForAccount(prisma, account.Id) };
});

/** Cuentas activas del usuario + validación de que el actor puede gestionarlas. */
async function manageableAccounts(req: Request) {
    const actorRole: string = (req as any).userlogin.Role?.Name;
    const user = await prisma.users.findUnique({
        where: { Id: req.params.id },
        include: { Accounts: { where: { State: 1 }, include: { Role: true } } },
    });
    if (!user || user.Accounts.length === 0) throw CustomError.notFound('Usuario no encontrado');

    // Un ADMIN no puede tocar a otros ADMIN ni a SUPER_ADMIN (evita escalada lateral).
    if (actorRole !== ROLES.SUPER_ADMIN &&
        user.Accounts.some(a => a.Role.Name === ROLES.ADMIN || a.Role.Name === ROLES.SUPER_ADMIN))
        throw CustomError.forbidden('Solo un SUPER_ADMIN puede gestionar los menús de un administrador');
    return user.Accounts;
}

/** GET /users/:id/menus → asignación actual (para precargar la pantalla de asignación). */
export const getUserMenus = run(async req => {
    const accounts = await manageableAccounts(req);
    return { userId: req.params.id, role: accounts[0].Role.Name, menus: await menuTreeForAccount(prisma, accounts[0].Id) };
});

/** PUT /users/:id/menus  body: { menus: [{ menuId, subMenuIds: [] }] } → reemplaza la asignación. */
export const putUserMenus = run(async req => {
    const parsed = assignSchema.safeParse(req.body);
    if (!parsed.success)
        throw CustomError.badRequest(parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; '));

    const accounts = await manageableAccounts(req);
    await prisma.$transaction(async tx => {
        for (const account of accounts) await replaceAccountMenus(tx, account.Id, parsed.data.menus);
    });
    return { userId: req.params.id, menus: await menuTreeForAccount(prisma, accounts[0].Id) };
});
