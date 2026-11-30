import { useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "@/api/client";
import PasswordInput from "@/components/PasswordInput";
import CosmicBackground from "@/components/tarot/CosmicBackground";

const fieldClass = "mt-1 w-full rounded-lg border border-purple-800/50 bg-black/50 px-3 py-2.5 text-white";

export default function AccountRecovery() {
  const [purpose, setPurpose] = useState("password");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [step, setStep] = useState("request");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [developmentCode, setDevelopmentCode] = useState("");
  const [recoveredUsername, setRecoveredUsername] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const [helpBusy, setHelpBusy] = useState(false);
  const [helpError, setHelpError] = useState("");
  const [helpMessage, setHelpMessage] = useState("");
  const [helpForm, setHelpForm] = useState({
    name: "",
    dateOfBirth: "",
    lastReadingDate: "",
    readingTopic: "",
    responseEmail: "",
  });

  const requestCode = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest("/api/auth/recovery/request", {
        method: "POST",
        body: { email, purpose },
      });
      setMessage(result.message);
      if (result.developmentCode) setDevelopmentCode(result.developmentCode);
      setStep("verify");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const submitRecovery = async (event) => {
    event.preventDefault();
    if (step === "request") {
      await requestCode();
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest("/api/auth/recovery/complete", {
        method: "POST",
        body: {
          email,
          purpose,
          code,
          ...(purpose === "password" ? { newPassword } : {}),
        },
      });
      setRecoveredUsername(result.username || "");
      setMessage(result.message || "");
      setStep("done");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const submitHelpRequest = async (event) => {
    event.preventDefault();
    setHelpBusy(true);
    setHelpError("");
    setHelpMessage("");
    try {
      const result = await apiRequest("/api/auth/recovery/help", {
        method: "POST",
        body: helpForm,
      });
      setHelpMessage(result.message);
      setHelpForm({
        name: "",
        dateOfBirth: "",
        lastReadingDate: "",
        readingTopic: "",
        responseEmail: "",
      });
    } catch (requestError) {
      setHelpError(requestError.message);
    } finally {
      setHelpBusy(false);
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-10">
      <CosmicBackground />
      <main className="relative z-10 w-full max-w-md rounded-2xl border border-purple-800/40 bg-black/70 p-6 shadow-2xl">
        <Link to="/login" className="button-link">← Back to sign in</Link>
        <h1 className="text-white text-2xl font-bold mt-5">Forgot username or password?</h1>
        <p className="text-gray-400 text-sm mt-2">
          Verify access to the email on your account to recover your username or reset your password.
        </p>

        {step !== "done" ? (
          <form onSubmit={submitRecovery} className="mt-6 flex flex-col gap-4">
            {step === "request" && (
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Recovery option">
                <button
                  type="button"
                  aria-pressed={purpose === "password"}
                  onClick={() => setPurpose("password")}
                  className={`rounded-lg border px-3 py-2 text-sm ${purpose === "password" ? "border-purple-400 bg-purple-900/40 text-white" : "border-purple-900/50 text-gray-400"}`}
                >
                  Reset password
                </button>
                <button
                  type="button"
                  aria-pressed={purpose === "username"}
                  onClick={() => setPurpose("username")}
                  className={`rounded-lg border px-3 py-2 text-sm ${purpose === "username" ? "border-purple-400 bg-purple-900/40 text-white" : "border-purple-900/50 text-gray-400"}`}
                >
                  Find username
                </button>
              </div>
            )}

            <label className="text-gray-300 text-sm">
              Account email
              <input
                required
                type="email"
                autoComplete="email"
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={fieldClass}
                readOnly={step === "verify"}
              />
            </label>

            {step === "verify" && (
              <>
                <label className="text-gray-300 text-sm">
                  8-digit verification code
                  <input
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{8}"
                    maxLength={8}
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    className={fieldClass}
                  />
                </label>
                {purpose === "password" && (
                  <label className="text-gray-300 text-sm">
                    New password
                    <PasswordInput
                      required
                      minLength={8}
                      maxLength={12}
                      pattern="(?=.*[0-9])(?=.*[^A-Za-z0-9\\s]).{8,12}"
                      title="Use 8–12 characters, including at least one number and symbol."
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      className={fieldClass}
                    />
                    <span className="text-gray-500 text-xs">8–12 characters, including a number and symbol.</span>
                  </label>
                )}
              </>
            )}

            {error && <p role="alert" className="rounded-lg border border-red-800/50 bg-red-950/50 p-3 text-red-200 text-sm">{error}</p>}
            {message && <p role="status" className="rounded-lg border border-green-800/50 bg-green-950/40 p-3 text-green-200 text-sm">{message}</p>}
            {developmentCode && (
              <p role="status" className="rounded-lg border border-amber-700/40 bg-amber-950/30 p-3 text-amber-200 text-sm">
                Development email code: <strong className="font-mono">{developmentCode}</strong>
              </p>
            )}

            {step === "request" ? (
              <button type="submit" disabled={busy} className="rounded-full bg-gradient-to-r from-red-900 to-purple-900 py-3 text-white font-semibold disabled:opacity-50">
                {busy ? "Sending…" : "Send verification code"}
              </button>
            ) : (
              <>
                <button type="submit" disabled={busy} className="rounded-full bg-gradient-to-r from-red-900 to-purple-900 py-3 text-white font-semibold disabled:opacity-50">
                  {busy ? "Please wait…" : purpose === "username" ? "Reveal username" : "Reset password"}
                </button>
                <button type="button" disabled={busy} onClick={requestCode} className="text-purple-300 text-sm hover:text-purple-200 disabled:opacity-50">
                  Send a new code
                </button>
              </>
            )}
          </form>
        ) : (
          <div className="mt-6 space-y-4">
            {recoveredUsername ? (
              <p role="status" className="rounded-lg border border-green-800/50 bg-green-950/40 p-3 text-green-200 text-sm">
                Your username is <strong>{recoveredUsername}</strong>.
              </p>
            ) : (
              <p role="status" className="rounded-lg border border-green-800/50 bg-green-950/40 p-3 text-green-200 text-sm">{message}</p>
            )}
            <Link to="/login" className="button-link w-full">Return to sign in</Link>
          </div>
        )}

        <div className="mt-6 border-t border-purple-900/50 pt-4">
          <button
            type="button"
            aria-expanded={showHelp}
            onClick={() => setShowHelp(!showHelp)}
            className="text-purple-300 text-sm font-medium hover:text-purple-200"
          >
            Need Help?
          </button>
          {showHelp && (
            <form onSubmit={submitHelpRequest} className="mt-4 flex flex-col gap-3">
              <p className="text-gray-400 text-xs">
                If you can’t access your account email, send details for manual review. An administrator will contact your new email.
              </p>
              <label className="text-gray-300 text-sm">
                Name on the account
                <input required minLength={2} maxLength={100} value={helpForm.name} onChange={(event) => setHelpForm({ ...helpForm, name: event.target.value })} className={fieldClass} />
              </label>
              <label className="text-gray-300 text-sm">
                Date of birth
                <input required type="date" max={new Date().toISOString().slice(0, 10)} value={helpForm.dateOfBirth} onChange={(event) => setHelpForm({ ...helpForm, dateOfBirth: event.target.value })} className={fieldClass} />
              </label>
              <label className="text-gray-300 text-sm">
                Date of a reading you remember <span className="text-gray-500">(optional)</span>
                <input type="date" max={new Date().toISOString().slice(0, 10)} value={helpForm.lastReadingDate} onChange={(event) => setHelpForm({ ...helpForm, lastReadingDate: event.target.value })} className={fieldClass} />
              </label>
              <label className="text-gray-300 text-sm">
                What the reading was about <span className="text-gray-500">(optional)</span>
                <textarea maxLength={500} rows={3} value={helpForm.readingTopic} onChange={(event) => setHelpForm({ ...helpForm, readingTopic: event.target.value })} className={fieldClass} />
                <span className="text-gray-500 text-xs">Provide a date or a topic so we can review the request.</span>
              </label>
              <label className="text-gray-300 text-sm">
                New email address to contact you
                <input required type="email" autoComplete="email" maxLength={254} value={helpForm.responseEmail} onChange={(event) => setHelpForm({ ...helpForm, responseEmail: event.target.value })} className={fieldClass} />
              </label>
              {helpError && <p role="alert" className="rounded-lg border border-red-800/50 bg-red-950/50 p-3 text-red-200 text-sm">{helpError}</p>}
              {helpMessage && <p role="status" className="rounded-lg border border-green-800/50 bg-green-950/40 p-3 text-green-200 text-sm">{helpMessage}</p>}
              <button type="submit" disabled={helpBusy} className="rounded-full border border-purple-500/50 bg-purple-900/40 py-2.5 text-white font-semibold disabled:opacity-50">
                {helpBusy ? "Submitting…" : "Send help request"}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
