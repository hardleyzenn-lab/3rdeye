import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { generateReading } from "@/api/readings";

const ZODIAC_SIGNS = [
  { sign: "Aries", symbol: "♈", dates: "Mar 21 – Apr 19" },
  { sign: "Taurus", symbol: "♉", dates: "Apr 20 – May 20" },
  { sign: "Gemini", symbol: "♊", dates: "May 21 – Jun 20" },
  { sign: "Cancer", symbol: "♋", dates: "Jun 21 – Jul 22" },
  { sign: "Leo", symbol: "♌", dates: "Jul 23 – Aug 22" },
  { sign: "Virgo", symbol: "♍", dates: "Aug 23 – Sep 22" },
  { sign: "Libra", symbol: "♎", dates: "Sep 23 – Oct 22" },
  { sign: "Scorpio", symbol: "♏", dates: "Oct 23 – Nov 21" },
  { sign: "Sagittarius", symbol: "♐", dates: "Nov 22 – Dec 21" },
  { sign: "Capricorn", symbol: "♑", dates: "Dec 22 – Jan 19" },
  { sign: "Aquarius", symbol: "♒", dates: "Jan 20 – Feb 18" },
  { sign: "Pisces", symbol: "♓", dates: "Feb 19 – Mar 20" },
];

// Universe → Earth zoom animation
function CosmicZoom({ onComplete }) {
  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black"
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ delay: 2.8, duration: 0.5 }}
      onAnimationComplete={onComplete}
    >
      {/* Stars layer — zooms out (universe pulls back) */}
      <motion.div
        className="absolute inset-0"
        initial={{ scale: 1 }}
        animate={{ scale: 4 }}
        transition={{ duration: 2.5, ease: "easeIn" }}
      >
        {Array.from({ length: 80 }).map((_, i) => (
          <div
            key={i}
            className="absolute rounded-full bg-white"
            style={{
              left: `${Math.random() * 100}%`,
              top: `${Math.random() * 100}%`,
              width: `${Math.random() * 2 + 1}px`,
              height: `${Math.random() * 2 + 1}px`,
              opacity: Math.random() * 0.8 + 0.2,
            }}
          />
        ))}
      </motion.div>

      {/* Planet Earth zooming in */}
      <motion.div
        className="relative z-10"
        initial={{ scale: 0.05, opacity: 0 }}
        animate={{ scale: 1.2, opacity: 1 }}
        transition={{ duration: 2.5, ease: "easeIn" }}
      >
        {/* Earth globe */}
        <div
          className="w-48 h-48 rounded-full shadow-2xl"
          style={{
            background: "radial-gradient(circle at 35% 35%, #4fc3f7 0%, #1976d2 30%, #0d47a1 55%, #1b5e20 70%, #388e3c 85%, #1976d2 100%)",
            boxShadow: "0 0 60px rgba(79, 195, 247, 0.4), inset -20px -20px 40px rgba(0,0,0,0.5)",
          }}
        />
        {/* Moon glow ring */}
        <motion.div
          className="absolute inset-0 rounded-full border-2 border-blue-300/30"
          animate={{ scale: [1, 1.15, 1], opacity: [0.3, 0.7, 0.3] }}
          transition={{ duration: 2, repeat: Infinity }}
        />
      </motion.div>

      {/* Full Moon label */}
      <motion.p
        className="absolute bottom-1/4 text-center text-white/70 text-sm tracking-widest uppercase"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.5 }}
      >
        ✦ Full Moon Energy ✦
      </motion.p>
    </motion.div>
  );
}

export default function StepZodiacReading({ onBack, onDone }) {
  const [phase, setPhase] = useState("zoom"); // zoom | select | reading
  const [selectedSign, setSelectedSign] = useState(null);
  const [reading, setReading] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSignSelect = async (sign) => {
    setSelectedSign(sign);
    setPhase("reading");
    setLoading(true);

    try {
      setReading(await generateReading({ kind: "zodiac", sign: sign.sign }));
    } catch (error) {
      setReading(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <AnimatePresence>
        {phase === "zoom" && (
          <CosmicZoom onComplete={() => setPhase("select")} />
        )}
      </AnimatePresence>

      {phase === "select" && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          className="flex flex-col items-center py-12 px-5"
        >
          <button
            onClick={onBack}
            className="self-start mb-6 min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 hover:bg-purple-800/50 transition-colors flex items-center gap-2 text-base font-semibold"
          >
            ← Back
          </button>

          <div className="text-5xl mb-4">🌕</div>
          <h2 className="text-2xl md:text-3xl font-bold text-white mb-2 text-center">Full Moon Reading</h2>
          <p className="text-gray-400 text-sm mb-8 text-center max-w-sm">
            Choose your Zodiac sign to receive your planetary guidance for this Full Moon phase.
          </p>

          <div className="grid grid-cols-3 gap-3 w-full max-w-sm">
            {ZODIAC_SIGNS.map((z, i) => (
              <motion.button
                key={z.sign}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.04 }}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => handleSignSelect(z)}
                className="flex flex-col items-center gap-1 p-3 rounded-2xl border border-purple-800/30 bg-white/5 hover:bg-purple-900/30 hover:border-purple-600/50 transition-all"
              >
                <span className="text-2xl">{z.symbol}</span>
                <p className="text-white text-xs font-semibold">{z.sign}</p>
                <p className="text-gray-600 text-[9px]">{z.dates}</p>
              </motion.button>
            ))}
          </div>
        </motion.div>
      )}

      {phase === "reading" && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center py-12 px-5"
        >
          <button
            onClick={() => setPhase("select")}
            className="self-start mb-6 min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 hover:bg-purple-800/50 transition-colors flex items-center gap-2 text-base font-semibold"
          >
            ← Choose Different Sign
          </button>

          <div className="text-5xl mb-2">🌕</div>
          <p className="text-amber-300 text-sm font-bold uppercase tracking-widest mb-1">Full Moon</p>
          <h2 className="text-2xl font-bold text-white mb-6 text-center">
            {selectedSign?.symbol} {selectedSign?.sign}
          </h2>

          {loading ? (
            <div className="flex flex-col items-center gap-4 py-12">
              <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
              <p className="text-gray-500 text-sm">Reading the moon's energy for you…</p>
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-sm"
            >
              <div className="rounded-2xl border border-purple-700/40 bg-gradient-to-br from-purple-950/60 to-indigo-950/60 p-6 mb-6">
                <p className="text-gray-100 text-base leading-relaxed">{reading}</p>
              </div>

              {/* Go Deeper CTA */}
              <div className="flex flex-col gap-3">
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => navigate("/offers")}
                  className="relative w-full py-4 rounded-full overflow-hidden group"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900 group-hover:from-red-800 group-hover:to-purple-800 transition-all" />
                  <div className="absolute inset-0 border border-red-600/30 rounded-full" />
                  <span className="relative z-10 text-white font-bold text-base">
                    Go Deeper — Get a Full Reading →
                  </span>
                </motion.button>

                <button
                  onClick={onDone}
                  className="text-gray-500 hover:text-gray-300 text-sm text-center transition-colors"
                >
                  Return to Tarot Reading
                </button>
              </div>

              <p className="text-gray-700 text-xs text-center mt-4">For entertainment and spiritual guidance purposes only.</p>
            </motion.div>
          )}
        </motion.div>
      )}
    </>
  );
}