const SHEET_TIMEOUT_MS = 8000;

// Customer-typed text starting with = + - @ would run as a formula in a spreadsheet.
const asSheetText = (value) => {
  const text = String(value || "").trim();
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
};

// The checkout form has no pincode field; customers type it inside the address.
const findPincode = (address) => {
  const matches = String(address || "").match(/(?<!\d)[1-9]\d{2}\s?\d{3}(?!\d)/g);
  return matches ? matches[matches.length - 1].replace(/\s/g, "") : "";
};

// "YYYY-MM-DD HH:mm:ss" in Indian time.
const formatDate = (timestamp) =>
  new Date(Number(timestamp) || Date.now()).toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" });

// Never throws: a sheet problem must not affect the payment response.
async function sendOrderToSheet(orderId, statusData) {
  const webhookUrl = process.env.ORDER_SHEET_WEBHOOK;
  if (!webhookUrl) {
    console.warn(`ORDER_SHEET_WEBHOOK is not set; order ${orderId} was not sent to the sheet`);
    return;
  }

  try {
    const meta = statusData.metaInfo || {};
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId,
        date: formatDate(statusData.paymentDetails?.[0]?.timestamp),
        name: asSheetText(meta.udf1),
        phone: asSheetText(meta.udf2),
        address: asSheetText(meta.udf3),
        pincode: findPincode(meta.udf3),
        items: asSheetText(meta.udf4),
        amount: Number(statusData.amount) / 100, // PhonePe reports paise
        paymentStatus: statusData.state,
      }),
      signal: AbortSignal.timeout(SHEET_TIMEOUT_MS),
    });
    if (res.ok) console.log(`Order ${orderId} sent to the sheet`);
    else console.error(`Order sheet webhook returned ${res.status} for order ${orderId}`);
  } catch (err) {
    console.error(`Order sheet webhook failed for order ${orderId}: ${err.name}`);
  }
}

export async function handler(event) {
  const orderId = event.queryStringParameters?.orderId;
  if (!orderId) {
    return { statusCode: 400, body: JSON.stringify({ error: "Missing orderId" }) };
  }

  try {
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

    const statusRes = await fetch(
      `https://api.phonepe.com/apis/pg/checkout/v2/order/${encodeURIComponent(orderId)}/status?details=false`,
      {
        headers: { Authorization: `O-Bearer ${authData.access_token}` },
      }
    );

    const statusData = await statusRes.json();
    if (statusData.state === "COMPLETED") {
      await sendOrderToSheet(orderId, statusData);
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(statusData),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
}
