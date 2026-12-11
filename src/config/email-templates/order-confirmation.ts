export interface OrderEmailItem { name: string; quantity: number; unitPrice: number; }
export interface OrderEmailData {
    customerName: string;
    trackingCode: string;
    items: OrderEmailItem[];
    subtotal: number;
    tax: number;
    shipping: number;
    total: number;
    /** Importe cubierto con puntos (0 si no se canjearon). */
    pointsValue?: number;
    currency: string;
    trackingUrl: string;
}

const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const money = (n: number, currency: string) =>
    new Intl.NumberFormat('es-AR', { style: 'currency', currency: currency.toUpperCase() }).format(n);

export const orderEmailSubject = (code: string) => `¡Gracias por tu compra en Panda! Tu pedido ${code}`;

/** Versión texto plano (el código de seguimiento va en una línea propia, fácil de copiar). */
export function renderOrderText(d: OrderEmailData): string {
    const lines = d.items.map(i => `- ${i.quantity} x ${i.name}  ${money(i.unitPrice * i.quantity, d.currency)}`);
    return [
        `¡Hola ${d.customerName}!`,
        '',
        'Gracias por elegir Panda. Tu pedido ya está en marcha.',
        '',
        'TU CÓDIGO DE SEGUIMIENTO:',
        d.trackingCode,
        '',
        'Resumen del pedido',
        ...lines,
        '',
        `Subtotal: ${money(d.subtotal, d.currency)}`,
        `Impuestos: ${money(d.tax, d.currency)}`,
        `Envío: ${d.shipping === 0 ? 'Gratis' : money(d.shipping, d.currency)}`,
        `Total: ${money(d.total, d.currency)}`,
        ...(d.pointsValue ? [`Pagado con puntos: -${money(d.pointsValue, d.currency)}`, `Pagado con tarjeta: ${money(d.total - d.pointsValue, d.currency)}`] : []),
        '',
        `Seguí tu pedido: ${d.trackingUrl}`,
        '',
        'Un abrazo de oso,',
        'El equipo Panda',
    ].join('\n');
}

/** Versión HTML responsive (tablas + estilos inline para compatibilidad con clientes de correo). */
export function renderOrderHtml(d: OrderEmailData): string {
    const rows = d.items.map(i => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #eee;color:#333;">${i.quantity} × ${esc(i.name)}</td>
        <td style="padding:8px 0;border-bottom:1px solid #eee;color:#333;text-align:right;white-space:nowrap;">${money(i.unitPrice * i.quantity, d.currency)}</td>
      </tr>`).join('');

    return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f4f4f7;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f7;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
        <tr><td style="background:#1f1f2e;padding:24px;text-align:center;color:#ffffff;font-size:24px;font-weight:bold;">Panda</td></tr>
        <tr><td style="padding:28px 24px 8px;color:#222;">
          <h1 style="margin:0 0 8px;font-size:22px;">¡Gracias, ${esc(d.customerName)}!</h1>
          <p style="margin:0;color:#555;line-height:1.5;">Recibimos tu pago y ya estamos preparando tu pedido con mucho cariño.</p>
        </td></tr>
        <tr><td style="padding:16px 24px;">
          <div style="background:#f0effb;border:2px dashed #605cbf;border-radius:10px;padding:16px;text-align:center;">
            <div style="font-size:12px;letter-spacing:1px;color:#605cbf;text-transform:uppercase;">Tu código de seguimiento</div>
            <div style="font-size:28px;font-weight:bold;letter-spacing:2px;color:#1f1f2e;margin-top:6px;user-select:all;">${esc(d.trackingCode)}</div>
          </div>
        </td></tr>
        <tr><td style="padding:8px 24px;">
          <h2 style="font-size:16px;color:#222;margin:0 0 8px;">Resumen del pedido</h2>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">${rows}
            <tr><td style="padding:10px 0 2px;color:#555;">Subtotal</td><td style="text-align:right;color:#555;">${money(d.subtotal, d.currency)}</td></tr>
            <tr><td style="padding:2px 0;color:#555;">Impuestos</td><td style="text-align:right;color:#555;">${money(d.tax, d.currency)}</td></tr>
            <tr><td style="padding:2px 0;color:#555;">Envío</td><td style="text-align:right;color:#555;">${d.shipping === 0 ? 'Gratis' : money(d.shipping, d.currency)}</td></tr>
            <tr><td style="padding:10px 0;font-weight:bold;font-size:16px;color:#222;">Total</td><td style="text-align:right;font-weight:bold;font-size:16px;color:#222;">${money(d.total, d.currency)}</td></tr>
            ${d.pointsValue ? `<tr><td style="padding:2px 0;color:#605cbf;">Pagado con puntos</td><td style="text-align:right;color:#605cbf;">-${money(d.pointsValue, d.currency)}</td></tr>
            <tr><td style="padding:2px 0;color:#555;">Pagado con tarjeta</td><td style="text-align:right;color:#555;">${money(d.total - d.pointsValue, d.currency)}</td></tr>` : ''}
          </table>
        </td></tr>
        <tr><td style="padding:8px 24px 28px;text-align:center;">
          <a href="${esc(d.trackingUrl)}" style="display:inline-block;background:#605cbf;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:8px;">Seguir mi pedido</a>
          <p style="color:#888;font-size:13px;margin:20px 0 0;">Un abrazo de oso,<br>El equipo Panda</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}
