/**
 * Códigos de rol (tabla Roles.Name). Única fuente de verdad en el backend:
 * seed, registro, middlewares de autorización y asignación de menús.
 */
export const ROLES = {
    COMPRADOR: 'COMPRADOR',     // e-commerce: solo compra
    EMPLEADO: 'EMPLEADO',       // vendedor / POS
    ADMIN: 'ADMIN',
    SUPER_ADMIN: 'SUPER_ADMIN',
} as const;

export type RoleCode = typeof ROLES[keyof typeof ROLES];

export const ROLE_DESCRIPTIONS: Record<RoleCode, string> = {
    COMPRADOR: 'Cliente del e-commerce: solo puede comprar',
    EMPLEADO: 'Vendedor: opera el punto de venta (POS)',
    ADMIN: 'Administrador del sistema',
    SUPER_ADMIN: 'Super administrador con acceso total',
};

export const STAFF_ROLES: RoleCode[] = [ROLES.EMPLEADO, ROLES.ADMIN, ROLES.SUPER_ADMIN];
export const ADMIN_ROLES: RoleCode[] = [ROLES.ADMIN, ROLES.SUPER_ADMIN];
export const ONLINE_BUYER_ROLES: RoleCode[] = [ROLES.COMPRADOR, ROLES.ADMIN, ROLES.SUPER_ADMIN];

/** Nombres anteriores del seed viejo → código actual (migración idempotente en el seed). */
export const LEGACY_ROLE_NAMES: Record<string, RoleCode> = {
    Usuario: ROLES.COMPRADOR,
    Empleado: ROLES.EMPLEADO,
    Admin: ROLES.ADMIN,
};
