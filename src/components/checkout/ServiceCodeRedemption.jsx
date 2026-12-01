import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";

export default function ServiceCodeRedemption({
  serviceId,
  serviceName,
  buttonClassName = "px-1 py-0.5 text-sm font-bold text-purple-300 transition-colors hover:text-purple-100",
  containerClassName = "mt-1 flex flex-col items-end",
}) {
  const { user } = useAuth();
  const dialogRef = useRef(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [redeemed, setRedeemed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) {
      dialog.showModal();
      dialog.querySelector("input")?.focus();
    } else if (!open && dialog?.open) {
      dialog.close();
    }
  }, [open]);

  const redeemCode = async (event) => {
    event.preventDefault();
    setRedeeming(true);
    setError("");
    setRedeemed(false);
    try {
      await apiRequest("/api/services/redeem", {
        method: "POST",
        body: { serviceId, code },
      });
      setCode("");
      setRedeemed(true);
      setOpen(false);
      window.dispatchEvent(new Event("service-code-redeemed"));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div className={containerClassName} onClick={(event) => event.stopPropagation()}>
      {user?.role === "client" ? (
        <button
          type="button"
          onClick={() => {
            setError("");
            setOpen(true);
          }}
          className={buttonClassName}
        >
          Redeem Code
        </button>
      ) : (
        <Link
          to="/login?mode=signup"
          className="px-1 py-0.5 text-sm font-bold text-purple-300 transition-colors hover:text-purple-100"
        >
          Redeem Code
        </Link>
      )}
      {redeemed && (
        <p role="status" className="mt-2 text-right text-xs text-green-200">
          Code redeemed. {serviceName} is now in My Orders.
        </p>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby={`service-code-title-${serviceId}`}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === dialogRef.current) setOpen(false);
        }}
        className="w-11/12 max-w-md rounded-2xl border border-purple-700/50 bg-[#12091f] p-0 text-white shadow-2xl backdrop:bg-black/70"
      >
        <form onSubmit={redeemCode} className="p-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 id={`service-code-title-${serviceId}`} className="text-base font-bold">
              Redeem {serviceName} code
            </h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="rounded-full p-1 text-gray-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <label htmlFor={`service-code-${serviceId}`} className="sr-only">
            Redeem code for {serviceName}
          </label>
          <input
            id={`service-code-${serviceId}`}
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            autoComplete="off"
            maxLength={64}
            required
            className="h-11 w-full rounded-full border border-purple-700/50 bg-black/30 px-4 text-sm text-white placeholder:text-gray-500 focus:border-purple-400 focus:outline-none"
            placeholder="Enter code"
          />
          {error && <p role="alert" className="mt-2 text-xs text-red-200">{error}</p>}
          <div className="mt-4 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-sm text-gray-300 hover:text-white"
              disabled={redeeming}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={redeeming || !code.trim()}
              className="rounded-full border border-purple-700/50 bg-purple-900/30 px-3 py-1.5 text-sm font-bold text-purple-200 hover:bg-purple-900/50 disabled:opacity-50"
            >
              {redeeming ? "Redeeming…" : "Redeem"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
