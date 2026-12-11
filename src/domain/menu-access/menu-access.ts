import { Prisma } from '@prisma/client';
import { RoleCode, ROLES } from '../../config/roles';
import { CustomError } from '../../helpers/error/custom.error';

export interface MenuSelection {
    menuId: string;
    /** Submenús asignados dentro de ese menú (vacío para menús sin submenús). */
    subMenuIds: string[];
}

/** Nombres de menú que recibe por defecto cada rol (los administra el seed; luego un admin los ajusta). */
export const PUBLIC_MENUS = ['Inicio', 'Categoria', 'Oferta', 'Beneficios', 'Nuestra Marca', 'Contacto'];
export const DASHBOARD_MENU = 'Dashboard';
export const POS_MENU = 'Ventas';
export const ORDERS_MENU = 'Pedidos online';
export const ADMIN_MENUS = ['ABM', 'Asignar menu'];

export const DEFAULT_MENUS_BY_ROLE: Record<RoleCode, string[]> = {
    [ROLES.COMPRADOR]: PUBLIC_MENUS,
    [ROLES.EMPLEADO]: [DASHBOARD_MENU, POS_MENU, ORDERS_MENU],
    [ROLES.ADMIN]: [DASHBOARD_MENU, POS_MENU, ORDERS_MENU, ...ADMIN_MENUS],
    [ROLES.SUPER_ADMIN]: [...PUBLIC_MENUS, DASHBOARD_MENU, POS_MENU, ORDERS_MENU, ...ADMIN_MENUS],
};

type Tx = Prisma.TransactionClient;

/** Selección por defecto de un rol: cada menú por nombre con todos sus submenús activos. */
export async function defaultSelectionsForRole(tx: Tx, role: RoleCode): Promise<MenuSelection[]> {
    const menus = await tx.menues.findMany({
        where: { State: 1, Name: { in: DEFAULT_MENUS_BY_ROLE[role] } },
        include: { SubMenu: { where: { State: 1 } } },
    });
    return menus.map(m => ({ menuId: m.Id, subMenuIds: m.SubMenu.map(s => s.Id) }));
}

/**
 * Valida que cada menú/submenú exista, esté activo y que cada submenú pertenezca a su menú.
 * Lanza 400 con el detalle si algo no cuadra (nunca confiar en ids del cliente).
 */
export async function validateSelections(tx: Tx, selections: MenuSelection[]): Promise<void> {
    const menuIds = [...new Set(selections.map(s => s.menuId))];
    if (menuIds.length !== selections.length) throw CustomError.badRequest('Menú repetido en la asignación');

    const menus = await tx.menues.findMany({
        where: { Id: { in: menuIds }, State: 1 },
        include: { SubMenu: { where: { State: 1 }, select: { Id: true } } },
    });
    const byId = new Map(menus.map(m => [m.Id, new Set(m.SubMenu.map(s => s.Id))]));

    for (const sel of selections) {
        const validSubs = byId.get(sel.menuId);
        if (!validSubs) throw CustomError.badRequest(`Menú inexistente o inactivo: ${sel.menuId}`);
        for (const subId of sel.subMenuIds)
            if (!validSubs.has(subId))
                throw CustomError.badRequest(`El submenú ${subId} no pertenece al menú ${sel.menuId}`);
    }
}

/** Reemplaza TODA la asignación de menús de una cuenta (dentro de la transacción recibida). */
export async function replaceAccountMenus(tx: Tx, accountId: string, selections: MenuSelection[]): Promise<void> {
    await validateSelections(tx, selections);

    await tx.accountMenuItem.deleteMany({ where: { AccountId: accountId } });
    await tx.accountMenus.deleteMany({ where: { AccountId: accountId } });

    for (const sel of selections) {
        const accountMenu = await tx.accountMenus.create({
            data: { AccountId: accountId, MenuId: sel.menuId, CreatedDate: new Date() },
        });
        if (sel.subMenuIds.length)
            await tx.accountMenuItem.createMany({
                data: sel.subMenuIds.map(subId => ({
                    AccountId: accountId, AccountMenuId: accountMenu.Id, SubMenuId: subId,
                })),
            });
    }
}

export interface MenuNode {
    Id: string;
    Name: string;
    Url: string;
    Position: number;
    Description: string;
    HasSubMenu: boolean;
    SubMenu: { Id: string; Name: string; Url: string; Description: string }[];
}

/** Árbol de menús realmente asignados a la cuenta (menú → submenús asignados), ordenado por Position. */
export async function menuTreeForAccount(tx: Tx | typeof import('../../data').prisma, accountId: string): Promise<MenuNode[]> {
    const assigned = await (tx as Tx).accountMenus.findMany({
        where: { AccountId: accountId, State: 1, Menu: { State: 1 } },
        include: { Menu: true, accountMenuItem: { include: { subMenue: true } } },
    });

    return assigned
        .map(a => ({
            Id: a.Menu.Id,
            Name: a.Menu.Name,
            Url: a.Menu.Url,
            Position: a.Menu.Position,
            Description: a.Menu.Description,
            HasSubMenu: a.Menu.HasSubMenu,
            SubMenu: a.accountMenuItem
                .filter(i => i.subMenue.State === 1)
                .map(i => ({ Id: i.subMenue.Id, Name: i.subMenue.Name, Url: i.subMenue.Url, Description: i.subMenue.Description })),
        }))
        // Un menú con submenús pero sin ninguno asignado no aporta nada al sidebar.
        .filter(n => !n.HasSubMenu || n.SubMenu.length > 0)
        .sort((x, y) => x.Position - y.Position);
}

/** Menú público (sin sesión): los mismos ítems que ve un COMPRADOR, sin depender de una cuenta. */
export async function publicMenuTree(tx: Tx | typeof import('../../data').prisma): Promise<MenuNode[]> {
    const menus = await (tx as Tx).menues.findMany({
        where: { Name: { in: PUBLIC_MENUS }, State: 1 },
        include: { SubMenu: { where: { State: 1 } } },
    });
    return menus
        .map(m => ({
            Id: m.Id, Name: m.Name, Url: m.Url, Position: m.Position, Description: m.Description, HasSubMenu: m.HasSubMenu,
            SubMenu: m.SubMenu.map(s => ({ Id: s.Id, Name: s.Name, Url: s.Url, Description: s.Description })),
        }))
        .sort((x, y) => x.Position - y.Position);
}
