import test from 'node:test';
import assert from 'node:assert/strict';
import { maxRedeemPoints } from './redeem';

test('el saldo manda si alcanza para dejar el cobro mínimo', () => {
    assert.equal(maxRedeemPoints(500, 16625, 1500, 1), 500);
});
test('no deja el cobro con tarjeta por debajo del mínimo', () => {
    assert.equal(maxRedeemPoints(99999, 16625, 1500, 1), 15125);   // paga justo el mínimo
});
test('si el total no supera el mínimo, no se puede canjear nada', () => {
    assert.equal(maxRedeemPoints(500, 1500, 1500, 1), 0);
    assert.equal(maxRedeemPoints(500, 900, 1500, 1), 0);
});
test('respeta el valor del punto y redondea hacia abajo', () => {
    assert.equal(maxRedeemPoints(99999, 10000, 1500, 2), 4250);
    assert.equal(maxRedeemPoints(99999, 10001, 1500, 2), 4250);
});
test('saldo cero o valor de punto inválido → 0', () => {
    assert.equal(maxRedeemPoints(0, 16625, 1500, 1), 0);
    assert.equal(maxRedeemPoints(500, 16625, 1500, 0), 0);
});
