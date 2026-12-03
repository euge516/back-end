import { PrismaClient } from '@prisma/client';
import { bcryptAdapter } from '../config/bcrypt.adapter';
import { ROLES, RoleCode } from '../config/roles';
import { defaultSelectionsForRole, replaceAccountMenus } from '../domain/menu-access/menu-access';

export const SEED_PASSWORD = process.env.SEED_PASSWORD || 'Panda#2025';

/** Un usuario de prueba por rol. Credenciales: ver README (usuario / SEED_PASSWORD). */
export const TEST_USERS: { role: RoleCode; userName: string; email: string; first: string; last: string; phone: string }[] = [
    { role: ROLES.COMPRADOR, userName: 'comprador', email: 'comprador@panda.test', first: 'Carla', last: 'Compradora', phone: '+5491100000001' },
    { role: ROLES.EMPLEADO, userName: 'empleado', email: 'empleado@panda.test', first: 'Esteban', last: 'Empleado', phone: '+5491100000002' },
    { role: ROLES.ADMIN, userName: 'admin', email: 'admin@panda.test', first: 'Adriana', last: 'Admin', phone: '+5491100000003' },
    { role: ROLES.SUPER_ADMIN, userName: 'superadmin', email: 'superadmin@panda.test', first: 'Sergio', last: 'Super', phone: '+5491100000004' },
];

/**
 * Users → Accounts (vinculadas a su Role) → menús por defecto del rol.
 * Idempotente: User por Email, Account por UserName. La contraseña solo se hashea al CREAR
 * la cuenta (re-ejecutar el seed no pisa una contraseña cambiada).
 */
export async function seedUsersAndAccounts(prisma: PrismaClient) {
    if (process.env.NODE_ENV === 'production' && process.env.SEED_TEST_USERS !== 'true') {
        console.log('  ⚠ usuarios de prueba omitidos en producción (SEED_TEST_USERS=true para forzar)');
        return;
    }

    const passwordHash = bcryptAdapter.has(SEED_PASSWORD);

    for (const u of TEST_USERS) {
        const role = await prisma.roles.findUniqueOrThrow({ where: { Name: u.role } });

        await prisma.$transaction(async tx => {
            const user = await tx.users.upsert({
                where: { Email: u.email },
                update: { FirstName: u.first, LastName: u.last, PhoneNumber: u.phone, State: 1 },
                create: { Email: u.email, FirstName: u.first, LastName: u.last, PhoneNumber: u.phone, CreatedDate: new Date() },
            });

            if (!(await tx.addresses.findFirst({ where: { UserId: user.Id } })))
                await tx.addresses.create({
                    data: {
                        UserId: user.Id, Country: 'Argentina', Province: 'Santa Fe', Location: 'Rosario',
                        Street: 'Av. Pellegrini', Number: '1234', Between: 'Entre Dorrego y Rioja', CreatedDate: new Date(),
                    },
                });

            const account = await tx.accounts.upsert({
                where: { UserName: u.userName },
                update: { RoleId: role.Id, UserId: user.Id, EmailValidated: true, State: 1 },
                create: {
                    UserName: u.userName, UserPass: passwordHash, UserId: user.Id, RoleId: role.Id,
                    EmailValidated: true, CreatedDate: new Date(),
                },
            });

            // Menú asignado en BD (no hardcodeado en el front): los defaults de su rol.
            await replaceAccountMenus(tx, account.Id, await defaultSelectionsForRole(tx, u.role));
        });
    }
    console.log(`  ✓ users + accounts + menús: ${TEST_USERS.map(u => u.userName).join(', ')}`);
}
