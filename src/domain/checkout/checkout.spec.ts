import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals } from './pricing';
import { generateTrackingCode, TRACKING_CODE_REGEX } from './tracking-code';
import { cartFromMetadata, cartToMetadata, parseCartItems } from './cart-items';
import { requireRole } from '../../Middlewares/require-role';

const cfg = { taxRate: 0.21, shippingFlat: 1500, freeShippingThreshold: 50000 };

test('totales: subtotal + IVA + envío en centavos exactos', () => {
    const t = computeTotals([{ unitPrice: 100.1, quantity: 3 }], cfg);
    assert.equal(t.subtotalCents, 30030);
    assert.equal(t.taxCents, 6306);          // 30030 * 0.21 = 6306.3 → 6306
    assert.equal(t.shippingCents, 150000);
    assert.equal(t.totalCents, 30030 + 6306 + 150000);
});

test('totales: envío gratis al superar el umbral', () => {
    const t = computeTotals([{ unitPrice: 25000, quantity: 2 }], cfg);
    assert.equal(t.shippingCents, 0);
});

test('totales: sin envío en venta de mostrador y carrito vacío = 0', () => {
    assert.equal(computeTotals([{ unitPrice: 10, quantity: 1 }], cfg, { shippingApplies: false }).shippingCents, 0);
    assert.equal(computeTotals([], cfg).totalCents, 0);
});

test('código de seguimiento: formato y unicidad razonable', () => {
    const codes = new Set(Array.from({ length: 500 }, () => generateTrackingCode()));
    assert.equal(codes.size, 500);
    for (const c of codes) assert.match(c, TRACKING_CODE_REGEX);
});

test('carrito: une duplicados e ignora precios enviados por el cliente', () => {
    const items = parseCartItems([
        { productId: 'a', quantity: 1, price: 0.01 },
        { productId: 'a', quantity: 2 },
        { productId: 'b', quantity: 5 },
    ]);
    assert.deepEqual(items, [{ productId: 'a', quantity: 3 }, { productId: 'b', quantity: 5 }]);
});

test('carrito: rechaza vacío, cantidades inválidas y productos sin id', () => {
    assert.throws(() => parseCartItems([]));
    assert.throws(() => parseCartItems([{ productId: 'a', quantity: 0 }]));
    assert.throws(() => parseCartItems([{ productId: 'a', quantity: 1.5 }]));
    assert.throws(() => parseCartItems([{ productId: 'a', quantity: -2 }]));
    assert.throws(() => parseCartItems([{ productId: '', quantity: 1 }]));
});

test('metadata de Stripe: ida y vuelta con carritos grandes (varias claves)', () => {
    const items = Array.from({ length: 40 }, (_, i) => ({
        productId: `3f2c9c1e-aaaa-bbbb-cccc-${String(i).padStart(12, '0')}`, quantity: i + 1,
    }));
    const meta = cartToMetadata(items);
    assert.ok(Object.keys(meta).length > 1);
    for (const v of Object.values(meta)) assert.ok(v.length <= 500);
    assert.deepEqual(cartFromMetadata(meta), items);
});

const run = (role: string | undefined, allowed: string[]) => {
    let status = 0; let nexted = false;
    const res: any = { status(c: number) { status = c; return this; }, json() { return this; } };
    requireRole(...allowed)({ userlogin: role ? { Role: { Name: role } } : undefined } as any, res, () => { nexted = true; });
    return { status, nexted };
};

test('requireRole: permite el rol correcto', () => {
    assert.deepEqual(run('Empleado', ['Empleado', 'Admin']), { status: 0, nexted: true });
});
test('requireRole: un cliente no puede usar el POS (403)', () => {
    assert.deepEqual(run('Usuario', ['Empleado', 'Admin']), { status: 403, nexted: false });
});
test('requireRole: sin sesión → 401', () => {
    assert.deepEqual(run(undefined, ['Admin']), { status: 401, nexted: false });
});
