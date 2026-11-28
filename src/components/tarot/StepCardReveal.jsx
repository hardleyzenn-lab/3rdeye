import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { generateReading } from "@/api/readings";

export default function StepCardReveal({ card, message, onNext, onBack, onDrawAnother }) {
  const [overallMessage, setOverallMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    generateReading({ kind: "single_card", cardName: card.name, meaning: card.shortMeaning })
      .then((text) => { if (active) setOverallMessage(text); })
      .catch((error) => { if (active) setOverallMessage(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [card.name, card.shortMeaning]);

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

      {/* Card Image */}
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
        className="w-48 h-72 md:w-56 md:h-84 rounded-xl overflow-hidden border-2 border-amber-700/40 shadow-2xl shadow-amber-900/20 mb-6"
      >
        <img src={card.image} alt={card.name} className="w-full h-full object-cover" />
      </motion.div>

      {/* Card Name */}
      <motion.h2
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="text-2xl md:text-3xl font-bold text-white mb-2"
      >
        {card.name}
      </motion.h2>

      {/* Short Meaning */}
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="text-amber-300/80 text-base mb-6 italic"
      >
        {card.shortMeaning}
      </motion.p>

      <div className="w-16 h-px bg-gradient-to-r from-transparent via-purple-500/50 to-transparent mb-6" />

      {/* Overall Message */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.7 }}
        className="max-w-sm mb-8"
      >
        {loading ? (
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-5 h-5 text-purple-400 animate-spin" />
            <p className="text-gray-500 text-sm italic">Reading the energy…</p>
          </div>
        ) : (
          <p className="text-gray-300 text-base leading-relaxed italic">"{overallMessage}"</p>
        )}
      </motion.div>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.9 }}
        className="text-purple-300/60 text-sm mb-8"
      >
        Interesting… this card has opinions.
      </motion.p>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.1 }}
        className="w-full max-w-xs flex flex-col items-center gap-3"
      >
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={onNext}
          disabled={loading}
          className="relative w-full px-8 py-4 rounded-full text-white font-semibold text-lg overflow-hidden group disabled:opacity-50"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900 group-hover:from-red-800 group-hover:to-purple-800 transition-all duration-300" />
          <div className="absolute inset-0 border border-red-600/30 rounded-full" />
          <span className="relative z-10 flex items-center justify-center gap-2">
            Reveal ✦
          </span>
        </motion.button>
        <button
          onClick={onDrawAnother}
          disabled={loading}
          className="text-purple-400/70 hover:text-purple-300 text-sm transition-colors disabled:opacity-40"
        >
          🔮 Get another free card
        </button>
      </motion.div>
    </motion.div>
  );
}