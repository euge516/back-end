import { PrismaClient } from '@prisma/client';

interface SeedMenu {
    name: string; description: string; url: string; position: number;
    subs?: { name: string; description: string; url: string }[];
}

const MENUS: SeedMenu[] = [
    { name: 'Inicio', description: 'Pagina principal', url: '/', position: 0 },
    { name: 'Dashboard', description: 'Panel de control del punto de venta', url: 'dashboard', position: 0 },
    {
        name: 'Categoria', description: 'Todos las categorias', url: 'category', position: 1, subs: [
            { name: 'Deportes', description: 'Todo relacionada al deporte', url: 'products/sport' },
            { name: 'Juguetes', description: 'Todo relacionada al juguete', url: 'products/game' },
            { name: 'Electrónica', description: 'Dpto de electronica', url: 'products/electronic' },
            { name: 'hogar', description: 'Todo relacionada con hogar', url: 'products/furniture' },
            { name: 'moda', description: 'Dpto de moda', url: 'products/mode' },
        ],
    },
    { name: 'Oferta', description: 'Para mostrar las ofertas', url: 'products/offer', position: 2 },
    { name: 'Beneficios', description: 'Para mostrar los Beneficios', url: 'products/benefit', position: 3 },
    { name: 'Nuestra Marca', description: 'Para mostrar nuestras marcas', url: 'products/brand', position: 4 },
    {
        name: 'ABM', description: 'Gestionar todos los ABM', url: ' ', position: 5, subs: [
            { name: 'ABM Productos', description: 'Todo relacionada al producto', url: 'products/ProductActions' },
            { name: 'ABM Usuarios', description: 'Todo relacionada al usuario', url: 'products/UserActions' },
            { name: 'ABM Categorias', description: 'Todo relacionada a las categorias', url: 'products/categoryactions' },
            { name: 'ABM tipo de pago', description: 'Todo relacionada con tipo de pago', url: 'products/paymenttypeactions' },
            { name: 'ABM Presentaciones', description: 'Todo relacionada con presentaciones', url: 'products/presentationactions' },
            { name: 'Proveedores', description: 'Todo relacionada con proveedores', url: 'products/supplierActions' },
            { name: 'ABM Lotes', description: 'Stock y precios por lote', url: 'products/lotactions' },
        ],
    },
    { name: 'Asignar menu', description: 'Para asignar menu a usuario', url: 'products/assignmenu', position: 6 },
    { name: 'Contacto', description: 'Para contactar', url: 'products/Contact', position: 7 },
    {
        name: 'Ventas', description: 'Ventas en mostrador (POS)', url: 'sales', position: 8, subs: [
            { name: 'Inicia Venta', description: 'Interfaz de venta', url: 'pos' },
            { name: 'Consulta Precios', description: 'Consultar precio y stock', url: 'pos/prices' },
            { name: 'Reimprimir Ticket', description: 'Tickets recientes', url: 'pos/tickets' },
            { name: 'Caja', description: 'Ventas del turno y cierre Z', url: 'pos/cash' },
        ],
    },
    { name: 'Pedidos online', description: 'Gestión de pedidos online', url: 'orders', position: 9 },
];

/** Menu / SubMenu: upsert por Name (único). Las asignaciones por cuenta se hacen en users.seed. */
export async function seedMenus(prisma: PrismaClient) {
    // Migración: el menú "Punto de venta" pasa a llamarse "Ventas" conservando el Id (y sus asignaciones).
    const legacy = await prisma.menues.findFirst({ where: { Name: 'Punto de venta' } });
    if (legacy && legacy.Name === 'Punto de venta')
        await prisma.menues.update({ where: { Id: legacy.Id }, data: { Name: 'Ventas', Url: 'sales' } });

    for (const m of MENUS) {
        const menu = await prisma.menues.upsert({
            where: { Name: m.name },
            update: { Description: m.description, Url: m.url, Position: m.position, HasSubMenu: !!m.subs, State: 1 },
            create: {
                Name: m.name, Description: m.description, Url: m.url, Position: m.position,
                HasSubMenu: !!m.subs, CreatedDate: new Date(),
            },
        });
        for (const s of m.subs ?? []) {
            await prisma.subMenues.upsert({
                where: { Name: s.name },
                update: { Description: s.description, Url: s.url, MenuId: menu.Id, State: 1 },
                create: { Name: s.name, Description: s.description, Url: s.url, MenuId: menu.Id, CreatedDate: new Date() },
            });
        }
    }
    // Quien ya tenía "Ventas" recibe sus submenús nuevos (idempotente).
    const ventas = await prisma.menues.findUnique({ where: { Name: 'Ventas' }, include: { SubMenu: true, AccountMenu: true } });
    for (const am of ventas?.AccountMenu ?? []) {
        for (const sub of ventas!.SubMenu) {
            const has = await prisma.accountMenuItem.findFirst({ where: { AccountMenuId: am.Id, SubMenuId: sub.Id } });
            if (!has) await prisma.accountMenuItem.create({ data: { AccountId: am.AccountId, SubMenuId: sub.Id, AccountMenuId: am.Id } });
        }
    }
    await migrateStaffInicioToDashboard(prisma);
    console.log(`  ✓ menús: ${MENUS.length} (con submenús)`);
}

/**
 * "Inicio" es el menú del e-commerce (landing). El personal interno (EMPLEADO / ADMIN) pasa a tener "Dashboard"
 * en su lugar; SUPER_ADMIN conserva ambos. Idempotente: se puede correr en cada seed.
 */
async function migrateStaffInicioToDashboard(prisma: PrismaClient) {
    const dashboard = await prisma.menues.findUnique({ where: { Name: 'Dashboard' } });
    const inicio = await prisma.menues.findUnique({ where: { Name: 'Inicio' } });
    if (!dashboard) return;
    const staff = await prisma.accounts.findMany({
        where: { State: 1, Role: { Name: { in: ['EMPLEADO', 'ADMIN', 'SUPER_ADMIN'] } } },
        include: { Role: true },
    });
    for (const acc of staff) {
        const has = await prisma.accountMenus.findFirst({ where: { AccountId: acc.Id, MenuId: dashboard.Id } });
        if (!has) await prisma.accountMenus.create({ data: { AccountId: acc.Id, MenuId: dashboard.Id, CreatedDate: new Date() } });
        if (inicio && acc.Role.Name !== 'SUPER_ADMIN')
            await prisma.accountMenus.deleteMany({ where: { AccountId: acc.Id, MenuId: inicio.Id } });
    }
}
