import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";
import CheckoutPanel from "@/components/checkout/CheckoutPanel";
import SubscriptionPanel from "@/components/checkout/SubscriptionPanel";

export default function ServiceCatalog({
  serviceId,
  readingCreditType = "standard",
  checkoutButtonOnly = false,
  checkoutButtonLabel = "Purchase",
}) {
  const { user } = useAuth();
  const [services, setServices] = useState([]);
  const [paypal, setPaypal] = useState(null);
  const [subscriptionPlan, setSubscriptionPlan] = useState(null);
  const [accountSubscription, setAccountSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyServiceId, setBusyServiceId] = useState(null);
  const [checkoutError, setCheckoutError] = useState({ serviceId: null, message: "" });

  const startCheckout = async (service) => {
    if (busyServiceId || !paypal?.configured) return;
    const checkoutWindow = window.open(
      "about:blank",
      "_blank",
      "popup,width=500,height=700,resizable=yes,scrollbars=yes",
    );
    if (!checkoutWindow) {
      setCheckoutError({
        serviceId: service.id,
        message: "Allow pop-ups for this site to continue to checkout.",
      });
      return;
    }
    checkoutWindow.opener = null;
    setBusyServiceId(service.id);
    setCheckoutError({ serviceId: service.id, message: "" });
    try {
      const order = await apiRequest("/api/paypal/orders", {
        method: "POST",
        body: {
          serviceId: service.id,
          accountPurchase: Boolean(user),
          readingCreditType: service.id === "automated-extended-reading" ? readingCreditType : "standard",
        },
      });
      if (!order.approveUrl) {
        throw new Error("PayPal did not provide a checkout link. Please try again.");
      }
      checkoutWindow.location.replace(order.approveUrl);
    } catch (requestError) {
      checkoutWindow.close();
      setCheckoutError({ serviceId: service.id, message: requestError.message });
    } finally {
      setBusyServiceId(null);
    }
  };

  useEffect(() => {
    let active = true;
    apiRequest("/api/bootstrap")
      .then((state) => {
        if (!active) return;
        const catalog = state.services.map((service) => ({
          ...service,
          code: service.id,
          price: Number(service.amount),
          icon: "✦",
          features: [service.fulfillment],
        }));
        setServices(catalog);
        setPaypal(state.paypal);
        setSubscriptionPlan(state.subscriptionPlan);
        setAccountSubscription(state.accountSubscription);
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) {
    return <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 text-purple-400 animate-spin" /></div>;
  }
  if (error) {
    return <p role="alert" className="text-center text-red-300 text-sm py-10">{error}</p>;
  }
  if (services.length === 0) {
    return <p className="text-center text-gray-500 text-sm py-10">The service catalog is empty.</p>;
  }

  const selectedService = services.find((service) => service.id === serviceId);
  const visibleServices = selectedService ? [selectedService] : services;

  return (
    <div className="flex flex-col gap-5">
      {!selectedService && (
        <SubscriptionPanel
          plan={subscriptionPlan}
          paypal={paypal}
          accountSubscription={accountSubscription}
        />
      )}
      {visibleServices.map((service, index) => (
        <motion.article
          key={service.id}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.06 }}
          role={paypal?.configured && !checkoutButtonOnly ? "button" : undefined}
          tabIndex={paypal?.configured && !checkoutButtonOnly ? 0 : undefined}
          aria-busy={busyServiceId === service.id}
          onClick={paypal?.configured && !checkoutButtonOnly ? () => startCheckout(service) : undefined}
          onKeyDown={paypal?.configured && !checkoutButtonOnly ? (event) => {
            if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
              event.preventDefault();
              startCheckout(service);
            }
          } : undefined}
          className={`rounded-2xl border border-purple-500/40 bg-gradient-to-br from-purple-950/60 via-black/70 to-black/90 shadow-[0_0_28px_rgba(168,85,247,0.12)]${paypal?.configured && !checkoutButtonOnly ? " cursor-pointer transition hover:border-purple-300/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300" : ""}`}
        >
          <div className="p-5">
            <div className="flex items-start justify-between gap-4 mb-3">
              <span className="flex min-w-0 items-center gap-3 text-white font-bold">
                <span className="shrink-0 text-2xl">{service.icon}</span>
                {service.name}
              </span>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                <span className="text-amber-300 font-bold">${service.price.toFixed(2)}</span>
              </div>
            </div>
            <p className="text-gray-400 text-sm">{service.description}</p>
            <p className="text-purple-300/80 text-xs mt-3">{service.fulfillment}</p>
            <div className="mt-4 max-w-xs">
              {checkoutButtonOnly && (
                <button
                  type="button"
                  disabled={!paypal?.configured || busyServiceId === service.id}
                  onClick={() => startCheckout(service)}
                  className="button-link w-full disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busyServiceId === service.id && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  {checkoutButtonLabel}
                </button>
              )}
              <CheckoutPanel
                offering={service}
                paypal={paypal}
                busy={busyServiceId === service.id}
                error={checkoutError.serviceId === service.id ? checkoutError.message : ""}
                showRedemption={!checkoutButtonOnly && (service.id !== "automated-extended-reading" || readingCreditType !== "ten_card")}
              />
            </div>
          </div>
        </motion.article>
      ))}
    </div>
  );
}
