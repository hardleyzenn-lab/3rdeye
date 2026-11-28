import React, { useEffect, useRef } from "react";

const PLAN_ID = "P-0MR917866X4550242NHDQVKI";
const CLIENT_ID = "AVkKa_aM_A-UJMw9P57EvTymm4GZV0wRgmrALPaMEZnGzxaarkY5bz49KDrTwe1szXnm8docaVnxtz7q";

export default function PayPalSubscribeButton({ userEmail, onSuccess }) {
  const containerRef = useRef(null);
  const renderedRef = useRef(false);

  useEffect(() => {
    if (renderedRef.current) return;

    const existingScript = document.getElementById("paypal-subscription-sdk");

    const renderButton = () => {
      if (!window.paypal || !containerRef.current) return;
      renderedRef.current = true;

      window.paypal.Buttons({
        style: {
          shape: "pill",
          color: "blue",
          layout: "horizontal",
          label: "subscribe",
        },
        createSubscription: (data, actions) =>
          actions.subscription.create({ plan_id: PLAN_ID }),
        onApprove: async (data) => {
          // Store subscription info via entity update
          onSuccess?.(data.subscriptionID);
        },
      }).render(containerRef.current);
    };

    if (existingScript) {
      renderButton();
    } else {
      const script = document.createElement("script");
      script.id = "paypal-subscription-sdk";
      script.src = `https://www.paypal.com/sdk/js?client-id=${CLIENT_ID}&vault=true&intent=subscription`;
      script.onload = renderButton;
      document.body.appendChild(script);
    }
  }, []);

  return <div ref={containerRef} className="w-full" />;
}