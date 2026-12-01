import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { BookOpen, CalendarDays, Clock3, Loader2, LockKeyhole, MapPin, Pencil, Receipt, RefreshCw, Save, Search, Sparkles, UserRound, X } from "lucide-react";
import CosmicBackground from "@/components/tarot/CosmicBackground";
import ReadingCard from "@/components/tarot/ReadingCard";
import { getZodiacSign } from "@/components/tarot/tarotData";
import LayoutReading from "@/components/tarot/LayoutReading";
import StickyCTA from "@/components/tarot/StickyCTA";
import ServiceCatalog from "@/components/checkout/ServiceCatalog";
import ServiceCodeRedemption from "@/components/checkout/ServiceCodeRedemption";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";
import PasswordInput from "@/components/PasswordInput";

const STANDARD_SPREAD_CARD_COUNTS = [3, 5];
const TEN_CARD_SPREAD_CARD_COUNTS = [10];

function PersonalDetailsEditor({ profile, onSave, onCancel }) {
  const alreadyConsented = profile?.consent === true || Boolean(profile?.date_of_birth && profile?.location);
  const [form, setForm] = useState({
    date_of_birth: profile?.date_of_birth || "",
    full_birth_name: profile?.full_birth_name || "",
    married_name: profile?.married_name || "",
    birth_time: profile?.birth_time || "Unknown",
    consent: alreadyConsented,
  });
  const [locationQuery, setLocationQuery] = useState(profile?.location || "");
  const [selectedLocation, setSelectedLocation] = useState(() => (
    profile?.location && profile?.locationId
      ? { id: profile.locationId, label: profile.location }
      : null
  ));
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const query = locationQuery.trim();
    if (query.length < 2 || selectedLocation?.label === query) {
      setSuggestions([]);
      setSearching(false);
      return undefined;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      setError("");
      try {
        const result = await apiRequest(`/api/locations/search?q=${encodeURIComponent(query)}`);
        if (active) setSuggestions(result.locations);
      } catch (searchError) {
        if (active) setError(searchError.message);
      } finally {
        if (active) setSearching(false);
      }
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [locationQuery, selectedLocation]);

  const updateForm = (updates) => {
    setForm((current) => ({ ...current, ...updates }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (!selectedLocation) {
      setError("Choose a birth location from the search results.");
      return;
    }

    setSaving(true);
    try {
      const result = await apiRequest("/api/readings/profile", {
        method: "PUT",
        body: {
          ...form,
          birth_time: form.birth_time || "Unknown",
          consent: alreadyConsented || form.consent,
          location: selectedLocation.label,
          locationId: selectedLocation.id,
        },
      });
      onSave(result.profile);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  const inputClass = "mt-1 h-11 w-full rounded-lg border border-purple-800/40 bg-black/20 px-3 text-sm text-white placeholder:text-gray-500 focus:border-purple-600 focus:outline-none";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="account-date-of-birth" className="text-xs text-gray-400">
          Date of birth
        </label>
        <input
          id="account-date-of-birth"
          type="date"
          required
          max={new Date().toISOString().slice(0, 10)}
          value={form.date_of_birth}
          onChange={(event) => updateForm({ date_of_birth: event.target.value })}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="account-full-birth-name" className="text-xs text-gray-400">
          Full birth name
        </label>
        <input
          id="account-full-birth-name"
          value={form.full_birth_name}
          onChange={(event) => updateForm({ full_birth_name: event.target.value })}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="account-married-name" className="text-xs text-gray-400">
          Current / married name
        </label>
        <input
          id="account-married-name"
          value={form.married_name}
          onChange={(event) => updateForm({ married_name: event.target.value })}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="account-birth-time" className="text-xs text-gray-400">
          Birth time
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="account-birth-time"
            type="time"
            value={form.birth_time === "Unknown" ? "" : form.birth_time}
            disabled={form.birth_time === "Unknown"}
            onChange={(event) => updateForm({ birth_time: event.target.value })}
            className={`${inputClass} mt-0 flex-1`}
          />
          <button
            type="button"
            onClick={() => updateForm({ birth_time: form.birth_time === "Unknown" ? "" : "Unknown" })}
            className="rounded-lg border border-purple-800/40 px-3 text-xs text-gray-300 hover:bg-white/10"
          >
            {form.birth_time === "Unknown" ? "Unknown" : "Set unknown"}
          </button>
        </div>
      </div>
      <div className="relative">
        <label htmlFor="account-birth-location" className="text-xs text-gray-400">
          Birth location
        </label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <input
            id="account-birth-location"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-controls="account-birth-location-results"
            aria-expanded={suggestions.length > 0}
            autoComplete="off"
            placeholder="Search for a city"
            value={locationQuery}
            onChange={(event) => {
              setLocationQuery(event.target.value);
              setSelectedLocation(null);
              setSuggestions([]);
              setError("");
            }}
            className={`${inputClass} pl-10`}
          />
          {searching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-purple-300" />}
        </div>
        {suggestions.length > 0 && (
          <ul
            id="account-birth-location-results"
            role="listbox"
            className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-xl border border-purple-800/40 bg-[#12091f] shadow-2xl"
          >
            {suggestions.map((location) => (
              <li key={location.id} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={selectedLocation?.id === location.id}
                  onClick={() => {
                    setSelectedLocation(location);
                    setLocationQuery(location.label);
                    setSuggestions([]);
                  }}
                  className="w-full border-b border-purple-900/20 px-4 py-3 text-left text-sm text-gray-200 last:border-0 hover:bg-purple-900/30"
                >
                  {location.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        {selectedLocation && <p className="mt-2 text-xs text-green-300">Selected: {selectedLocation.label}</p>}
      </div>

      {!alreadyConsented && (
        <label className="flex items-start gap-2 text-xs leading-relaxed text-gray-400">
          <input
            type="checkbox"
            required
            checked={form.consent}
            onChange={(event) => updateForm({ consent: event.target.checked })}
            className="mt-0.5 accent-purple-600"
          />
          I consent to receiving a tarot reading for spiritual guidance and entertainment purposes.
        </label>
      )}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}

      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="button-link border-white/10 bg-white/5 text-gray-300 hover:bg-white/10"
        >
          <X className="h-4 w-4" /> Cancel
        </button>
        <button
          type="submit"
          disabled={saving || searching}
          className="button-link border-purple-700/40 bg-purple-900/40 text-purple-100 hover:bg-purple-800/50 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save details
        </button>
      </div>
    </form>
  );
}

function AccountIdentityEditor({ user, onSave, onCancel }) {
  const [form, setForm] = useState({
    username: user.username || "",
    email: user.email || "",
    currentPassword: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const result = await apiRequest("/api/account/profile", {
        method: "PUT",
        body: form,
      });
      onSave(result.user);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  const inputClass = "mt-1 h-11 w-full rounded-lg border border-purple-800/40 bg-black/20 px-3 text-sm text-white placeholder:text-gray-500 focus:border-purple-600 focus:outline-none";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <label htmlFor="account-username" className="block text-xs text-gray-400">
        Username
        <input
          id="account-username"
          required
          minLength={3}
          maxLength={32}
          pattern="[a-zA-Z0-9_.-]{3,32}"
          title="Use 3–32 letters, numbers, periods, underscores, or hyphens."
          autoComplete="username"
          value={form.username}
          onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))}
          className={inputClass}
        />
      </label>

      <label htmlFor="account-email" className="block text-xs text-gray-400">
        Email address
        <input
          id="account-email"
          required
          type="email"
          maxLength={254}
          autoComplete="email"
          value={form.email}
          onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
          className={inputClass}
        />
      </label>

      <label htmlFor="account-current-password" className="block text-xs text-gray-400">
        Current password
        <PasswordInput
          id="account-current-password"
          required
          maxLength={128}
          autoComplete="current-password"
          value={form.currentPassword}
          onChange={(event) => setForm((current) => ({ ...current, currentPassword: event.target.value }))}
          className={inputClass}
        />
      </label>

      <p className="text-xs text-gray-500">Your updated username and email apply immediately to sign-in and account recovery.</p>
      {error && <p role="alert" className="rounded-lg border border-red-800/40 bg-red-950/40 p-3 text-sm text-red-200">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={saving}
          className="button-link border-purple-700/40 bg-purple-900/40 text-purple-100 hover:bg-purple-800/50 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save account details
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="button-link border-white/10 bg-white/5 text-gray-300 hover:bg-white/10"
        >
          <X className="h-4 w-4" /> Cancel
        </button>
      </div>
    </form>
  );
}

export default function Account() {
  const { user, isLoadingAuth, logout, updateUser } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState({
    profile: null,
    readings: [],
    purchases: [],
    readingQuota: null,
    availableReadingCredits: 0,
    availableTenCardReadingCredits: 0,
    unlimitedReadingAccess: false,
  });
  const [tab, setTab] = useState("readings");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingAccount, setEditingAccount] = useState(false);
  const [accountNotice, setAccountNotice] = useState("");
  const [editingDetails, setEditingDetails] = useState(false);
  const [profileNotice, setProfileNotice] = useState("");

  const accountId = user?.id;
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
    if (accountId) loadAccount();
    else if (!isLoadingAuth) setLoading(false);
    const refreshAccount = () => {
      if (accountId) loadAccount();
    };
    window.addEventListener("service-code-redeemed", refreshAccount);
    return () => window.removeEventListener("service-code-redeemed", refreshAccount);
  }, [accountId, isLoadingAuth]);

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

  const personalDetails = data.profile || data.readings.find((reading) => (
    reading.date_of_birth || reading.location || reading.full_birth_name || reading.married_name || reading.birth_time
  ));
  const myReadings = data.readings.filter((reading) => reading.isThreeCardReading);
  const readerReadings = data.readings.filter((reading) => reading.isReaderReading);
  const canUseExtendedReadings = data.unlimitedReadingAccess || data.availableReadingCredits > 0;
  const canUseTenCardReadings = data.availableTenCardReadingCredits > 0;
  const birthDate = personalDetails?.date_of_birth
    ? new Date(`${personalDetails.date_of_birth}T00:00:00`)
    : null;
  const formattedBirthDate = birthDate && !Number.isNaN(birthDate.getTime())
    ? birthDate.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
    : "";
  const detailItems = [
    { label: "Full birth name", value: personalDetails?.full_birth_name, icon: UserRound },
    { label: "Current / married name", value: personalDetails?.married_name, icon: UserRound },
    { label: "Sun sign", value: personalDetails?.date_of_birth ? getZodiacSign(personalDetails.date_of_birth) : "", icon: Sparkles },
    { label: "Date of birth", value: formattedBirthDate, icon: CalendarDays },
    { label: "Birth location", value: personalDetails?.location, icon: MapPin },
    { label: "Birth time", value: personalDetails?.birth_time, icon: Clock3 },
  ];
  const handleProfileSave = (profile) => {
    setData((current) => ({ ...current, profile }));
    setEditingDetails(false);
    setProfileNotice("Personal details updated.");
  };
  const handleExtendedReadingSaved = ({
    availableReadingCredits,
    availableTenCardReadingCredits,
    unlimitedReadingAccess,
    savedReading,
  }) => {
    setData((current) => ({
      ...current,
      availableReadingCredits,
      availableTenCardReadingCredits: availableTenCardReadingCredits ?? current.availableTenCardReadingCredits,
      unlimitedReadingAccess: unlimitedReadingAccess ?? current.unlimitedReadingAccess,
      readings: [
        savedReading,
        ...current.readings.filter((reading) => reading.paymentOrderId !== savedReading.paymentOrderId),
      ],
      purchases: current.purchases.map((purchase) => (
        purchase.orderId === savedReading.paymentOrderId
          ? { ...purchase, fulfillmentStatus: "fulfilled", hasReading: true }
          : purchase
      )),
    }));
  };

  return (
    <div className="min-h-screen relative">
      <CosmicBackground />
      <StickyCTA
        onHome={() => navigate("/")}
        onDrawCard={() => navigate("/?start=category")}
        onSignOut={handleLogout}
      />
      <main className="relative z-10 max-w-2xl mx-auto px-4 pb-8 pt-20">
        <div className="mb-8">
          <div>
            <h1 className="text-2xl font-bold text-white mt-3">
              Welcome back{user.username ? `, ${user.username}` : ""}
            </h1>
            <p className="text-gray-400 text-sm mt-1">{user.email}</p>
          </div>
        </div>

        {user.role === "admin" && (
          <a href="/admin" className="button-link mb-5">
            Open admin fulfillment portal →
          </a>
        )}

        <details className="mb-6 rounded-2xl border border-purple-800/30 bg-white/5 p-5">
          <summary className="cursor-pointer text-lg font-semibold text-white">
            Account and Personal Details
          </summary>
          <section className="mt-4 border-t border-purple-800/30 pt-4">
            <div className="mb-4 flex items-start justify-between gap-3">
              <h2 className="text-base font-semibold text-white">Account details</h2>
              {!editingAccount && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountNotice("");
                    setEditingAccount(true);
                  }}
                  className="button-link border-purple-700/40 bg-purple-900/30 px-3 text-sm text-purple-100 hover:bg-purple-800/40"
                >
                  <Pencil className="h-4 w-4" /> Edit account
                </button>
              )}
            </div>
            {accountNotice && !editingAccount && (
              <p role="status" className="mb-3 text-sm text-green-300">{accountNotice}</p>
            )}
            {editingAccount ? (
              <AccountIdentityEditor
                user={user}
                onSave={(updatedUser) => {
                  updateUser(updatedUser);
                  setEditingAccount(false);
                  setAccountNotice("Account details updated.");
                }}
                onCancel={() => setEditingAccount(false)}
              />
            ) : (
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-gray-500">Username</dt>
                  <dd className="mt-1 break-words text-sm text-gray-200">{user.username}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Email address</dt>
                  <dd className="mt-1 break-words text-sm text-gray-200">{user.email}</dd>
                </div>
              </dl>
            )}
          </section>

          <section className="mt-6 border-t border-purple-800/30 pt-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">Personal details</h2>
                <p className="mt-1 text-xs text-gray-500">Saved to your account for future readings</p>
              </div>
              {!editingDetails && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileNotice("");
                    setEditingDetails(true);
                  }}
                  className="button-link border-purple-700/40 bg-purple-900/30 px-3 text-sm text-purple-100 hover:bg-purple-800/40"
                >
                  <Pencil className="h-4 w-4" /> {personalDetails ? "Edit details" : "Add details"}
                </button>
              )}
            </div>
            {profileNotice && !editingDetails && (
              <p role="status" className="mb-3 text-sm text-green-300">{profileNotice}</p>
            )}
            {editingDetails ? (
              <PersonalDetailsEditor
                profile={personalDetails}
                onSave={handleProfileSave}
                onCancel={() => setEditingDetails(false)}
              />
            ) : personalDetails ? (
              <dl className="grid gap-4 sm:grid-cols-2">
                {detailItems.map(({ label, value, icon: Icon }) => (
                  <div key={label} className="flex min-w-0 items-start gap-3">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-purple-300" />
                    <div className="min-w-0">
                      <dt className="text-xs text-gray-500">{label}</dt>
                      <dd className="mt-1 break-words text-sm text-gray-200">
                        {value || "Not provided"}
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-sm text-gray-400">
                Your birth details will appear here after you add them.
              </p>
            )}
          </section>
        </details>

        <div className="flex flex-wrap gap-2 mb-5">
          <button
            onClick={() => setTab("readings")}
            className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${tab === "readings" ? "border-purple-500 bg-purple-900/40 text-white" : "border-purple-800/30 text-gray-400"}`}
          >
            <BookOpen className="w-4 h-4" /> My Free Readings
          </button>
          <button
            onClick={() => setTab("reader-readings")}
            className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${tab === "reader-readings" ? "border-purple-500 bg-purple-900/40 text-white" : "border-purple-800/30 text-gray-400"}`}
          >
            <Sparkles className="w-4 h-4" /> My Readings
          </button>
          <button
            onClick={() => setTab("spreads")}
            className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${tab === "spreads" ? "border-purple-500 bg-purple-900/40 text-white" : "border-purple-800/30 text-gray-400"}`}
          >
            {canUseExtendedReadings
              ? <Sparkles className="w-4 h-4" />
              : <LockKeyhole className="w-4 h-4" />}
            Automated Extended Readings
          </button>
          <button
            onClick={() => setTab("ten-card")}
            className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${tab === "ten-card" ? "border-purple-500 bg-purple-900/40 text-white" : "border-purple-800/30 text-gray-400"}`}
          >
            {canUseTenCardReadings
              ? <Sparkles className="w-4 h-4" />
              : <LockKeyhole className="w-4 h-4" />}
            10 Card Spread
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

        {tab === "spreads" && data.unlimitedReadingAccess && (
          <p role="status" className="mb-4 rounded-xl border border-green-800/40 bg-green-950/20 px-4 py-3 text-sm text-green-200">
            Unlimited automated extended readings are enabled for your account.
          </p>
        )}

        {tab === "spreads" && (canUseExtendedReadings ? (
          <LayoutReading
            cardCounts={STANDARD_SPREAD_CARD_COUNTS}
            onCreditUsed={handleExtendedReadingSaved}
          />
        ) : (
          <section className="rounded-2xl border border-purple-800/30 bg-white/5 p-8 text-center">
            <LockKeyhole className="mx-auto h-8 w-8 text-purple-300" />
            <h2 className="mt-3 text-lg font-semibold text-white">Automated Extended Readings are locked</h2>
            <p className="mt-2 text-sm text-gray-400">
              An available reading credit is required to draw an extended spread.
            </p>
            <ServiceCodeRedemption
              serviceId="automated-extended-reading"
              serviceName="Automated Extended Reading"
              buttonClassName="button-link border-purple-700/40 bg-purple-900/30 px-5 text-purple-100 hover:bg-purple-800/40"
              containerClassName="mt-5 flex flex-col items-center"
            />
          </section>
        ))}

        {tab === "ten-card" && (canUseTenCardReadings ? (
          <LayoutReading
            cardCounts={TEN_CARD_SPREAD_CARD_COUNTS}
            heading="10 Card Spread"
            onCreditUsed={handleExtendedReadingSaved}
          />
        ) : (
          <section className="rounded-2xl border border-purple-800/30 bg-white/5 p-8 text-center">
            <LockKeyhole className="mx-auto h-8 w-8 text-purple-300" />
            <h2 className="mt-3 text-lg font-semibold text-white">10 Card Spread is locked</h2>
            <p className="mt-2 text-sm text-gray-400">
              A separate 10-card reading credit is required to draw this spread.
            </p>
            <div className="mt-5">
              <ServiceCatalog
                serviceId="automated-extended-reading"
                readingCreditType="ten_card"
                checkoutButtonOnly
                checkoutButtonLabel="Purchase 10-card credit"
              />
            </div>
          </section>
        ))}

        {tab === "readings" && data.readingQuota && (
          <p role="status" className="mb-4 rounded-xl border border-purple-800/30 bg-white/5 px-4 py-3 text-sm text-gray-300">
            {data.readingQuota.unlimited
              ? "Your account credit removes the free three-card reading limit."
              : `Free account: ${data.readingQuota.saved}/${data.readingQuota.limit} readings saved. Your newest five are kept; the oldest is replaced when you save another.`}
          </p>
        )}

        {tab === "readings" && (
          myReadings.length ? (
            <div className="flex flex-col gap-4">
              {myReadings.map((reading) => <ReadingCard key={reading.id} reading={reading} />)}
            </div>
          ) : (
            <div className="rounded-2xl border border-purple-800/30 bg-white/5 p-8 text-center">
              <p className="text-gray-300">Your saved readings will appear here.</p>
              <p className="text-gray-500 text-sm mt-2">Complete a three-card reading while signed in to save it.</p>
              <Link to="/offers" className="button-link mt-5">Browse services</Link>
            </div>
          )
        )}

        {tab === "reader-readings" && (
          readerReadings.length ? (
            <div className="flex flex-col gap-4">
              {readerReadings.map((reading) => <ReadingCard key={reading.id} reading={reading} />)}
            </div>
          ) : (
            <div className="rounded-2xl border border-purple-800/30 bg-white/5 p-8 text-center">
              <p className="text-gray-300">No reader readings yet.</p>
              <p className="mt-2 text-sm text-gray-500">Readings published for your account by a reader will appear here.</p>
            </div>
          )
        )}

        {tab === "orders" && (
          <div className="flex flex-col gap-8">
            <section>
              <h2 className="mb-4 text-lg font-semibold text-white">My orders</h2>
              {data.purchases.length ? (
                <div className="flex flex-col gap-3">
                  {data.purchases.map((purchase) => (
                    <article key={purchase.orderId} className="rounded-2xl border border-purple-800/30 bg-white/5 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-white font-semibold">{purchase.serviceName}</h3>
                          <p className="text-gray-500 text-xs mt-1">Order {purchase.orderId}</p>
                        </div>
                        <p className="text-amber-300 font-bold">
                          {purchase.subscriptionId
                            ? "Included"
                            : `$${Number(purchase.amount).toFixed(2)} ${purchase.currency}`}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 mt-3 text-xs">
                        <span className="rounded-full border border-green-800/50 bg-green-950/30 px-2.5 py-1 text-green-300">Payment confirmed</span>
                        <span className="rounded-full border border-purple-800/40 px-2.5 py-1 text-gray-300">
                          Fulfillment: {purchase.fulfillmentStatus.replace("_", " ")}
                        </span>
                        {purchase.subscriptionId && purchase.expiresAt && (
                          <span className="rounded-full border border-amber-800/40 px-2.5 py-1 text-amber-200">
                            Credit expires {new Date(purchase.expiresAt).toLocaleDateString()}
                          </span>
                        )}
                        {purchase.hasReading && <span className="rounded-full border border-blue-800/40 px-2.5 py-1 text-blue-300">Reading published</span>}
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-purple-800/30 bg-white/5 p-8 text-center">
                  <p className="text-gray-300">No purchases yet.</p>
                </div>
              )}
            </section>

            <section>
              <h2 className="mb-1 text-lg font-semibold text-white">Available services</h2>
              <p className="mb-4 text-sm text-gray-400">Choose a service or subscription.</p>
              <div className="mb-5 rounded-2xl border border-purple-800/30 bg-white/5 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-white">🔮 Another Reading</h3>
                    <p className="mt-1 text-xs text-gray-400">Draw again for new guidance</p>
                  </div>
                  <span className="font-bold text-green-400">Free</span>
                </div>
                <Link to="/?start=category" className="button-link mt-4">
                  Start another reading
                </Link>
              </div>
              <ServiceCatalog />
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
