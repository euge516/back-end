/**
 * Seed idempotente — `npx prisma db seed`.
 * Orden: Role → Menús → Users → Accounts (+menús) → Categories → Subcategories →
 *        Presentations → Suppliers → Products → Lots.
 */
import { PrismaClient } from '@prisma/client';
import { seedRoles } from './roles.seed';
import { seedMenus } from './menus.seed';
import { seedUsersAndAccounts, SEED_PASSWORD, TEST_USERS } from './users.seed';
import { seedCatalog } from './catalog.seed';
import { seedProducts } from './products.seed';

const prisma = new PrismaClient();

async function main() {
    console.log('🌱 Seed Panda');
    await seedRoles(prisma);
    await seedMenus(prisma);              // antes de las cuentas: se les asignan sus menús
    await seedUsersAndAccounts(prisma);
    await seedCatalog(prisma);
    await seedProducts(prisma);

    console.log('\nUsuarios de prueba (contraseña común):', SEED_PASSWORD);
    for (const u of TEST_USERS) console.log(`  ${u.role.padEnd(12)} usuario: ${u.userName}`);
}

main()
    .catch(e => { console.error('❌ Seed fallido:', e); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
