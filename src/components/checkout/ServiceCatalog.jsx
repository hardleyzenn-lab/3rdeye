import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { apiRequest } from "@/api/client";
import CheckoutPanel from "@/components/checkout/CheckoutPanel";

export default function ServiceCatalog() {
  const [services, setServices] = useState([]);
  const [paypal, setPaypal] = useState(null);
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

  return (
    <div className="flex flex-col gap-5">
      {services.map((service, index) => (
        <motion.article
          key={service.id}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.06 }}
          className="rounded-2xl border border-purple-500/40 bg-gradient-to-br from-purple-950/60 via-black/70 to-black/90 shadow-[0_0_28px_rgba(168,85,247,0.12)]"
        >
          <div className="p-5">
            <div className="flex items-start justify-between gap-4 mb-3">
              <span className="flex items-center gap-3 text-white font-bold">
                <span className="text-2xl">{service.icon}</span>
                {service.name}
              </span>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                <span className="text-amber-300 font-bold">${service.price.toFixed(2)}</span>
                <CheckoutPanel offering={service} paypal={paypal} />
              </div>
            </div>
            <p className="text-gray-400 text-sm">{service.description}</p>
            <p className="text-purple-300/80 text-xs mt-3">{service.fulfillment}</p>
          </div>
        </motion.article>
      ))}
    </div>
  );
}
