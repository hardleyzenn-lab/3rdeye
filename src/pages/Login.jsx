import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import CosmicBackground from "@/components/tarot/CosmicBackground";
import PasswordInput from "@/components/PasswordInput";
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
        <Link to="/" className="button-link">← 3rd Eye Zenn</Link>
        <h1 className="text-white text-2xl font-bold mt-5">{mode === "login" ? "Sign in" : "Create your account"}</h1>
        <p className="text-gray-400 text-sm mt-2">
          {mode === "login" ? "Access your 3rd Eye Zenn readings and purchases." : "Create a free account to save your readings and purchases."}
        </p>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
          <label className="text-gray-300 text-sm">
            {mode === "login" ? "Username or email" : "Username"}
            <input
              required
              autoComplete="username"
              minLength={mode === "signup" ? 3 : undefined}
              maxLength={mode === "signup" ? 32 : 254}
              pattern={mode === "signup" ? "[a-zA-Z0-9_.\\-]{3,32}" : undefined}
              title={mode === "signup" ? "Use 3–32 letters, numbers, periods, underscores, or hyphens." : undefined}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="mt-1 w-full rounded-lg border border-purple-800/50 bg-black/50 px-3 py-2.5 text-white"
            />
            {mode === "signup" && (
              <span className="text-gray-500 text-xs">3–32 letters, numbers, periods, underscores, or hyphens.</span>
            )}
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
                One-time signup code <span className="text-gray-500">(optional; grants complimentary credit)</span>
                <input
                  autoComplete="off"
                  value={signupCode}
                  onChange={(event) => setSignupCode(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-purple-800/50 bg-black/50 px-3 py-2.5 text-white"
                />
              </label>
            </>
          )}

          <label className="text-gray-300 text-sm">
            Password
            <PasswordInput
              required
              minLength={mode === "signup" ? 8 : 1}
              maxLength={mode === "signup" ? 12 : 128}
              pattern={mode === "signup" ? "(?=.*[0-9])(?=.*[^A-Za-z0-9\\s]).{8,12}" : undefined}
              title={mode === "signup" ? "Use 8–12 characters, including at least one number and symbol." : undefined}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-purple-800/50 bg-black/50 px-3 py-2.5 text-white"
            />
            {mode === "signup" && <span className="text-gray-500 text-xs">8–12 characters, including a number and symbol.</span>}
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

        {mode === "login" && (
          <Link to="/account-recovery" className="block mt-4 text-center text-purple-300 text-sm hover:text-purple-200">
            Forgot username or password?
          </Link>
        )}

        <button
          type="button"
          onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }}
          className="button-link mt-5 w-full text-base"
        >
          {mode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}
        </button>
      </div>
    </div>
  );
}
