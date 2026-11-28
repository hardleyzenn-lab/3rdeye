import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { BookOpen, Loader2, LogOut, Receipt, RefreshCw } from "lucide-react";
import CosmicBackground from "@/components/tarot/CosmicBackground";
import ReadingCard from "@/components/tarot/ReadingCard";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";

export default function Account() {
  const { user, isLoadingAuth, logout } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState({ readings: [], purchases: [] });
  const [tab, setTab] = useState("readings");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAccount = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest("/api/readings");
      setData(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) loadAccount();
    else if (!isLoadingAuth) setLoading(false);
  }, [user, isLoadingAuth]);

  if (isLoadingAuth || loading) {
    return (
      <div className="min-h-screen relative flex items-center justify-center">
        <CosmicBackground />
        <Loader2 className="w-8 h-8 text-purple-400 animate-spin relative z-10" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login?returnTo=%2Faccount" replace />;

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/", { replace: true });
    } catch (logoutError) {
      setError(logoutError.message);
    }
  };

  return (
    <div className="min-h-screen relative">
      <CosmicBackground />
      <main className="relative z-10 max-w-2xl mx-auto px-4 py-8">
        <div className="flex items-start justify-between gap-4 mb-8">
          <div>
            <Link to="/" className="text-gray-500 hover:text-gray-300 text-sm">← 3rdEye</Link>
            <h1 className="text-2xl font-bold text-white mt-3">
              Welcome back{user.username ? `, ${user.username}` : ""}
            </h1>
            <p className="text-gray-400 text-sm mt-1">{user.email}</p>
          </div>
          <button onClick={handleLogout} className="flex items-center gap-2 text-gray-400 hover:text-white text-sm">
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>

        {user.role === "admin" && (
          <a href="/admin" className="inline-flex mb-5 text-purple-300 hover:text-purple-200 text-sm underline">
            Open admin fulfillment portal →
          </a>
        )}

        <div className="flex gap-2 mb-5">
          <button
            onClick={() => setTab("readings")}
            className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${tab === "readings" ? "border-purple-500 bg-purple-900/40 text-white" : "border-purple-800/30 text-gray-400"}`}
          >
            <BookOpen className="w-4 h-4" /> My readings
          </button>
          <button
            onClick={() => setTab("orders")}
            className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${tab === "orders" ? "border-purple-500 bg-purple-900/40 text-white" : "border-purple-800/30 text-gray-400"}`}
          >
            <Receipt className="w-4 h-4" /> My orders
          </button>
          <button onClick={loadAccount} className="ml-auto p-2 text-gray-400 hover:text-white" aria-label="Refresh account">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {error && <p role="alert" className="mb-4 rounded-lg border border-red-800/40 bg-red-950/40 p-3 text-red-200 text-sm">{error}</p>}

        {tab === "readings" && (
          data.readings.length ? (
            <div className="flex flex-col gap-4">
              {data.readings.map((reading) => <ReadingCard key={reading.id} reading={reading} />)}
            </div>
          ) : (
            <div className="rounded-2xl border border-purple-800/30 bg-white/5 p-8 text-center">
              <p className="text-gray-300">Your published readings will appear here.</p>
              <p className="text-gray-500 text-sm mt-2">A reader assigns each purchased reading through the fulfillment portal.</p>
              <Link to="/offers" className="inline-block mt-5 text-purple-300 underline">Browse services</Link>
            </div>
          )
        )}

        {tab === "orders" && (
          data.purchases.length ? (
            <div className="flex flex-col gap-3">
              {data.purchases.map((purchase) => (
                <article key={purchase.orderId} className="rounded-2xl border border-purple-800/30 bg-white/5 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-white font-semibold">{purchase.serviceName}</h2>
                      <p className="text-gray-500 text-xs mt-1">Order {purchase.orderId}</p>
                    </div>
                    <p className="text-amber-300 font-bold">${Number(purchase.amount).toFixed(2)} {purchase.currency}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-3 text-xs">
                    <span className="rounded-full border border-green-800/50 bg-green-950/30 px-2.5 py-1 text-green-300">Payment confirmed</span>
                    <span className="rounded-full border border-purple-800/40 px-2.5 py-1 text-gray-300">
                      Fulfillment: {purchase.fulfillmentStatus.replace("_", " ")}
                    </span>
                    {purchase.hasReading && <span className="rounded-full border border-blue-800/40 px-2.5 py-1 text-blue-300">Reading published</span>}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-purple-800/30 bg-white/5 p-8 text-center">
              <p className="text-gray-300">No purchases yet.</p>
              <Link to="/offers" className="inline-block mt-4 text-purple-300 underline">Browse services</Link>
            </div>
          )
        )}
      </main>
    </div>
  );
}
