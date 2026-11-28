import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import TarotCard from "./TarotCard";

const POSITIONS = [
  { label: "Root Energy", description: "Core energy of the situation" },
  { label: "Movement / Action", description: "What action may be needed" },
  { label: "Energy Direction", description: "Most likely outcome" },
];

export default function StepThreeCardSpread({ cards, onComplete, onBack }) {
  const [revealedCount, setRevealedCount] = useState(0);
  const [allRevealed, setAllRevealed] = useState(false);

  const handleFlip = (index) => {
    if (index === revealedCount) {
      setRevealedCount((prev) => prev + 1);
    }
  };

  useEffect(() => {
    if (revealedCount === 3) {
      const timer = setTimeout(() => setAllRevealed(true), 1000);
      return () => clearTimeout(timer);
    }
  }, [revealedCount]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex flex-col items-center py-10 px-4"
    >
      <button
        onClick={onBack}
        className="self-start mb-6 min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 hover:bg-purple-800/50 transition-colors flex items-center gap-2 text-base font-semibold"
      >
        ← Back
      </button>
      <h2 className="text-xl md:text-2xl font-bold text-white mb-1 text-center">
        Your 3-Card Spread
      </h2>
      <p className="text-gray-500 text-sm mb-8 text-center">
        Reveal each card from left to right
      </p>

      <div className="flex gap-3 md:gap-5 justify-center mb-8 flex-wrap">
        {cards.map((card, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.2 }}
            className="flex flex-col items-center"
          >
            <div className={`${i > revealedCount ? "opacity-40 pointer-events-none" : ""} transition-opacity duration-300`}>
              <TarotCard
                card={card}
                onFlip={() => handleFlip(i)}
                size="small"
              />
            </div>
            <p className="text-purple-300/70 text-xs mt-3 font-medium">
              {POSITIONS[i].label}
            </p>
            <p className="text-gray-600 text-[10px] max-w-[100px] text-center mt-0.5">
              {POSITIONS[i].description}
            </p>
          </motion.div>
        ))}
      </div>

      {/* Card details after reveal */}
      {revealedCount > 0 && (
        <div className="w-full max-w-sm space-y-3 mb-8">
          {cards.slice(0, revealedCount).map((card, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 }}
              className="flex items-center gap-3 bg-white/5 rounded-xl p-3 border border-purple-800/20"
            >
              <div className="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0">
                <img src={card.image} alt={card.name} className="w-full h-full object-cover" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-medium">{card.name}</p>
                <p className="text-amber-300/60 text-xs italic">{card.shortMeaning}</p>
              </div>
              <span className="text-purple-400/40 text-[10px] flex-shrink-0">{POSITIONS[i].label}</span>
            </motion.div>
          ))}
        </div>
      )}

      {allRevealed && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center"
        >
          <p className="text-gray-400 text-sm mb-6">
            All cards revealed. Let's see what they're saying together.
          </p>
          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={onComplete}
            className="relative px-10 py-4 rounded-full text-white font-semibold text-base overflow-hidden group"
          >
            <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900 group-hover:from-red-800 group-hover:to-purple-800 transition-all" />
            <div className="absolute inset-0 border border-red-600/30 rounded-full" />
            <span className="relative z-10">Get Your Reading ✦</span>
          </motion.button>
        </motion.div>
      )}
    </motion.div>
  );
}