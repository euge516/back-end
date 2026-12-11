import test from 'node:test';
import assert from 'node:assert/strict';
import { addDaysKey, buildRange, isDateKey, localDateKey, localHour, previousRange, startOfLocalDay } from './business-time';

const TZ = 'America/Argentina/Buenos_Aires';   // UTC-3, sin horario de verano

test('el día local arranca a las 03:00 UTC en Buenos Aires', () => {
    assert.equal(startOfLocalDay('2026-12-10', TZ).toISOString(), '2026-12-10T03:00:00.000Z');
});

test('una venta a las 01:30 UTC pertenece al día local anterior y a la hora 22', () => {
    const d = new Date('2026-12-10T01:30:00Z');
    assert.equal(localDateKey(d, TZ), '2026-12-09');
    assert.equal(localHour(d, TZ), 22);
});

test('buildRange: sin parámetros es un solo día de 24 h; inválidos caen a hoy', () => {
    const r = buildRange(undefined, undefined, TZ);
    assert.equal(r.days, 1);
    assert.equal(r.to.getTime() - r.from.getTime(), 86_400_000);
    assert.equal(buildRange('basura', 'x', TZ).days, 1);
});

test('buildRange acepta rango invertido y previousRange tiene la misma longitud', () => {
    const r = buildRange('2026-12-10', '2026-12-08', TZ);
    assert.deepEqual([r.fromKey, r.toKey, r.days], ['2026-12-08', '2026-12-10', 3]);
    const p = previousRange(r, TZ);
    assert.deepEqual([p.fromKey, p.toKey, p.days], ['2026-12-05', '2026-12-07', 3]);
});

test('addDaysKey cruza meses y años; isDateKey valida formato', () => {
    assert.equal(addDaysKey('2026-12-31', 1), '2027-01-01');
    assert.equal(addDaysKey('2026-03-01', -1), '2026-02-28');
    assert.ok(isDateKey('2026-12-10'));
    assert.ok(!isDateKey('10/12/2026'));
});
