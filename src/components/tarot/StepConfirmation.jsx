import React from "react";
import { motion } from "framer-motion";

export default function StepConfirmation({ onNext, onBack }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex min-h-[75vh] flex-col items-center justify-center px-6 text-center"
    >
      <button onClick={onBack} className="self-start mb-8 min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 text-base font-semibold hover:bg-purple-800/50">← Back</button>
      <span className="text-5xl mb-5">✦</span>
      <h2 className="text-2xl font-bold text-white">Your details are ready</h2>
      <p className="mt-3 max-w-sm text-sm leading-relaxed text-gray-400">
        Continue to personalize your tarot spread. Your information stays in this browser unless you choose to create an account.
      </p>
      <button
        onClick={onNext}
        className="mt-8 rounded-full bg-gradient-to-r from-red-900 to-purple-900 px-8 py-3 font-semibold text-white"
      >
        Continue to your reading →
      </button>
    </motion.div>
  );
}