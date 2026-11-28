import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";

function loadPayPalSdk(clientId, currency) {
  if (window.paypal) return Promise.resolve(window.paypal);

  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const params = new URLSearchParams({ "client-id": clientId, currency, intent: "capture" });
    script.src = `https://www.paypal.com/sdk/js?${params}`;
    script.async = true;
    script.onload = () => window.paypal
      ? resolve(window.paypal)
      : reject(new Error("PayPal checkout could not be loaded."));
    script.onerror = () => reject(new Error("PayPal checkout could not be loaded."));
    document.head.appendChild(script);
  });
}

export default function CheckoutPanel({ offering, paypal }) {
  const { user } = useAuth();
  const buttonContainer = useRef(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!offering || !paypal?.configured || !paypal.clientId || !buttonContainer.current) return undefined;

    let active = true;
    let buttons;
    setError("");

    loadPayPalSdk(paypal.clientId, paypal.currency)
      .then((sdk) => {
        if (!active) return;
        buttons = sdk.Buttons({
          createOrder: async () => {
            setBusy(true);
            setError("");
            const order = await apiRequest("/api/paypal/orders", {
              method: "POST",
              body: { serviceId: offering.id, accountPurchase: Boolean(user) },
            });
            return order.id;
          },
          onApprove: async (data) => {
            try {
              const result = await apiRequest(`/api/paypal/orders/${encodeURIComponent(data.orderID)}/capture`, {
                method: "POST",
                body: {},
              });
              if (result.status !== "COMPLETED") throw new Error("PayPal has not confirmed the payment.");
              if (user) {
                setNotice("Payment confirmed. Your order is available in your account.");
              } else {
                sessionStorage.setItem("3rdeye_pending_order", result.orderId);
                setNotice("Payment confirmed. Create an account to access your purchase.");
              }
            } catch (requestError) {
              setError(requestError.message);
            } finally {
              setBusy(false);
            }
          },
          onCancel: () => setBusy(false),
          onError: (paymentError) => {
            setBusy(false);
            setError(paymentError?.message || "PayPal checkout failed. Please try again.");
          },
        });
        return buttons.render(buttonContainer.current);
      })
      .catch((loadError) => { if (active) setError(loadError.message); });

    return () => {
      active = false;
      if (buttons?.close) buttons.close();
      if (buttonContainer.current) buttonContainer.current.replaceChildren();
    };
  }, [offering, paypal, user]);

  if (!offering) return null;

  return (
    <div className="flex flex-col gap-3 mt-2">
      <p className="text-gray-300 text-sm text-center leading-relaxed px-2">
        One-time purchase. Payment is confirmed securely by the 3rdEye server.
      </p>
      <div className="rounded-xl border border-purple-800/30 bg-black/20 p-4 max-w-sm mx-auto w-full">
        <p className="text-gray-400 text-xs text-center mb-3">
          Selected: <span className="text-white font-semibold">{offering.name}</span> —{" "}
          <span className="text-amber-300 font-semibold">${Number(offering.price).toFixed(2)}</span>
        </p>
        {paypal?.configured ? (
          <div ref={buttonContainer} aria-label="PayPal checkout" />
        ) : (
          <p className="text-amber-200 text-sm text-center">
            Secure checkout will be available when PayPal is configured on the server.
          </p>
        )}
        {busy && <p className="text-purple-300 text-xs text-center mt-2"><Loader2 className="inline w-3 h-3 animate-spin mr-1" />Processing payment…</p>}
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-800/40 bg-red-950/40 p-3 text-red-200 text-sm max-w-sm mx-auto w-full">{error}</p>}
      {notice && (
        <div role="status" className="rounded-lg border border-green-800/40 bg-green-950/40 p-3 text-green-200 text-sm text-center max-w-sm mx-auto w-full">
          <p><ShieldCheck className="inline w-4 h-4 mr-1" />{notice}</p>
          <Link
            to={user ? "/account" : "/login?mode=signup"}
            className="inline-block mt-2 underline text-green-100"
          >
            {user ? "View account" : "Create account"}
          </Link>
        </div>
      )}
    </div>
  );
}
