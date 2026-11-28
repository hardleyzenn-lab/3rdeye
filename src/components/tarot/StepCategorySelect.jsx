import React from "react";
import { motion } from "framer-motion";

const CATEGORIES = [
  {
    id: "love",
    label: "Love",
    icon: "♡",
    description: "Relationships & romance",
    gradient: "from-pink-900/40 to-red-900/40",
    border: "border-pink-700/30",
  },
  {
    id: "career",
    label: "Career",
    icon: "◈",
    description: "Work & professional life",
    gradient: "from-blue-900/40 to-indigo-900/40",
    border: "border-blue-700/30",
  },
  {
    id: "money",
    label: "Money",
    icon: "◇",
    description: "Business & financial flow",
    gradient: "from-amber-900/40 to-yellow-900/40",
    border: "border-amber-700/30",
  },
  {
    id: "general",
    label: "General Guidance",
    icon: "✦",
    description: "Open reading, let it flow",
    gradient: "from-purple-900/40 to-violet-900/40",
    border: "border-purple-700/30",
  },
];

export default function StepCategorySelect({ onSelect, onBack }) {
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
        Choose Your Focus
      </h2>

      <p className="text-gray-400 text-sm mb-10 max-w-sm">
        What area of your life needs the most clarity right now?
      </p>

      <div className="grid grid-cols-2 gap-3 w-full max-w-sm">
        {CATEGORIES.map((cat, i) => (
          <motion.button
            key={cat.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => onSelect(cat.id)}
            className={`relative rounded-2xl p-5 text-left overflow-hidden border ${cat.border} group`}
          >
            <div className={`absolute inset-0 bg-gradient-to-br ${cat.gradient} group-hover:opacity-80 transition-opacity`} />
            <div className="relative z-10">
              <span className="text-2xl block mb-2">{cat.icon}</span>
              <p className="text-white font-semibold text-base">{cat.label}</p>
              <p className="text-gray-400 text-xs mt-1">{cat.description}</p>
            </div>
          </motion.button>
        ))}
      </div>
    </motion.div>
  );
}