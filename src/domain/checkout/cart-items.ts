import { CustomError } from '../../helpers/error/custom.error';

export interface CartItemInput {
    productId: string;
    quantity: number;
}

export const MAX_ITEMS_PER_ORDER = 50;
export const MAX_QTY_PER_ITEM = 999;

/**
 * Valida y normaliza el carrito recibido (entrada no confiable).
 * Une duplicados y descarta cualquier campo extra (por ejemplo precios del cliente).
 */
export function parseCartItems(raw: unknown): CartItemInput[] {
    if (!Array.isArray(raw) || raw.length === 0)
        throw CustomError.badRequest('El carrito está vacío');
    if (raw.length > MAX_ITEMS_PER_ORDER)
        throw CustomError.badRequest(`El carrito supera el máximo de ${MAX_ITEMS_PER_ORDER} productos`);

    const merged = new Map<string, number>();
    for (const item of raw) {
        const productId = typeof item?.productId === 'string' ? item.productId.trim() : '';
        const quantity = Number(item?.quantity);
        if (!productId || productId.length > 100)
            throw CustomError.badRequest('Producto inválido en el carrito');
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY_PER_ITEM)
            throw CustomError.badRequest('Cantidad inválida en el carrito');
        merged.set(productId, (merged.get(productId) ?? 0) + quantity);
    }
    return [...merged].map(([productId, quantity]) => ({ productId, quantity }));
}

/** Metadata de Stripe: máx. 500 caracteres por clave → se parte el carrito en trozos. */
const CHUNK = 450;

export function cartToMetadata(items: CartItemInput[]): Record<string, string> {
    const encoded = items.map(i => `${i.productId}:${i.quantity}`).join(';');
    const meta: Record<string, string> = {};
    for (let i = 0, n = 0; i < encoded.length; i += CHUNK, n++) {
        meta[`cart_${n}`] = encoded.slice(i, i + CHUNK);
    }
    return meta;
}

export function cartFromMetadata(meta: Record<string, string> | null | undefined): CartItemInput[] {
    if (!meta) return [];
    const keys = Object.keys(meta).filter(k => /^cart_\d+$/.test(k))
        .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)));
    const encoded = keys.map(k => meta[k]).join('');
    if (!encoded) return [];
    return parseCartItems(encoded.split(';').map(pair => {
        const idx = pair.lastIndexOf(':');
        return { productId: pair.slice(0, idx), quantity: Number(pair.slice(idx + 1)) };
    }));
}
