import { createHash, randomUUID } from "node:crypto";

export function createPayPalClient({ clientId, clientSecret, environment, webhookId }) {
  const apiBase = environment === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
  let tokenCache = null;

  async function accessToken() {
    if (!clientId || !clientSecret) {
      throw new Error("PayPal credentials are not configured.");
    }

    if (tokenCache && tokenCache.expiresAt > Date.now() + 30_000) {
      return tokenCache.value;
    }

    const response = await fetch(`${apiBase}/v1/oauth2/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: "grant_type=client_credentials"
    });

    if (!response.ok) {
      throw new Error(`PayPal authentication failed (${response.status}).`);
    }

    const data = await response.json();
    tokenCache = {
      value: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000
    };
    return tokenCache.value;
  }

  async function request(endpoint, options = {}) {
    const token = await accessToken();
    const response = await fetch(`${apiBase}${endpoint}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(`PayPal request failed (${response.status}).`);
    }
    return data;
  }

  return {
    isConfigured: () => Boolean(clientId && clientSecret),

    async createOrder({ amount, currency, description, serviceId, returnUrl, cancelUrl }) {
      return request("/v2/checkout/orders", {
        method: "POST",
        headers: { "PayPal-Request-Id": randomUUID() },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [{
            amount: { currency_code: currency, value: amount },
            description: description || "Extended Reading",
            ...(serviceId ? { custom_id: serviceId } : {})
          }],
          application_context: {
            return_url: returnUrl,
            cancel_url: cancelUrl,
            user_action: "PAY_NOW",
            shipping_preference: "NO_SHIPPING"
          }
        })
      });
    },

    async createSubscription({ planId, customId, returnUrl, cancelUrl }) {
      return request("/v1/billing/subscriptions", {
        method: "POST",
        headers: { "PayPal-Request-Id": randomUUID() },
        body: JSON.stringify({
          plan_id: planId,
          custom_id: customId,
          application_context: {
            brand_name: "3rd Eye Zenn",
            user_action: "SUBSCRIBE_NOW",
            return_url: returnUrl,
            cancel_url: cancelUrl
          }
        })
      });
    },

    async captureOrder(orderId) {
      return request(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
        method: "POST",
        headers: {
          "PayPal-Request-Id": createHash("sha256").update(orderId).digest("hex").slice(0, 32)
        },
        body: "{}"
      });
    },

    async getSubscription(subscriptionId) {
      return request(`/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}`);
    },

    async verifyWebhook(headers, event) {
      if (!webhookId) {
        throw new Error("PayPal webhook is not configured.");
      }

      return request("/v1/notifications/verify-webhook-signature", {
        method: "POST",
        body: JSON.stringify({
          auth_algo: headers.authAlgo,
          cert_url: headers.certUrl,
          transmission_id: headers.transmissionId,
          transmission_sig: headers.transmissionSig,
          transmission_time: headers.transmissionTime,
          webhook_id: webhookId,
          webhook_event: event
        })
      });
    }
  };
}
