import {
  getPendingOrder,
  markOrderFulfilled,
  sendOrderToSheetAndNotify
} from "./_order-fulfillment.js";

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const payload = body.payload || body.data || body;
    const orderId = String(
      payload.merchantOrderId || payload.orderId || body.merchantOrderId || ""
    ).trim();
    const state = String(payload.state || body.state || "").toUpperCase();

    if (!orderId) {
      return {
        statusCode: 400,
        body: JSON.stringify({ ok: false, error: "missing orderId" })
      };
    }

    if (state === "COMPLETED" || state === "PAYMENT_SUCCESS" || state === "SUCCESS") {
      const firstTime = await markOrderFulfilled(orderId);
      if (firstTime) {
        const saved = (await getPendingOrder(orderId)) || {};
        await sendOrderToSheetAndNotify({
          ...saved,
          orderId,
          amount: saved.amount ?? (payload.amount ? payload.amount / 100 : 0),
          paymentStatus: "COMPLETED",
          date: new Date().toISOString()
        });
      }
    }

    return { statusCode: 200, body: JSON.stringify({ ok: true }) };
  } catch (err) {
    console.error("phonepe-webhook error:", err);
    return { statusCode: 500, body: JSON.stringify({ ok: false }) };
  }
}
