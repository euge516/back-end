/** Estados de preparación de un pedido online, en orden. */
export const ORDER_STATUSES = ['PENDIENTE', 'EN_PREPARACION', 'EN_CAMINO', 'FINALIZADO'] as const;
export type OrderStatus = typeof ORDER_STATUSES[number];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
    PENDIENTE: 'Pendiente',
    EN_PREPARACION: 'En preparación',
    EN_CAMINO: 'En camino',
    FINALIZADO: 'Finalizado',
};

export const isOrderStatus = (v: unknown): v is OrderStatus =>
    typeof v === 'string' && (ORDER_STATUSES as readonly string[]).includes(v);

/**
 * El pedido solo avanza (un empleado no puede "des-entregar" un pedido).
 * `allowRollback` (admins) permite corregir un error volviendo a un estado anterior.
 */
export function canTransition(from: OrderStatus, to: OrderStatus, allowRollback = false): boolean {
    if (from === to) return false;
    const delta = ORDER_STATUSES.indexOf(to) - ORDER_STATUSES.indexOf(from);
    return delta > 0 || allowRollback;
}
