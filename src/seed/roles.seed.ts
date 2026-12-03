import { PrismaClient } from '@prisma/client';
import { LEGACY_ROLE_NAMES, ROLES, ROLE_DESCRIPTIONS, RoleCode } from '../config/roles';

/** Roles: Role(COMPRADOR, EMPLEADO, ADMIN, SUPER_ADMIN). Idempotente (upsert por Name único). */
export async function seedRoles(prisma: PrismaClient) {
    // Migración de bases creadas con el seed viejo: Usuario/Empleado/Admin → códigos nuevos,
    // conservando el Id para no romper las cuentas existentes.
    for (const [legacy, code] of Object.entries(LEGACY_ROLE_NAMES)) {
        const old = await prisma.roles.findUnique({ where: { Name: legacy } });
        const already = await prisma.roles.findUnique({ where: { Name: code } });
        if (old && !already) await prisma.roles.update({ where: { Id: old.Id }, data: { Name: code } });
    }

    for (const code of Object.values(ROLES) as RoleCode[]) {
        // MySQL compara Name sin distinguir mayúsculas: 'Admin' y 'ADMIN' son el mismo registro para
        // el upsert. El backend compara exacto, así que se normaliza el nombre al código canónico.
        const existing = await prisma.roles.findFirst({ where: { Name: code } });
        if (existing && existing.Name !== code)
            await prisma.roles.update({ where: { Id: existing.Id }, data: { Name: code } });

        await prisma.roles.upsert({
            where: { Name: code },
            update: { Description: ROLE_DESCRIPTIONS[code], State: 1 },
            create: { Name: code, Description: ROLE_DESCRIPTIONS[code], CreatedDate: new Date() },
        });
    }
    console.log(`  ✓ roles: ${Object.values(ROLES).join(', ')}`);
}
