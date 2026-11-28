// src/notifications/order-confirmed.template.ts
export interface OrderConfirmedData {
  orderId: string;
  restaurantName: string;
  item: string;
  totalEtb: number;
  appUrl: string;
}

export function formatEtb(amount: number): string {
  return `ETB ${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function renderHeader(title: string): string {
  return `<div style="background:#111827;color:#ffffff;padding:16px 24px;font-family:sans-serif;">
    <strong style="font-size:18px;">Addis Eats</strong>
    <div style="font-size:13px;color:#d1d5db;">${title}</div>
  </div>`;
}

function renderFooter(): string {
  return `<div style="background:#f3f4f6;color:#4b5563;padding:14px 24px;font-size:12px;font-family:sans-serif;">
    Addis Eats · Order Notifications
  </div>`;
}

export function buildOrderConfirmedSubject(data: OrderConfirmedData): string {
  return `${data.restaurantName} · ${formatEtb(data.totalEtb)} — Order Confirmed`;
}

export function renderOrderConfirmedEmail(data: OrderConfirmedData): {
  subject: string;
  html: string;
  text: string;
} {
  const formattedTotal = formatEtb(data.totalEtb);
  const subject = buildOrderConfirmedSubject(data);

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${subject}</title></head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:sans-serif;color:#111827;">
  <div style="max-width:560px;margin:24px auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
    ${renderHeader('Order Confirmation')}
    <div style="padding:24px;line-height:1.5;">
      <p style="margin-top:0;">Your order with <strong>${data.restaurantName}</strong> is confirmed.</p>
      <p><strong>Order ID:</strong> ${data.orderId}</p>
      <p><strong>Item:</strong> ${data.item}</p>
      <p><strong>Total:</strong> ${formattedTotal}</p>
      <p><a href="${data.appUrl}" style="display:inline-block;margin-top:8px;padding:10px 16px;background:#111827;color:#ffffff;text-decoration:none;border-radius:6px;">View Order in Addis Eats</a></p>
    </div>
    ${renderFooter()}
  </div>
</body>
</html>`;

  const text = [
    'Addis Eats — Order Confirmation',
    `Restaurant: ${data.restaurantName}`,
    `Order ID: ${data.orderId}`,
    `Item: ${data.item}`,
    `Total: ${formattedTotal}`,
    `View Order in Addis Eats: ${data.appUrl}`,
  ].join('\n');

  return { subject, html, text };
}