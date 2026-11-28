import React from "react";
import { motion } from "framer-motion";
import TarotCard from "./TarotCard";

export default function StepCardDraw({ card, onFlip, onBack }) {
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
      <p className="text-gray-400 text-base mb-8 tracking-wide">
        Tap the card to reveal your message.
      </p>

      <motion.div
        animate={{ y: [0, -6, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
      >
        <TarotCard card={card} onFlip={onFlip} size="large" />
      </motion.div>

      <motion.p
        animate={{ opacity: [0.3, 0.7, 0.3] }}
        transition={{ duration: 2, repeat: Infinity }}
        className="text-purple-400/60 text-sm mt-8"
      >
        ✦ concentrate on your question ✦
      </motion.p>
    </motion.div>
  );
}