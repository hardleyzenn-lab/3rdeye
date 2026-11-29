import React, { useState, useCallback, useEffect } from "react";
import { AnimatePresence } from "framer-motion";

import CosmicBackground from "@/components/tarot/CosmicBackground";
import StickyCTA from "@/components/tarot/StickyCTA";
import StepLanding from "@/components/tarot/StepLanding";
import StepCardDraw from "@/components/tarot/StepCardDraw";
import StepCardReveal from "@/components/tarot/StepCardReveal";
import StepVideoWatch from "@/components/tarot/StepvideoWatch";
import StepEmailSignup from "@/components/tarot/StepEmailSignup";
import StepReadingForm from "@/components/tarot/StepReadingForm";
import StepLocationSelect from "@/components/tarot/StepLocationSelect";
import StepCategorySelect from "@/components/tarot/StepCategorySelect";
import StepSubCategory from "@/components/tarot/StepSubCategory";
import StepThreeCardSpread from "@/components/tarot/StepThreeCardSpread";
import StepReadingSummary from "@/components/tarot/StepReadingSummary";
import StepZodiacReading from "@/components/tarot/StepZodiacReading";
import StepYesNoCard from "@/components/tarot/StepYesNoCard";
import { getRandomCards, getRandomMessage } from "@/components/tarot/tarotData";
import { useAuth } from "@/lib/AuthContext";
import { apiRequest } from "@/api/client";

const STEPS = {
  LANDING: 0,
  CARD_DRAW: 1,
  CARD_REVEAL: 2,
  VIDEO: 3,
  CATEGORY: 4,
  SUB_CATEGORY: 5,
  THREE_CARD: 6,
  EMAIL_SIGNUP: 7,
  READING_FORM: 8,
  LOCATION: 9,
  SUMMARY: 10,
  ZODIAC: 12,
  YES_NO: 13,
};

// Steps where the sticky CTA should be hidden
const HIDE_CTA_STEPS = new Set([STEPS.ZODIAC]);

