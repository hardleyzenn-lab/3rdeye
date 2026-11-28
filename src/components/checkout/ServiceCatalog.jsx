import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check, Loader2 } from "lucide-react";
import { apiRequest } from "@/api/client";
import CheckoutPanel from "@/components/checkout/CheckoutPanel";

export default function ServiceCatalog() {
  const [services, setServices] = useState([]);
  const [paypal, setPaypal] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
        setSelectedId(catalog[0]?.id || "");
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

  const selectedService = services.find((service) => service.id === selectedId);

  return (
    <div className="flex flex-col gap-5">
      {services.map((service, index) => (
        <motion.button
          type="button"
          key={service.id}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.06 }}
          onClick={() => setSelectedId(service.id)}
          aria-pressed={selectedId === service.id}
          className={`relative rounded-2xl border text-left transition-all ${
            selectedId === service.id
              ? "border-purple-500/60 bg-purple-900/20"
              : "border-purple-800/30 bg-white/5 hover:bg-white/10"
          }`}
        >
          <div className="p-5">
            <div className="flex items-center justify-between gap-3 mb-3">
              <span className="flex items-center gap-3 text-white font-bold">
                <span className="text-2xl">{service.icon}</span>
                {service.name}
              </span>
              <span className="text-amber-300 font-bold">${service.price.toFixed(2)}</span>
            </div>
            <p className="text-gray-400 text-sm">{service.description}</p>
            <p className="text-purple-300/80 text-xs mt-3">{service.fulfillment}</p>
          </div>
          {selectedId === service.id && (
            <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-purple-500 flex items-center justify-center">
              <Check className="w-3 h-3 text-white" />
            </span>
          )}
        </motion.button>
      ))}
      <CheckoutPanel offering={selectedService} paypal={paypal} />
    </div>
  );
}
