import React, { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";

const VIDEO_ID = "zRGSzK4I0kg";
const HOLD_SECONDS = 7;
const CACHE_KEY = "tarot_videos_watched_v2";
const VIDEO_COUNT = 3;

export default function StepVideoWatch({ onNext, onBack }) {
  const hasWatched = typeof window !== "undefined" && localStorage.getItem(CACHE_KEY) === "true";
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [videoIndex, setVideoIndex] = useState(hasWatched ? VIDEO_COUNT : 0);
  const unlocked = videoIndex === VIDEO_COUNT;
  const intervalRef = useRef(null);
  const startTimeRef = useRef(null);

  const startHold = () => {
    if (unlocked) return;
    setHolding(true);
    startTimeRef.current = Date.now();
    intervalRef.current = setInterval(() => {
      const elapsed = (Date.now() - startTimeRef.current) / 1000;
      const pct = Math.min((elapsed / HOLD_SECONDS) * 100, 100);
      setProgress(pct);
      if (elapsed >= HOLD_SECONDS) {
        clearInterval(intervalRef.current);
        setHolding(false);
        setProgress(0);
        const nextIndex = videoIndex + 1;
        if (nextIndex === VIDEO_COUNT) localStorage.setItem(CACHE_KEY, "true");
        setVideoIndex(nextIndex);
      }
    }, 50);
  };

  const stopHold = () => {
    if (unlocked) return;
    clearInterval(intervalRef.current);
    setHolding(false);
    setProgress(0);
  };

  useEffect(() => () => clearInterval(intervalRef.current), []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex flex-col items-center justify-center min-h-[80vh] px-6 text-center"
    >
      <button
        onClick={onBack}
        className="self-start mb-6 min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 hover:bg-purple-800/50 transition-colors flex items-center gap-2 text-base font-semibold"
      >
        ← Back
      </button>

      <div className="text-3xl mb-4 opacity-70">✦</div>
      <h2 className="text-2xl md:text-3xl font-bold text-white mb-2">
        Message {Math.min(videoIndex + 1, VIDEO_COUNT)} of {VIDEO_COUNT}
      </h2>
      <p className="text-gray-400 text-sm mb-6 max-w-sm">
        Watch all three short messages before continuing to your reading.
      </p>

      {/* YouTube embed */}
      <div className="w-full max-w-sm rounded-2xl overflow-hidden border border-purple-800/30 mb-8 aspect-video">
        <iframe
          className="w-full h-full"
          src={`https://www.youtube.com/embed/${VIDEO_ID}?rel=0&autoplay=1&mute=1&stage=${Math.min(videoIndex + 1, VIDEO_COUNT)}`}
          title={`Tarot message ${Math.min(videoIndex + 1, VIDEO_COUNT)} of ${VIDEO_COUNT}`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>

      {hasWatched && (
        <p className="text-purple-400/60 text-xs mb-4 italic">Welcome back. Your previous watch was remembered. ✦</p>
      )}

      {/* Hold-to-continue button */}
      <div className="w-full max-w-xs relative">
        <motion.button
          onMouseDown={startHold}
          onMouseUp={stopHold}
          onMouseLeave={stopHold}
          onTouchStart={startHold}
          onTouchEnd={stopHold}
          onClick={unlocked ? onNext : undefined}
          whileTap={unlocked ? { scale: 0.97 } : {}}
          className="relative w-full px-8 py-4 rounded-full text-white font-semibold text-base overflow-hidden group select-none"
        >
          {/* Background */}
          <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900 group-hover:from-red-800 group-hover:to-purple-800 transition-all" />
          {/* Progress fill */}
          {!unlocked && (
            <div
              className="absolute inset-0 bg-gradient-to-r from-purple-600/60 to-red-600/60 transition-none rounded-full"
              style={{ width: `${progress}%` }}
            />
          )}
          <div className="absolute inset-0 border border-red-600/30 rounded-full" />
          <span className="relative z-10">
            {unlocked
              ? "Continue to Your Reading →"
              : holding
              ? `Hold… ${Math.round(HOLD_SECONDS - (progress / 100) * HOLD_SECONDS)}s`
              : `Hold to Continue (${videoIndex + 1}/${VIDEO_COUNT})`}
          </span>
        </motion.button>
        {!unlocked && (
          <p className="text-gray-600 text-xs mt-2 text-center">
            Hold the button for {HOLD_SECONDS} seconds to proceed
          </p>
        )}
      </div>
    </motion.div>
  );
}