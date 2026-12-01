import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import ServiceCodeRedemption from "@/components/checkout/ServiceCodeRedemption";

export default function CheckoutPanel({ offering, paypal, busy, error, showRedemption = true }) {
  const location = useLocation();
  const [notice, setNotice] = useState("");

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

  if (!offering) return null;

  return (
    <div className="flex w-full flex-col items-stretch gap-1">
      {paypal?.configured && busy && (
        <p role="status" className="text-right text-xs text-gray-400">
          <Loader2 className="mr-1 inline h-3 w-3 animate-spin" />
          Connecting to secure checkout…
        </p>
      )}
      {!paypal?.configured && (
        <p className="text-amber-200/70 text-xs">
          PayPal unavailable
        </p>
      )}
      {error && <p role="alert" className="text-xs text-red-200">{error}</p>}
      {notice && (
        <div role="status" className="text-xs text-green-200">
          <p>{notice}</p>
        </div>
      )}
      {showRedemption && (
        <ServiceCodeRedemption serviceId={offering.id} serviceName={offering.name} />
      )}
    </div>
  );
}
