import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import CosmicBackground from "@/components/tarot/CosmicBackground";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";

export default function CheckoutReturn() {
  const { user, isLoadingAuth } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [cancelled, setCancelled] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("checkout") === "cancelled") {
      setCancelled(true);
      window.close();
      return undefined;
    }
    if (isLoadingAuth || started.current) return undefined;
    started.current = true;

    let active = true;
    const params = new URLSearchParams(location.search);
    const subscriptionId = params.get("subscription_id");
    const orderId = params.get("token");
    if (subscriptionId) {
      if (user?.role !== "client") {
        setError("Sign in to your client account to confirm the subscription.");
      } else {
        apiRequest("/api/paypal/subscriptions/confirm", {
          method: "POST",
          body: { subscriptionId },
        }).then((result) => {
          if (!result.subscription?.active) {
            throw new Error("PayPal has not confirmed the monthly subscription.");
          }
          navigate("/account", { replace: true });
        }).catch((requestError) => {
          if (active) setError(requestError.message);
        });
      }
    } else if (orderId) {
      apiRequest(`/api/paypal/orders/${encodeURIComponent(orderId)}/capture`, {
        method: "POST",
        body: {},
      }).then((result) => {
        if (result.status !== "COMPLETED") {
          throw new Error("PayPal has not confirmed the payment.");
        }
        if (user) {
          navigate("/account", { replace: true });
        } else {
          sessionStorage.setItem("3rdeye_pending_order", result.orderId);
          navigate("/login?mode=signup", { replace: true });
        }
      }).catch((requestError) => {
        if (active) setError(requestError.message);
      });
    } else {
      setError("PayPal did not return an order or subscription reference. No payment was confirmed.");
    }

    return () => {
      active = false;
    };
  }, [isLoadingAuth, location.search, navigate, user]);

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-10">
      <CosmicBackground />
      <main className="relative z-10 w-full max-w-md rounded-2xl border border-purple-800/40 bg-black/70 p-6 text-center shadow-2xl">
        {cancelled ? (
          <>
            <h1 className="text-xl font-bold text-white">Checkout cancelled</h1>
            <p className="mt-3 text-sm text-gray-400">No payment was completed.</p>
            <button type="button" onClick={() => window.close()} className="button-link mt-5">
              Close this window
            </button>
          </>
        ) : error ? (
          <>
            <h1 className="text-xl font-bold text-white">We couldn’t confirm checkout</h1>
            <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>
            <Link to="/offers" className="button-link mt-5">Return to services</Link>
          </>
        ) : (
          <>
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-purple-400" />
            <h1 className="mt-4 text-xl font-bold text-white">Confirming your payment</h1>
            <p className="mt-2 text-sm text-gray-400">Please wait while 3rd Eye Zenn verifies your PayPal checkout.</p>
          </>
        )}
      </main>
    </div>
  );
}
