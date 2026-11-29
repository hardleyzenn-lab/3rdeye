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
  const started = useRef(false);

  useEffect(() => {
    if (isLoadingAuth || started.current) return undefined;
    started.current = true;

    const orderId = new URLSearchParams(location.search).get("token");
    if (!orderId) {
      setError("PayPal did not return an order reference. No payment was confirmed.");
      return undefined;
    }

    let active = true;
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

    return () => {
      active = false;
    };
  }, [isLoadingAuth, location.search, navigate, user]);

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-10">
      <CosmicBackground />
      <main className="relative z-10 w-full max-w-md rounded-2xl border border-purple-800/40 bg-black/70 p-6 text-center shadow-2xl">
        {error ? (
          <>
            <h1 className="text-xl font-bold text-white">We couldn’t confirm checkout</h1>
            <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>
            <Link to="/offers" className="button-link mt-5">Return to services</Link>
          </>
        ) : (
          <>
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-purple-400" />
            <h1 className="mt-4 text-xl font-bold text-white">Confirming your payment</h1>
            <p className="mt-2 text-sm text-gray-400">Please wait while 3rdEye verifies your PayPal checkout.</p>
          </>
        )}
      </main>
    </div>
  );
}