export default function Home() {
  const { user, isLoadingAuth } = useAuth();
  const params = new URLSearchParams(window.location.search);
  const startAtCategory = params.get("start") === "category";
  const [step, setStep] = useState(
    params.get("zodiac") === "1"
      ? STEPS.ZODIAC
      : startAtCategory
        ? STEPS.CATEGORY
        : STEPS.LANDING
  );
  const [userData, setUserData] = useState({});
  const [initialCard, setInitialCard] = useState(null);
  const [mysticalMessage, setMysticalMessage] = useState("");
  const [spreadCards, setSpreadCards] = useState([]);
  const [category, setCategory] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [savedProfile, setSavedProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState("");
  const [pendingReadingContinue, setPendingReadingContinue] = useState(false);

  const updateUserData = useCallback((updates) => {
    setUserData((prev) => ({ ...prev, ...updates }));
  }, []);

  useEffect(() => {
    if (isLoadingAuth) return undefined;
    if (!user) {
      setSavedProfile(null);
      setProfileError("");
      setProfileLoading(false);
      return undefined;
    }

    let active = true;
    setProfileLoading(true);
    setProfileError("");
    apiRequest("/api/readings")
      .then(({ profile, readings = [] }) => {
        if (!active) return;
        const savedDetails = profile || readings.find((reading) => (
          reading.date_of_birth || reading.location || reading.full_birth_name || reading.married_name || reading.birth_time
        ));
        setSavedProfile(savedDetails || null);
        if (savedDetails) {
          setUserData((previous) => ({
            ...savedDetails,
            ...previous,
            username: user.username,
            email: user.email,
          }));
        }
      })
      .catch((error) => {
        if (active && error.status !== 404) {
          setProfileError("We couldn't load your saved details. Please enter them for this reading.");
        }
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, isLoadingAuth]);

  const goToStep = (s) => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setStep(s);
  };

  const handleStartDraw = () => {
    setUserData((previous) => user ? { ...previous, readingSummary: "" } : {});
    setSpreadCards([]);
    setCategory("");
    setSubCategory("");
    const [card] = getRandomCards(1);
    setInitialCard(card);
    goToStep(STEPS.CARD_DRAW);
  };

  const handleDrawAnother = () => {
    const [card] = getRandomCards(1, [initialCard?.name]);
    setInitialCard(card);
    goToStep(STEPS.CARD_DRAW);
  };

  const handleCardFlipped = () => {
    setMysticalMessage(getRandomMessage());
    setTimeout(() => goToStep(STEPS.CARD_REVEAL), 1200);
  };

  const handleCategorySelect = (cat) => {
    setCategory(cat);
    updateUserData({ category: cat });
    goToStep(STEPS.SUB_CATEGORY);
  };

  const handleSubCategorySelect = (sub) => {
    setSubCategory(sub);
    updateUserData({ subCategory: sub });
    const cards = getRandomCards(3, [initialCard?.name]);
    setSpreadCards(cards);
    goToStep(STEPS.THREE_CARD);
  };

  const handleSaveReading = (readingSummary) => {
    setUserData((prev) => ({ ...prev, readingSummary }));
  };

  const handleAnotherReading = () => {
    setCategory("");
    setSubCategory("");
    setSpreadCards([]);
    setUserData((prev) => ({ ...prev, readingSummary: "" }));
    goToStep(STEPS.CATEGORY);
  };

  const handleReadingContinue = () => {
    if (!user) {
      goToStep(STEPS.EMAIL_SIGNUP);
      return;
    }

    setUserData((prev) => ({
      ...(savedProfile || {}),
      ...prev,
      username: user.username,
      email: user.email,
    }));
    if (profileLoading) {
      setPendingReadingContinue(true);
      return;
    }
    goToStep(STEPS.SUMMARY);
  };

  const handleLocationContinue = async () => {
    if (!user) {
      goToStep(STEPS.SUMMARY);
      return;
    }

    try {
      const { profile } = await apiRequest("/api/readings/profile", {
        method: "PUT",
        body: {
          date_of_birth: userData.date_of_birth,
          full_birth_name: userData.full_birth_name || "",
          married_name: userData.married_name || "",
          birth_time: userData.birth_time || "Unknown",
          consent: userData.consent === true,
          location: userData.location,
          locationId: userData.locationId,
        },
      });
      setSavedProfile(profile);
      setProfileError("");
      goToStep(STEPS.SUMMARY);
    } catch (error) {
      setProfileError("We couldn't save your birth details. Please try again.");
    }
  };

  useEffect(() => {
    if (!pendingReadingContinue || profileLoading) return;
    setPendingReadingContinue(false);
    goToStep(STEPS.SUMMARY);
  }, [pendingReadingContinue, profileLoading]);

  const showCTA = !HIDE_CTA_STEPS.has(step);

  return (
    <div className="min-h-screen relative">
      <CosmicBackground />

      {/* Sticky CTA — hidden during the full-screen zodiac reading */}
      {showCTA && (
        <StickyCTA onHome={() => goToStep(STEPS.LANDING)} onDrawCard={handleStartDraw} />
      )}

      {/* Push content below sticky bar when shown */}
      <div className={`relative z-10 max-w-lg mx-auto ${showCTA ? "pt-14" : ""}`}>
        {profileError && (
          <p role="alert" className="mx-5 mb-4 rounded-lg border border-red-800/40 bg-red-950/40 p-3 text-sm text-red-200">
            {profileError}
          </p>
        )}
        <AnimatePresence mode="wait">
          {step === STEPS.LANDING && (
            <StepLanding key="landing" onNext={handleStartDraw} onZodiacReading={() => goToStep(STEPS.ZODIAC)} onYesNo={() => goToStep(STEPS.YES_NO)} />
          )}

          {step === STEPS.CARD_DRAW && (
            <StepCardDraw
              key="draw"
              card={initialCard}
              onFlip={handleCardFlipped}
              onBack={() => goToStep(STEPS.LANDING)}
            />
          )}

          {step === STEPS.CARD_REVEAL && (
            <StepCardReveal
              key="reveal"
              card={initialCard}
              message={mysticalMessage}
              onNext={() => goToStep(STEPS.VIDEO)}
              onBack={() => goToStep(STEPS.CARD_DRAW)}
              onDrawAnother={handleDrawAnother}
            />
          )}

          {step === STEPS.VIDEO && (
            <StepVideoWatch
              key="video"
              onNext={() => goToStep(STEPS.CATEGORY)}
              onBack={() => goToStep(STEPS.CARD_REVEAL)}
            />
          )}

          {step === STEPS.CATEGORY && (
            <StepCategorySelect
              key="category"
              onSelect={handleCategorySelect}
              onBack={() => goToStep(startAtCategory ? STEPS.LANDING : STEPS.VIDEO)}
            />
          )}

          {step === STEPS.SUB_CATEGORY && (
            <StepSubCategory
              key="subcategory"
              category={category}
              onSelect={handleSubCategorySelect}
              onBack={() => goToStep(STEPS.CATEGORY)}
            />
          )}

          {step === STEPS.THREE_CARD && (
            <StepThreeCardSpread
              key="spread"
              cards={spreadCards}
              onComplete={handleReadingContinue}
              onBack={() => goToStep(STEPS.SUB_CATEGORY)}
            />
          )}

          {step === STEPS.EMAIL_SIGNUP && (
            <StepEmailSignup
              key="email"
              data={userData}
              onUpdate={updateUserData}
              onNext={() => goToStep(STEPS.READING_FORM)}
              onBack={() => goToStep(STEPS.THREE_CARD)}
            />
          )}

          {step === STEPS.READING_FORM && (
            <StepReadingForm
              key="form"
              data={userData}
              onUpdate={updateUserData}
              onNext={() => goToStep(STEPS.LOCATION)}
              onBack={() => goToStep(user ? STEPS.THREE_CARD : STEPS.EMAIL_SIGNUP)}
            />
          )}

          {step === STEPS.LOCATION && (
            <StepLocationSelect
              key="location"
              data={userData}
              onUpdate={updateUserData}
              onNext={handleLocationContinue}
              onBack={() => goToStep(STEPS.READING_FORM)}
            />
          )}

          {step === STEPS.SUMMARY && (
            <StepReadingSummary
              key="summary"
              data={userData}
              cards={spreadCards}
              category={category}
              subCategory={subCategory}
              isAuthenticated={Boolean(user)}
              onSave={handleSaveReading}
              onBack={() => goToStep(STEPS.LOCATION)}
              onRestart={handleAnotherReading}
            />
          )}

          {step === STEPS.YES_NO && (
            <StepYesNoCard
              key="yesno"
              onBack={() => goToStep(STEPS.LANDING)}
            />
          )}

          {step === STEPS.ZODIAC && (
            <StepZodiacReading
              key="zodiac"
              onBack={() => goToStep(STEPS.LANDING)}
              onDone={() => goToStep(STEPS.LANDING)}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}