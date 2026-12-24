import { savePendingOrder } from "./_order-fulfillment.js";
export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  try {
    const { items, customerName, customerPhone, customerAddress, orderId } = JSON.parse(event.body || "{}");

    const PRICE_MAP = {
      mango: 199,
      green_chili: 199,
      red_chili: 199,
      lemon: 199,
      garlic: 299,
      kair: 299,
    };

    const NAME_MAP = {
      mango: "Aam ka achaar",
      green_chili: "Hari mirch pani ka achaar",
      red_chili: "Lal mirch ka achaar",
      lemon: "Nimboo ka khata mitha achaar",
      garlic: "Lahsun ka achaar",
      kair: "Kair ka achaar",
    };

    let subtotal = 0;
    const itemLines = [];
    for (const item of items || []) {
      const unitPrice = PRICE_MAP[item.id] || 0;
      const qty = Math.max(0, Number(item.qty) || 0);
      subtotal += unitPrice * qty;
      if (unitPrice > 0 && qty > 0) itemLines.push(`${NAME_MAP[item.id]} x ${qty}`);
    }

    if (subtotal <= 0) {
      return { statusCode: 400, body: JSON.stringify({ error: "Invalid cart" }) };
    }

    const shipping = subtotal >= 499 ? 0 : 50;
    const totalAmountInPaise = (subtotal + shipping) * 100;

    const clientId = process.env.PHONEPE_CLIENT_ID;
    const clientSecret = process.env.PHONEPE_CLIENT_SECRET;
    const clientVersion = process.env.PHONEPE_CLIENT_VERSION || "1";

    const authRes = await fetch("https://api.phonepe.com/apis/identity-manager/v1/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_version: clientVersion,
        client_secret: clientSecret,
        grant_type: "client_credentials",
      }),
    });

    const authData = await authRes.json();
    if (!authData.access_token) {
      return { statusCode: 500, body: JSON.stringify({ error: "Auth failed", details: authData }) };
    }

    const merchantOrderId = orderId || `HA_${Date.now()}`;
    await savePendingOrder(merchantOrderId, {
  name: customerName || "",
  phone: customerPhone || "",
  address: customerAddress || "",
  items: itemLines.join(", "),
  amount: subtotal + shipping
}); 
    const payRes = await fetch("https://api.phonepe.com/apis/pg/checkout/v2/pay", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `O-Bearer ${authData.access_token}`,
      },
      body: JSON.stringify({
        merchantOrderId,
        amount: totalAmountInPaise,
        metaInfo: {
          udf1: customerName || "",
          udf2: customerPhone || "",
          udf3: customerAddress || "",
          // Read back by check-status for the order sheet. PhonePe allows 256 characters.
          udf4: itemLines.join(", ").slice(0, 256),
        },
        paymentFlow: {
          type: "PG_CHECKOUT",
          redirectUrl: `https://hamaraachar.com/?payment=done&orderId=${merchantOrderId}`,
        },
      }),
    });

    const payData = await payRes.json();
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: merchantOrderId,
        redirectUrl: payData.redirectUrl || null,
        raw: payData,
      }),
    };
  } catch (err) {
    console.error("CREATE_PAYMENT_ERR:", err);
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
}
