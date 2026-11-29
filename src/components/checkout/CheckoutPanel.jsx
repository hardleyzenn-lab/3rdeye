import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowUpRight, Loader2, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";

export default function CheckoutPanel({ offering, paypal }) {
  const { user } = useAuth();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const cancelledServiceId = params.get("serviceId");
    if (
      params.get("checkout") === "cancelled" &&
      (!cancelledServiceId || cancelledServiceId === offering.id)
    ) {
      setNotice("Checkout was cancelled. No payment was completed.");
    } else {
      setNotice("");
    }
  }, [location.search, offering.id]);

  const startCheckout = async () => {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const order = await apiRequest("/api/paypal/orders", {
        method: "POST",
        body: { serviceId: offering.id, accountPurchase: Boolean(user) },
      });
      if (!order.approvalUrl) {
        throw new Error("PayPal did not provide a checkout link. Please try again.");
      }
      window.location.assign(order.approvalUrl);
    } catch (requestError) {
      setError(requestError.message);
      setBusy(false);
    }
  };

  if (!offering) return null;

  return (
    <div className="flex flex-col items-end gap-1">
      {paypal?.configured ? (
        <button
          type="button"
          onClick={startCheckout}
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-amber-300/10 px-2.5 py-1 text-[11px] leading-none font-medium text-amber-100/85 transition hover:border-amber-200/60 hover:bg-amber-300/20 disabled:cursor-wait disabled:opacity-70"
        >
          {busy ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" />
              Opening…
            </>
          ) : (
            <>
              Pay with PayPal
              <ArrowUpRight className="h-3 w-3" />
            </>
          )}
        </button>
      ) : (
        <p className="text-amber-200/70 text-xs text-right">
          PayPal unavailable
        </p>
      )}
      {error && <p role="alert" className="max-w-40 text-right text-xs text-red-200">{error}</p>}
      {notice && (
        <div role="status" className="max-w-40 text-right text-xs text-green-200">
          <p><ShieldCheck className="inline h-3 w-3 mr-1" />{notice}</p>
          {notice.includes("Payment confirmed") && (
            <Link
              to={user ? "/account" : "/login?mode=signup"}
              className="button-link mt-2 border-green-500/40 bg-green-900/30 text-green-100 hover:bg-green-800/40"
            >
              {user ? "View account" : "Create account"}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
