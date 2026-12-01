let sdkPromise;

export function loadPayPalSdk({ clientId, currency = "USD" }) {
  if (!clientId) {
    return Promise.reject(new Error("PayPal is not configured on this server yet."));
  }
  if (window.paypal) return Promise.resolve(window.paypal);
  if (sdkPromise) return sdkPromise;

  const script = document.createElement("script");
  const query = new URLSearchParams({
    "client-id": clientId,
    currency,
    intent: "capture",
    components: "buttons",
    "disable-funding": "card,paylater",
  });
  script.src = `https://www.paypal.com/sdk/js?${query}`;
  script.async = true;
  script.onload = () => {
    if (!window.paypal) {
      sdkPromise = null;
    }
  };
  script.onerror = () => {
    sdkPromise = null;
  };

  sdkPromise = new Promise((resolve, reject) => {
    script.addEventListener("load", () => {
      if (window.paypal) {
        resolve(window.paypal);
      } else {
        reject(new Error("PayPal checkout could not be loaded. Please try again."));
      }
    }, { once: true });
    script.addEventListener("error", () => {
      reject(new Error("PayPal checkout could not be loaded. Please try again."));
    }, { once: true });
    document.head.appendChild(script);
  }).catch((error) => {
    sdkPromise = null;
    throw error;
  });

  return sdkPromise;
}
