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
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(statusData),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
}
