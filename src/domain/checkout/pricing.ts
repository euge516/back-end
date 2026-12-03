/**
 * Cálculo de totales. Aritmética en CENTAVOS (enteros) para evitar errores de
 * punto flotante. El servidor es la única fuente de verdad; el front replica
 * esta fórmula solo para mostrar una vista previa.
 */
export interface PricingConfig {
    /** 0.21 = 21 % */
    taxRate: number;
    /** Envío fijo en unidades mayores (ej. pesos). */
    shippingFlat: number;
    /** Subtotal (unidades mayores) desde el cual el envío es gratis. */
    freeShippingThreshold: number;
}

export interface PricedLine {
    unitPrice: number; // unidades mayores
    quantity: number;
}

export interface Totals {
    subtotalCents: number;
    taxCents: number;
    shippingCents: number;
    /** Descuento aplicado sobre el subtotal (antes de IVA). */
    discountCents: number;
    totalCents: number;
}

export const toCents = (amount: number): number => Math.round(amount * 100);
export const fromCents = (cents: number): number => cents / 100;

export function computeTotals(
    lines: PricedLine[],
    cfg: PricingConfig,
    options: { shippingApplies: boolean; discountPercent?: number } = { shippingApplies: true },
): Totals {
    const subtotalCents = lines.reduce((acc, l) => acc + toCents(l.unitPrice) * l.quantity, 0);
    const pct = Math.min(100, Math.max(0, options.discountPercent ?? 0));
    const discountCents = Math.round(subtotalCents * pct / 100);
    const taxCents = Math.round((subtotalCents - discountCents) * cfg.taxRate);
    const freeShipping = subtotalCents >= toCents(cfg.freeShippingThreshold);
    const shippingCents = options.shippingApplies && subtotalCents > 0 && !freeShipping
        ? toCents(cfg.shippingFlat)
        : 0;

    return {
        subtotalCents, taxCents, shippingCents, discountCents,
        totalCents: subtotalCents - discountCents + taxCents + shippingCents,
    };
}
