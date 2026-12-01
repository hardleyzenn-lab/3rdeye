import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";

export default function SubscriptionPanel({ plan, paypal, accountSubscription }) {
  const { user } = useAuth();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [promoError, setPromoError] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [subscription, setSubscription] = useState(accountSubscription);

  useEffect(() => {
    setSubscription(accountSubscription);
  }, [accountSubscription]);

  if (!plan) return null;

  const hasClientAccount = user?.role === "client";
  const active = Boolean(subscription?.active);
  const canSubscribe = hasClientAccount && paypal?.configured && plan.id && !active;
  const redeemPromoCode = async (event) => {
    event.preventDefault();
    setRedeeming(true);
    setPromoError("");
    try {
      const result = await apiRequest("/api/paypal/subscriptions/redeem", {
        method: "POST",
        body: { code: promoCode },
      });
      setSubscription(result.subscription);
      setPromoCode("");
    } catch (requestError) {
      setPromoError(requestError.message);
    } finally {
      setRedeeming(false);
    }
  };
  const startCheckout = async () => {
    if (busy || !canSubscribe) return;
    const checkoutWindow = window.open(
      "about:blank",
      "_blank",
      "popup,width=500,height=700,resizable=yes,scrollbars=yes",
    );
    if (!checkoutWindow) {
      setError("Allow pop-ups for this site to continue to checkout.");
      return;
    }
    checkoutWindow.opener = null;
    setBusy(true);
    setError("");
    try {
      const checkout = await apiRequest("/api/paypal/subscriptions/intents", {
        method: "POST",
        body: {},
      });
      if (!checkout.approveUrl) {
        throw new Error("PayPal did not provide a subscription link. Please try again.");
      }
      checkoutWindow.location.replace(checkout.approveUrl);
    } catch (requestError) {
      checkoutWindow.close();
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };
  const renewalDate = subscription?.nextBillingTime
    ? new Date(subscription.nextBillingTime).toLocaleDateString()
    : "";
  const activeMessage = subscription?.source === "promo"
    ? "Your complimentary 30-day subscription is active."
    : subscription?.status === "CANCELLED"
    ? "Your subscription is canceled; current credits remain available until renewal."
    : subscription?.status === "SUSPENDED"
      ? "Your subscription is suspended; current credits remain available until renewal."
      : "Your subscription is active.";

  return (
    <article
      role={canSubscribe ? "button" : undefined}
      tabIndex={canSubscribe ? 0 : undefined}
      aria-busy={canSubscribe ? busy : undefined}
      onClick={canSubscribe ? startCheckout : undefined}
      onKeyDown={canSubscribe ? (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          startCheckout();
        }
      } : undefined}
      className={`rounded-2xl border border-amber-300/30 bg-gradient-to-br from-amber-950/30 via-black/70 to-black/90 shadow-[0_0_28px_rgba(251,191,36,0.08)]${canSubscribe ? " cursor-pointer transition hover:border-amber-300/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300" : ""}`}
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-3 text-white font-bold">
              <span className="text-2xl">✦</span>
              {plan.name}
            </h2>
            <p className="mt-2 text-sm text-gray-300">{plan.description}</p>
            <p className="mt-2 text-xs text-amber-100/70">
              ${Number(plan.amount).toFixed(2)} {plan.currency} monthly. Unused credits expire at renewal.
            </p>
          </div>
          <span className="shrink-0 text-amber-300 font-bold">
            ${Number(plan.amount).toFixed(2)}/month
          </span>
        </div>

        {active ? (
          <div className="mt-4 rounded-xl border border-green-800/40 bg-green-950/20 p-3 text-sm text-green-200">
            <p><ShieldCheck className="mr-1 inline h-4 w-4" />{activeMessage}</p>
            <p className="mt-1 text-xs text-green-100/70">
              {subscription?.remainingReadingCredits ?? 0} reading credits and{" "}
              {subscription?.remainingLiveChatCredits ?? 0} live chat credits remain this month.
              {renewalDate
                ? ` ${subscription?.source === "promo" ? "Expires" : "Renewal"}: ${renewalDate}.`
                : ""}
            </p>
          </div>
        ) : !hasClientAccount ? (
          <p className="mt-4 text-sm text-gray-300">
            <Link to="/login?mode=signup" className="text-amber-200 underline underline-offset-2">
              Create an account or sign in
            </Link>{" "}
            before subscribing so your monthly credits are added to your account.
          </p>
        ) : !paypal?.configured ? (
          <p className="mt-4 text-sm text-amber-100/70">PayPal unavailable</p>
        ) : !plan.id ? (
          <p className="mt-4 text-sm text-amber-100/70">
            Subscription checkout is not configured for this PayPal environment.
          </p>
        ) : (
          <div className="mt-4">
            {busy ? (
              <p role="status" className="text-sm text-amber-100/80">
                <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                Opening secure checkout…
              </p>
            ) : (
              <p className="text-sm font-semibold text-amber-200">Click anywhere to subscribe</p>
            )}
            {error && <p role="alert" className="mt-2 text-xs text-red-200">{error}</p>}
          </div>
        )}
        {hasClientAccount && !active && (
          <form
            onSubmit={redeemPromoCode}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            className="mt-4 border-t border-purple-800/30 pt-4"
          >
            <label htmlFor="subscription-promo-code" className="block text-xs text-gray-300">
              Have a 30-day subscription code?
            </label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                id="subscription-promo-code"
                value={promoCode}
                onChange={(event) => setPromoCode(event.target.value.toUpperCase())}
                autoComplete="off"
                maxLength={64}
                required
                className="h-11 min-w-0 flex-1 rounded-full border border-purple-700/50 bg-black/30 px-4 text-sm text-white placeholder:text-gray-500 focus:border-purple-400 focus:outline-none"
                placeholder="Enter code"
              />
              <button type="submit" className="button-link" disabled={redeeming || !promoCode.trim()}>
                {redeeming ? "Redeeming…" : "Redeem Code"}
              </button>
            </div>
            {promoError && <p role="alert" className="mt-2 text-xs text-red-200">{promoError}</p>}
          </form>
        )}
      </div>
    </article>
  );
}
