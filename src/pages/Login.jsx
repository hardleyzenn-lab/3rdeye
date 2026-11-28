import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import CosmicBackground from "@/components/tarot/CosmicBackground";
import { useAuth } from "@/lib/AuthContext";

export default function Login() {
  const [mode, setMode] = useState(new URLSearchParams(window.location.search).get("mode") === "signup" ? "signup" : "login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signupCode, setSignupCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { login, signup } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const requestedReturnTo = params.get("returnTo") || "/account";
  const returnTo = requestedReturnTo.startsWith("/") && !requestedReturnTo.startsWith("//")
    ? requestedReturnTo
    : "/account";
  const pendingOrderId = sessionStorage.getItem("3rdeye_pending_order") || "";

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "login") {
        await login({ username, password });
      } else {
        const account = { username, email, password };
        if (signupCode.trim()) account.signupCode = signupCode.trim();
        else if (pendingOrderId) account.paypalOrderId = pendingOrderId;
        else throw new Error("Complete a purchase or enter a one-time signup code to create an account.");
        await signup(account);
        sessionStorage.removeItem("3rdeye_pending_order");
      }
      navigate(returnTo, { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-10">
      <CosmicBackground />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-purple-800/40 bg-black/70 p-6 shadow-2xl">
        <Link to="/" className="text-purple-300 text-sm hover:text-purple-200">← 3rdEye</Link>
        <h1 className="text-white text-2xl font-bold mt-5">{mode === "login" ? "Sign in" : "Create your account"}</h1>
        <p className="text-gray-400 text-sm mt-2">
          {mode === "login" ? "Access your 3rdEye readings and purchases." : "Use your completed checkout or a one-time signup code."}
        </p>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
          <label className="text-gray-300 text-sm">
            Username or email
            <input
              required
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="mt-1 w-full rounded-lg border border-purple-800/50 bg-black/50 px-3 py-2.5 text-white"
            />
          </label>

          {mode === "signup" && (
            <>
              <label className="text-gray-300 text-sm">
                Email
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-purple-800/50 bg-black/50 px-3 py-2.5 text-white"
                />
              </label>
              <label className="text-gray-300 text-sm">
                One-time signup code <span className="text-gray-500">(optional after purchase)</span>
                <input
                  autoComplete="off"
                  value={signupCode}
                  onChange={(event) => setSignupCode(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-purple-800/50 bg-black/50 px-3 py-2.5 text-white"
                />
              </label>
              {!pendingOrderId && !signupCode.trim() && (
                <p className="text-amber-300 text-xs">A completed PayPal purchase or signup code is required.</p>
              )}
            </>
          )}

          <label className="text-gray-300 text-sm">
            Password
            <input
              required
              type="password"
              minLength={mode === "signup" ? 12 : 1}
              maxLength={128}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-purple-800/50 bg-black/50 px-3 py-2.5 text-white"
            />
            {mode === "signup" && <span className="text-gray-500 text-xs">At least 12 characters.</span>}
          </label>

          {error && <p role="alert" className="rounded-lg border border-red-800/50 bg-red-950/50 p-3 text-red-200 text-sm">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-gradient-to-r from-red-900 to-purple-900 py-3 text-white font-semibold disabled:opacity-50"
          >
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        <button
          type="button"
          onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }}
          className="mt-5 w-full text-center text-sm text-purple-300 hover:text-purple-200"
        >
          {mode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}
        </button>
      </div>
    </div>
  );
}
