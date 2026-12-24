import { getStore } from "@netlify/blobs";

const STORE_NAME = "hamaraachar-orders";

function getOrdersStore() {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;

  if (siteID && token) {
    return getStore({ name: STORE_NAME, siteID, token });
  }
  return getStore(STORE_NAME);
}

export async function savePendingOrder(orderId, payload) {
  const store = getOrdersStore();
  await store.setJSON(orderId, {
    ...payload,
    orderId,
    updatedAt: new Date().toISOString()
  });
}

export async function getPendingOrder(orderId) {
  const store = getOrdersStore();
  return await store.get(orderId, { type: "json" });
}

export async function markOrderFulfilled(orderId) {
  const store = getOrdersStore();
  const existing = (await store.get(orderId, { type: "json" })) || { orderId };
  if (existing.fulfilledAt) return false;
  await store.setJSON(orderId, { ...existing, fulfilledAt: new Date().toISOString() });
  return true;
}

export async function sendOrderToSheetAndNotify(orderData) {
  const webhookUrl = process.env.ORDER_SHEET_WEBHOOK;
  if (!webhookUrl) {
    console.error("ORDER_SHEET_WEBHOOK is missing");
    return;
  }

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(orderData)
  });

  if (!res.ok) {
    const txt = await res.text();
    console.error("Sheet webhook failed:", res.status, txt);
  }

  if (orderData.email && process.env.RESEND_API_KEY && process.env.ORDER_FROM_EMAIL) {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`
      },
      body: JSON.stringify({
        from: process.env.ORDER_FROM_EMAIL,
        to: [orderData.email],
        subject: `Order Confirmed — ${orderData.orderId} | Hamara Achar`,
        html: `
          <p>नमस्ते ${orderData.name || "ग्राहक"},</p>
          <p>आपका <strong>Hamara Achar</strong> ऑर्डर कन्फ़र्म हो गया है।</p>
          <ul>
            <li><strong>Order ID:</strong> ${orderData.orderId}</li>
            <li><strong>Amount:</strong> ₹${orderData.amount || 0}</li>
            <li><strong>Items:</strong> ${orderData.items || ""}</li>
            <li><strong>Address:</strong> ${orderData.address || ""}, ${orderData.pincode || ""}</li>
          </ul>
          <p><strong>Order Status:</strong> Accepted — Estimated delivery in <strong>3–7 business days</strong>.</p>
        `
      })
    });
  }
}
