import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransition, isOrderStatus, ORDER_STATUSES } from './status';
import { computeTotals } from '../checkout/pricing';

const cfg = { taxRate: 0.21, shippingFlat: 1500, freeShippingThreshold: 50000 };

test('el pedido solo avanza en el orden definido', () => {
    assert.deepEqual([...ORDER_STATUSES], ['PENDIENTE', 'EN_PREPARACION', 'EN_CAMINO', 'FINALIZADO']);
    assert.equal(canTransition('PENDIENTE', 'EN_PREPARACION'), true);
    assert.equal(canTransition('PENDIENTE', 'FINALIZADO'), true);
    assert.equal(canTransition('EN_CAMINO', 'PENDIENTE'), false);
    assert.equal(canTransition('EN_CAMINO', 'EN_CAMINO'), false);
});

test('un admin puede retroceder para corregir un error', () => {
    assert.equal(canTransition('FINALIZADO', 'EN_CAMINO', true), true);
    assert.equal(canTransition('FINALIZADO', 'FINALIZADO', true), false);
});

test('isOrderStatus rechaza valores desconocidos', () => {
    assert.equal(isOrderStatus('EN_CAMINO'), true);
    assert.equal(isOrderStatus('ENTREGADO'), false);
    assert.equal(isOrderStatus(undefined), false);
});

test('descuento: se aplica al subtotal ANTES del IVA', () => {
    const t = computeTotals([{ unitPrice: 1000, quantity: 2 }], cfg, { shippingApplies: false, discountPercent: 10 });
    assert.equal(t.subtotalCents, 200000);
    assert.equal(t.discountCents, 20000);
    assert.equal(t.taxCents, 37800);          // 21 % de 1800,00
    assert.equal(t.totalCents, 217800);       // 2000 - 200 + 378
});

test('descuento: sin descuento no cambia el total y se acota a 0–100 %', () => {
    const base = computeTotals([{ unitPrice: 100, quantity: 1 }], cfg, { shippingApplies: false });
    assert.equal(base.discountCents, 0);
    assert.equal(base.totalCents, 12100);
    const over = computeTotals([{ unitPrice: 100, quantity: 1 }], cfg, { shippingApplies: false, discountPercent: 500 });
    assert.equal(over.totalCents, 0);
    const neg = computeTotals([{ unitPrice: 100, quantity: 1 }], cfg, { shippingApplies: false, discountPercent: -5 });
    assert.equal(neg.totalCents, 12100);
});
