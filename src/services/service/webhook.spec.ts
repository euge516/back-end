import test from 'node:test';
import assert from 'node:assert/strict';

// Las envs se leen al importar: fijar ANTES de cargar el servicio.
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_dummy';
process.env.STRIPE_PUBLIC_KEY = process.env.STRIPE_PUBLIC_KEY || 'pk_test_dummy';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { CheckoutService } = require('./checkout.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Stripe = require('stripe');

const stripe = new Stripe('sk_test_dummy');
const service = new CheckoutService();

const signed = (payload: object, secret = 'whsec_test_secret') => {
    const body = JSON.stringify(payload);
    const header = stripe.webhooks.generateTestHeaderString({ payload: body, secret });
    return { body: Buffer.from(body), header };
};

const event = (type: string, object: object) => ({
    id: 'evt_test', object: 'event', type, data: { object },
});

test('webhook: rechaza si no hay cabecera de firma', async () => {
    const { body } = signed(event('payment_intent.succeeded', {}));
    await assert.rejects(() => service.handleWebhook(body, undefined), /firma/i);
});

test('webhook: rechaza una firma hecha con otro secreto', async () => {
    const { body, header } = signed(event('payment_intent.succeeded', {}), 'whsec_otro');
    await assert.rejects(() => service.handleWebhook(body, header), /inválida/i);
});

test('webhook: rechaza si el body fue alterado después de firmar', async () => {
    const { body, header } = signed(event('payment_intent.succeeded', { id: 'pi_1' }));
    const tampered = Buffer.from(body.toString().replace('pi_1', 'pi_2'));
    await assert.rejects(() => service.handleWebhook(tampered, header), /inválida/i);
});

test('webhook: ignora eventos que no maneja', async () => {
    const { body, header } = signed(event('charge.refunded', { id: 'ch_1' }));
    assert.equal(await service.handleWebhook(body, header), 'ignored');
});

test('webhook: ignora pagos ajenos al checkout (sin accountId en metadata)', async () => {
    const { body, header } = signed(event('payment_intent.succeeded', { id: 'pi_ajeno', metadata: {} }));
    assert.equal(await service.handleWebhook(body, header), 'ignored');
});

test('webhook: pago fallido solo se registra', async () => {
    const { body, header } = signed(event('payment_intent.payment_failed', {
        id: 'pi_fail', last_payment_error: { code: 'card_declined' },
    }));
    assert.equal(await service.handleWebhook(body, header), 'ignored');
});

// ---- Ramas que crean la orden (stubs de Stripe/BD: sin red ni MySQL) ----
const succeededEvent = (id = 'pi_ok') => signed(event('payment_intent.succeeded', {
    id, status: 'succeeded', amount_received: 1000,
    metadata: { accountId: 'acc1', cart_0: 'prod1:1' },
}));

const stubs = (over: { existing?: any; quoteTotal?: number; finalizeThrows?: Error } = {}) => {
    const calls = { refunds: 0, finalize: 0, created: false };
    const s: any = new CheckoutService();
    s.orders = {
        findByPaymentIntent: async () => (calls.created ? { AccountId: 'acc1' } : over.existing ?? null),
        quote: async () => ({ lines: [], totals: { totalCents: over.quoteTotal ?? 1000 } }),
        finalize: async () => {
            calls.finalize++;
            if (over.finalizeThrows) throw over.finalizeThrows;
            return { created: true, sale: { TrackingCode: 'PND-TEST2345', Total: 10 } };
        },
    };
    s.stripe = { ...s.stripe, webhooks: stripe.webhooks, refunds: { create: async () => { calls.refunds++; } } };
    s.sendConfirmationEmail = async () => {};
    return { s, calls };
};

const withAccount = (s: any) => {
    const { prisma } = require('../../data');
    prisma.accounts.findUnique = async () => ({ User: { Email: 'a@b.c', FirstName: 'Ana' } });
};

test('webhook: orden ya existente → already, sin tocar nada', async () => {
    const { s, calls } = stubs({ existing: { AccountId: 'acc1' } });
    const { body, header } = succeededEvent();
    assert.equal(await s.handleWebhook(body, header), 'already');
    assert.equal(calls.finalize, 0);
});

test('webhook: pago nuestro sin orden → fulfilled (crea la orden una vez)', async () => {
    const { s, calls } = stubs();
    withAccount(s);
    const { body, header } = succeededEvent();
    assert.equal(await s.handleWebhook(body, header), 'fulfilled');
    assert.equal(calls.finalize, 1);
    assert.equal(calls.refunds, 0);
});

test('webhook: precio cambió → rejected + reembolso, y responde (no lanza) para que Stripe no reintente', async () => {
    const { s, calls } = stubs({ quoteTotal: 9999 });
    withAccount(s);
    const { body, header } = succeededEvent();
    assert.equal(await s.handleWebhook(body, header), 'rejected');
    assert.equal(calls.refunds, 1);
    assert.equal(calls.finalize, 0);
});

test('webhook: sin stock al crear → rejected + reembolso', async () => {
    const { CustomError } = require('../../helpers/error/custom.error');
    const { s, calls } = stubs({ finalizeThrows: CustomError.badRequest('sin stock') });
    withAccount(s);
    const { body, header } = succeededEvent();
    assert.equal(await s.handleWebhook(body, header), 'rejected');
    assert.equal(calls.refunds, 1);
});

test('webhook: fallo técnico al crear la orden → NO reembolsa y propaga (Stripe reintenta)', async () => {
    const { s, calls } = stubs({ finalizeThrows: new Error('db caída') });
    withAccount(s);
    const { body, header } = succeededEvent();
    await assert.rejects(() => s.handleWebhook(body, header), /db caída/);
    assert.equal(calls.refunds, 0);
});

test('webhook: fallo técnico al validar el pedido → NO reembolsa y propaga', async () => {
    const { s, calls } = stubs();
    s.orders.quote = async () => { throw new Error('timeout BD'); };
    withAccount(s);
    const { body, header } = succeededEvent();
    await assert.rejects(() => s.handleWebhook(body, header), /timeout BD/);
    assert.equal(calls.refunds, 0);
});

test('confirm: con webhook configurado espera la orden y no la crea dos veces', async () => {
    const { s, calls } = stubs();
    s.webhookWaitAttempts = 3;
    s.stripe.paymentIntents = { retrieve: async () => ({
        id: 'pi_ok', status: 'succeeded', amount_received: 1000, metadata: { accountId: 'acc1', cart_0: 'p:1' } }) };
    // el webhook "llega" mientras confirm espera
    setTimeout(() => { calls.created = true; }, 100);
    const view: any = await s.confirm({ accountId: 'acc1', email: 'a@b.c', name: 'Ana' }, 'pi_ok');
    assert.ok(view);
    assert.equal(calls.finalize, 0);
});

test('confirm: si el webhook no llega, crea la orden igual (fallback)', async () => {
    const { s, calls } = stubs();
    s.webhookWaitAttempts = 1;
    s.stripe.paymentIntents = { retrieve: async () => ({
        id: 'pi_ok', status: 'succeeded', amount_received: 1000, metadata: { accountId: 'acc1', cart_0: 'p:1' } }) };
    await s.confirm({ accountId: 'acc1', email: 'a@b.c', name: 'Ana' }, 'pi_ok');
    assert.equal(calls.finalize, 1);
});
