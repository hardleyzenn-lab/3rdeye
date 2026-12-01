import React, { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { getZodiacSign } from "./tarotData";
import { Loader2, Volume2, VolumeX, Download, ChevronDown } from "lucide-react";
import { apiRequest } from "@/api/client";
import { generateReading as generateAIReading, saveThreeCardReading } from "@/api/readings";
import SubscriptionPanel from "@/components/checkout/SubscriptionPanel";
import ServiceCodeRedemption from "@/components/checkout/ServiceCodeRedemption";

const PRICING = [
  { label: "Monthly Subscription", price: "$7.77/month", icon: "✦", desc: "Up to 10 extended readings and 1 live chat credit monthly", checkoutId: "monthly-subscription" },
  { label: "Another Reading", price: "Free", icon: "🔮", desc: "Draw again for new guidance" },
  { label: "Automated Extended Reading", price: "$3.69", icon: "✦", desc: "Deep dive into your situation", checkoutId: "automated-extended-reading" },
  { label: "Live Chat", price: "$7.77", icon: "💬", desc: "Real-time chat with a reader", checkoutId: "live-chat" },
  { label: "Both Extended & Live Chats", price: "$17.77", icon: "✦", desc: "Extended reading plus a live chat", checkoutId: "live-chat-extended-reading" },
  { label: "Reading Recorded Live", price: "$27.77", icon: "🎬", desc: "A personalized recorded reading", checkoutId: "recorded-live-presentation" },
  { label: "Live Presentation", price: "$77.77", icon: "🌙", desc: "A private live reading session", checkoutId: "live-reader" },
];

const AVATAR_FRAMES = ["🔮", "✦", "🌙", "⭐", "✦", "🔮", "🌟"];

// Voice options using browser speech synthesis
const VOICE_OPTIONS = [
  { id: "default", label: "Default", rate: 0.9, pitch: 1.0 },
  { id: "deep", label: "Deep & Slow", rate: 0.75, pitch: 0.7 },
  { id: "soft", label: "Soft & Warm", rate: 0.85, pitch: 1.3 },
  { id: "mystic", label: "Mystic", rate: 0.8, pitch: 0.85 },
  { id: "clear", label: "Clear & Bright", rate: 1.0, pitch: 1.5 },
];

function AvatarAnimated({ speaking }) {
  const [frame, setFrame] = useState(0);
  const intervalRef = useRef(null);
  useEffect(() => {
    if (speaking) {
      intervalRef.current = setInterval(() => setFrame((f) => (f + 1) % AVATAR_FRAMES.length), 300);
    } else {
      clearInterval(intervalRef.current);
      setFrame(0);
    }
    return () => clearInterval(intervalRef.current);
  }, [speaking]);
  return (
    <motion.div
      animate={speaking ? { scale: [1, 1.08, 1], opacity: [0.8, 1, 0.8] } : { scale: 1 }}
      transition={{ duration: 0.6, repeat: speaking ? Infinity : 0 }}
      className="w-24 h-24 rounded-full bg-gradient-to-br from-purple-900/60 to-red-900/60 border-2 border-purple-600/40 flex items-center justify-center mb-4 shadow-lg shadow-purple-900/30"
    >
      <span className="text-4xl">{AVATAR_FRAMES[frame]}</span>
    </motion.div>
  );
}

function calcLifePath(dob) {
  if (!dob) return "Unknown";
  const digits = dob.replace(/-/g, "").split("").map(Number);
  let sum = digits.reduce((a, b) => a + b, 0);
  while (sum > 9 && sum !== 11 && sum !== 22 && sum !== 33) {
    sum = String(sum).split("").map(Number).reduce((a, b) => a + b, 0);
  }
  return sum;
}

function downloadFullReading(data, reading, cards, category, subCategory) {
  const username = data.username || "Seeker";
  const name = data.full_birth_name || data.full_name || "Seeker";
  const marriedName = data.married_name ? `\nMarried Name: ${data.married_name}` : "";
  const dob = data.date_of_birth || "Unknown";
  const zodiac = getZodiacSign(dob);
  const lifePath = calcLifePath(dob);
  const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

  // Clean markdown for plain text
  const cleanReading = reading
    .replace(/#{1,6}\s/g, "\n")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .trim();

  const content = [
    "================================================",
    "            3rd Eye Zenn Tarot Reading",
    "       PERSONALIZED TAROT READING & BIRTH CHART",
    "================================================",
    "",
    `Username: ${username}`,
    `Name (Birth): ${name}${marriedName}`,
    `Date of Birth: ${dob}`,
    `Birth Time: ${data.birth_time || "Unknown"}`,
    `Birth Location: ${data.location || "Unknown"}`,
    `Sun Sign (Zodiac): ${zodiac}`,
    `Life Path Number: ${lifePath}`,
    "",
    "------------------------------------------------",
    "  YOUR 3-CARD SPREAD",
    "------------------------------------------------",
    `Card 1 — Root Energy:      ${cards[0].name}`,
    `  ${cards[0].shortMeaning}`,
    "",
    `Card 2 — Movement/Action:  ${cards[1].name}`,
    `  ${cards[1].shortMeaning}`,
    "",
    `Card 3 — Energy Direction: ${cards[2].name}`,
    `  ${cards[2].shortMeaning}`,
    "",
    "------------------------------------------------",
    `  READING — ${category.toUpperCase()}${subCategory ? " · " + subCategory.toUpperCase() : ""}`,
    "------------------------------------------------",
    "",
    cleanReading,
    "",
    "------------------------------------------------",
    "  BIRTH CHART",
    "------------------------------------------------",
    "Sun Sign:     " + zodiac + "  — Core identity & life purpose",
    "Moon Sign:    Requires exact birth time for precision",
    "Rising Sign:  Requires exact birth time for precision",
    "",
    `Life Path Number: ${lifePath}`,
    "  → Reveals your life's purpose and journey",
    "",
    "Jupiter Alignment:",
    "  Planet:    Jupiter — Expansion & Wisdom",
    "  Energy:    Thursday · Abundance · Growth",
    "  Crystals:  Citrine, Amethyst",
    "  Candles:   Green / Gold",
    "  Incense:   Frankincense",
    "",
    "------------------------------------------------",
    "  3RDEYE NOTES",
    "------------------------------------------------",
    "This reading is intended for spiritual guidance",
    "and personal reflection. Trust your intuition.",
    "",
    `Reading Date: ${today}`,
    "",
    "================================================",
    "  3rd Eye Zenn · For entertainment purposes only",
    "================================================",
  ].join("\n");

  const blob = new Blob([content], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `3rd_Eye_Zenn_Reading_${username.replace(/\s+/g, "_")}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function StepReadingSummary({ data, cards, category, subCategory, isAuthenticated, onSave, onBack, onRestart, onUpdateBirthDate }) {
  const [reading, setReading] = useState(data.readingSummary || "");
  const [aiSummary, setAiSummary] = useState(data.readingAiSummary || "");
  const [checkoutState, setCheckoutState] = useState(null);
  const [checkoutError, setCheckoutError] = useState("");
  const [checkoutLoading, setCheckoutLoading] = useState(true);
  const [checkoutBusy, setCheckoutBusy] = useState("");
  const [checkoutActionError, setCheckoutActionError] = useState("");

  const [loading, setLoading] = useState(!data.readingSummary);
  const [generationError, setGenerationError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const [savingReading, setSavingReading] = useState(false);
  const [pendingSavedReading, setPendingSavedReading] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState("default");
  const [showVoicePicker, setShowVoicePicker] = useState(false);
  const utteranceRef = useRef(null);
  const needsDateOfBirth = generationError === "Choose a valid zodiac sign.";

  const username = data.username || "Seeker";

  useEffect(() => {
    if (!data.readingSummary) generateReading();
  }, []);

  const startServiceCheckout = async (serviceId) => {
    if (checkoutBusy) return;
    const checkoutWindow = window.open(
      "about:blank",
      "_blank",
      "popup,width=500,height=700,resizable=yes,scrollbars=yes",
    );
    if (!checkoutWindow) {
      setCheckoutActionError("Allow pop-ups for this site to continue to checkout.");
      return;
    }
    checkoutWindow.opener = null;
    setCheckoutBusy(serviceId);
    setCheckoutActionError("");
    try {
      const order = await apiRequest("/api/paypal/orders", {
        method: "POST",
        body: { serviceId, accountPurchase: Boolean(checkoutState?.user) },
      });
      if (!order.approveUrl) {
        throw new Error("PayPal did not provide a checkout link. Please try again.");
      }
      checkoutWindow.location.replace(order.approveUrl);
    } catch (requestError) {
      checkoutWindow.close();
      setCheckoutActionError(requestError.message);
    } finally {
      setCheckoutBusy("");
    }
  };

  useEffect(() => {
    let active = true;
    apiRequest("/api/bootstrap")
      .then((state) => {
        if (active) setCheckoutState(state);
      })
      .catch((error) => {
        if (active) setCheckoutError(error.message);
      })
      .finally(() => {
        if (active) setCheckoutLoading(false);
      });
    return () => { active = false; };
  }, []);

  const getCategoryContext = () => {
    if (category === "love") return `Love reading — sub-category: ${subCategory || "relationship"}. Focus on emotional connections and romantic dynamics.`;
    if (category === "career") return `Career reading — sub-category: ${subCategory || "general"}. Focus on professional growth and workplace dynamics.`;
    if (category === "money") return `Money reading — sub-category: ${subCategory || "general"}. Focus on financial energy and opportunities.`;
    if (category === "general") return `General Guidance — Celtic spread based on Jupiter alignment. Focus on expansion, wisdom, and big-picture spiritual purpose. Reference Jupiter's role: expansion & wisdom, Thursday energy, green/gold candle, citrine/amethyst crystals, frankincense.`;
    return "";
  };

  const saveReading = async (readingData) => {
    setSavingReading(true);
    setSaveError("");
    setSaveNotice("");
    try {
      const savePayload = {
        ...readingData,
        date_of_birth: readingData.date_of_birth || data.date_of_birth,
        full_birth_name: data.full_birth_name || readingData.full_birth_name || "",
        married_name: data.married_name || readingData.married_name || "",
        birth_time: data.birth_time || readingData.birth_time || "Unknown",
        consent: data.consent === true || readingData.consent === true,
        location: readingData.location || data.location,
        locationId: readingData.locationId || data.locationId,
        // Older API versions require a meaning field, so send the card name instead of its definition.
        cards: readingData.cards.map(({ name, image }) => ({
          name,
          meaning: name,
          shortMeaning: "",
          image,
        })),
        readingText: readingData.aiSummary,
      };
      const result = await saveThreeCardReading(savePayload);
      setPendingSavedReading(null);
      setSaveNotice(
        result.replacedOldest
          ? "Saved to My Readings. Your free account keeps its five newest readings."
          : "Saved to My Readings."
      );
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setSavingReading(false);
    }
  };

  const generateReading = async () => {
    const zodiac = getZodiacSign(data.date_of_birth);
    const lifePath = calcLifePath(data.date_of_birth);
    setGenerationError("");
    try {
      const result = await generateAIReading({
        kind: "spread",
        username,
        category,
        subCategory,
        zodiac,
        lifePath,
        context: getCategoryContext(),
        cards: cards.map(({ name, meaning }) => ({ name, meaning })),
      });
      const aiSummaryMatch = result.match(/AI_SUMMARY:([\s\S]*?)(?=SORA_SCENE:|$)/);
      const readingText = result.split(/AI_SUMMARY:/)[0].trim();
      const aiSummaryText = aiSummaryMatch?.[1]?.trim() || "";
      setReading(readingText);
      setAiSummary(aiSummaryText);
      onSave?.(readingText, aiSummaryText);
      if (isAuthenticated) {
        const savedReading = {
          category,
          subCategory,
          cards: cards.map(({ name, image }) => ({
            name,
            image,
          })),
          aiSummary: aiSummaryText,
        };
        setPendingSavedReading(savedReading);
        await saveReading(savedReading);
      }
    } catch (error) {
      setGenerationError(error.message);
    } finally {
      setLoading(false);
    }
  };

  const speak = () => {
    if (!aiSummary) return;
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const voice = VOICE_OPTIONS.find((v) => v.id === selectedVoice) || VOICE_OPTIONS[0];
      const utterance = new SpeechSynthesisUtterance(aiSummary);
      utterance.rate = voice.rate;
      utterance.pitch = voice.pitch;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    }
  };

  const stopSpeak = () => { window.speechSynthesis?.cancel(); setSpeaking(false); };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex flex-col items-center py-10 px-5"
    >
      <button onClick={onBack} className="self-start mb-6 min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 hover:bg-purple-800/50 transition-colors flex items-center gap-2 text-base font-semibold">
        ← Back
      </button>

      <div className="text-3xl mb-4 opacity-70">✦</div>
      <h2 className="text-2xl md:text-3xl font-bold text-white mb-2 text-center">Your Reading</h2>
      <p className="text-gray-500 text-sm mb-6 text-center">
        For {username}
        {data.date_of_birth ? ` · ${getZodiacSign(data.date_of_birth)}` : ""}
        {data.date_of_birth ? ` · Life Path ${calcLifePath(data.date_of_birth)}` : ""}
      </p>

      <AvatarAnimated speaking={speaking} />

      {/* Voice controls */}
      {!loading && aiSummary && (
        <div className="flex flex-col items-center gap-2 mb-6 w-full max-w-md">
          <div className="flex gap-2">
            <motion.button
              whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
              onClick={speaking ? stopSpeak : speak}
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-purple-900/40 border border-purple-700/40 text-purple-300 text-sm hover:bg-purple-900/60 transition-all"
            >
              {speaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {speaking ? "Stop" : "Hear Your Reading"}
            </motion.button>
            <button
              onClick={() => setShowVoicePicker(!showVoicePicker)}
              className="flex items-center gap-1 px-3 py-2 rounded-full bg-white/5 border border-purple-800/30 text-gray-400 text-xs hover:bg-white/10 transition-all"
            >
              Voice <ChevronDown className="w-3 h-3" />
            </button>
          </div>
          {showVoicePicker && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-wrap gap-2 justify-center"
            >
              {VOICE_OPTIONS.map((v) => (
                <button
                  key={v.id}
                  onClick={() => { setSelectedVoice(v.id); setShowVoicePicker(false); }}
                  className={`px-3 py-1.5 rounded-full text-xs border transition-all ${
                    selectedVoice === v.id
                      ? "bg-purple-700/60 border-purple-500/60 text-white"
                      : "bg-white/5 border-purple-800/30 text-gray-400 hover:bg-white/10"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </motion.div>
          )}
          <p className="text-gray-700 text-xs">Reads the AI Summary aloud</p>
        </div>
      )}

      {/* Cards — clearly visible */}
      <div className="flex gap-4 mb-8 justify-center w-full max-w-md">
        {cards.map((card, i) => (
          <div key={i} className="flex flex-col items-center flex-1">
            <div className="w-full max-w-[90px] aspect-[2/3] rounded-xl overflow-hidden border-2 border-amber-500/60 shadow-lg shadow-amber-900/30 mx-auto">
              <img src={card.image} alt={card.name} className="w-full h-full object-cover" />
            </div>
            <p className="text-amber-400/90 text-xs mt-2 font-bold text-center">{["Root", "Action", "Direction"][i]}</p>
            <p className="text-gray-400 text-[10px] text-center mt-0.5 leading-tight">{card.name}</p>
          </div>
        ))}
      </div>

      {/* AI Summary */}
      {!loading && aiSummary && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md mb-6 rounded-2xl border border-amber-700/40 bg-gradient-to-br from-amber-950/60 to-purple-950/60 p-5 shadow-lg"
        >
          <p className="text-amber-300 text-xs font-semibold uppercase tracking-widest mb-2">✦ AI Summary</p>
          <p className="text-gray-100 text-sm leading-relaxed">{aiSummary}</p>
        </motion.div>
      )}

      {isAuthenticated && (savingReading || saveError || saveNotice) && (
        <div
          role={saveError ? "alert" : "status"}
          className={`w-full max-w-md mb-6 rounded-xl border p-4 text-sm ${
            saveError
              ? "border-red-800/50 bg-red-950/40 text-red-200"
              : "border-green-800/40 bg-green-950/30 text-green-200"
          }`}
        >
          {savingReading && <p>Saving this reading to your account…</p>}
          {saveError && (
            <>
              <p>This reading was generated, but could not be saved: {saveError}</p>
              <button
                type="button"
                onClick={() => pendingSavedReading && saveReading(pendingSavedReading)}
                disabled={savingReading || !pendingSavedReading}
                className="button-link mt-3 border-red-500/40 bg-red-900/30 text-red-100 hover:bg-red-800/40 disabled:opacity-50"
              >
                Retry saving
              </button>
            </>
          )}
          {saveNotice && <p>{saveNotice}</p>}
        </div>
      )}



      {/* Loading state */}
      {loading && (
        <div className="flex flex-col items-center gap-4 py-12">
          <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
          <p className="text-gray-500 text-sm">The cards are speaking…</p>
        </div>
      )}
      {generationError && (
        <div role="alert" className="w-full max-w-md rounded-xl border border-red-800/50 bg-red-950/40 p-4 text-red-200 text-sm">
          <p>
            {needsDateOfBirth
              ? "We need your details for the best reading. Please update your date of birth."
              : generationError}
          </p>
          <button
            onClick={needsDateOfBirth
              ? onUpdateBirthDate
              : () => { setLoading(true); generateReading(); }}
            className="button-link mt-3 border-red-500/40 bg-red-900/30 text-red-100 hover:bg-red-800/40"
          >
            {needsDateOfBirth ? "Update DOB" : "Try again"}
          </button>
        </div>
      )}

      {/* Download Full Reading */}
      {!loading && !generationError && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="w-full max-w-md mt-2 mb-2"
        >
          <button
            onClick={() => downloadFullReading(data, reading, cards, category, subCategory)}
            className="w-full flex items-center justify-center gap-3 px-5 py-4 rounded-2xl border border-amber-700/40 bg-amber-950/30 hover:bg-amber-950/50 text-amber-200 text-sm font-semibold transition-all"
          >
            <Download className="w-4 h-4" />
            Download Full Reading + Birth Chart · 3rd Eye Zenn
          </button>
          <p className="text-gray-700 text-xs text-center mt-2">Includes your full reading, card spread & birth chart</p>
        </motion.div>
      )}

      {/* Pricing Options */}
      {!loading && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="w-full max-w-md mt-8"
        >
          <h3 className="text-white text-lg font-bold text-center mb-2">Go Deeper</h3>
          <p className="text-gray-500 text-xs text-center mb-6">Choose your next step with the cards</p>
          <div className="flex flex-col gap-3">
            {PRICING.map((item, i) => (
              item.checkoutId === "monthly-subscription" ? (
                checkoutLoading ? (
                  <div key={item.label} className="flex justify-center rounded-2xl border border-amber-300/30 p-5">
                    <Loader2 className="h-5 w-5 animate-spin text-amber-300" />
                  </div>
                ) : checkoutError ? (
                  <p key={item.label} role="alert" className="text-sm text-red-200">{checkoutError}</p>
                ) : checkoutState?.subscriptionPlan ? (
                  <SubscriptionPanel
                    key={item.label}
                    plan={checkoutState?.subscriptionPlan}
                    paypal={checkoutState?.paypal}
                    accountSubscription={checkoutState?.accountSubscription}
                  />
                ) : (
                  <p key={item.label} role="alert" className="text-sm text-red-200">
                    Subscription checkout is unavailable.
                  </p>
                )
              ) : (
                <motion.article
                  key={item.label}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.6 + i * 0.08 }}
                  className="rounded-2xl border border-purple-800/30 bg-black/40"
                >
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    disabled={item.label !== "Another Reading" && (
                      checkoutLoading
                      || !checkoutState?.paypal?.configured
                      || checkoutBusy === item.checkoutId
                    )}
                    onClick={item.label === "Another Reading"
                      ? onRestart
                      : () => startServiceCheckout(item.checkoutId)}
                    aria-busy={checkoutBusy === item.checkoutId}
                    className="relative w-full rounded-2xl px-5 py-4 text-left transition-all hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    <div className="flex items-center gap-4">
                      <span className="text-2xl">{item.icon}</span>
                      <div className="flex-1">
                        <p className="text-white font-semibold text-sm">{item.label}</p>
                        <p className="text-gray-500 text-xs">{item.desc}</p>
                      </div>
                      <span className={`font-bold text-sm ${item.label === "Another Reading" ? "text-green-400" : "text-amber-300"}`}>
                        {item.price}
                      </span>
                    </div>
                    {item.checkoutId && (
                      <div className="mt-2 text-xs">
                        {checkoutLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                        ) : checkoutError || checkoutActionError ? (
                          <p role="alert" className="text-red-200">{checkoutError || checkoutActionError}</p>
                        ) : checkoutBusy === item.checkoutId ? (
                          <p role="status" className="text-amber-100/80">Opening secure checkout…</p>
                        ) : !checkoutState?.paypal?.configured ? (
                          <span className="text-amber-100/70">Checkout unavailable</span>
                        ) : null}
                      </div>
                    )}
                  </motion.button>
                  {item.checkoutId && item.checkoutId !== "monthly-subscription" && (
                    <div className="px-5 pb-4">
                      <ServiceCodeRedemption serviceId={item.checkoutId} serviceName={item.label} />
                    </div>
                  )}
                </motion.article>
              )
            ))}
          </div>
          <p className="text-gray-700 text-xs text-center mt-6">For entertainment and spiritual guidance purposes only.</p>
        </motion.div>
      )}
    </motion.div>
  );
}