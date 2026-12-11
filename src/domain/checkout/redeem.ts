/**
 * Puntos que se pueden canjear en una compra online: el saldo, sin bajar lo que se cobra con
 * tarjeta del mínimo que acepta Stripe (un pago de $0 no existe). Nunca negativo.
 */
export function maxRedeemPoints(balance: number, total: number, minCharge: number, pointValue: number): number {
    if (pointValue <= 0) return 0;
    return Math.max(0, Math.min(balance, Math.floor((total - minCharge) / pointValue)));
}
