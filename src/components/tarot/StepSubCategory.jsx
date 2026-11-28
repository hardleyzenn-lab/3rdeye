import React, { useState } from "react";
import { motion } from "framer-motion";

const SUB_OPTIONS = {
  love: {
    top: [
      { id: "relationship", label: "In a Relationship", icon: "💞" },
      { id: "single", label: "Single", icon: "🌹" },
      { id: "all", label: "See All Options", icon: "✦" },
    ],
    relationship: [
      { id: "legally_married", label: "Legally Married", icon: "💍" },
      { id: "long_term", label: "Long-Term Commitment", icon: "🔒" },
      { id: "on_and_off", label: "On & Off", icon: "🔄" },
      { id: "less_than_2_years", label: "Less Than 2 Years", icon: "🌱" },
    ],
    single: [
      { id: "single_single", label: "Single Single", desc: "No emotional or physical connections", icon: "🕊️" },
      { id: "single_dating", label: "Single (Dating)", desc: "Open to dating others", icon: "💫" },
      { id: "connection", label: "Connection (No Title)", desc: "Somewhat of a commitment", icon: "🌙" },
    ],
    all: [
      { id: "legally_married", label: "a2. Legally Married", icon: "💍" },
      { id: "long_term", label: "a3. Long-Term Commitment", icon: "🔒" },
      { id: "on_and_off", label: "a4. On & Off", icon: "🔄" },
      { id: "less_than_2_years", label: "a5. Less Than 2 Years", icon: "🌱" },
      { id: "single_single", label: "b1. Single Single", icon: "🕊️" },
      { id: "single_dating", label: "b2. Single (Dating)", icon: "💫" },
      { id: "connection", label: "b3. Connection (No Title)", icon: "🌙" },
    ],
  },
  career: {
    top: [
      { id: "promotion_job", label: "Promotion / Land the Job / Raise", icon: "🏆" },
      { id: "stay_or_leave", label: "Stay or Leave Job", icon: "🚪" },
      { id: "work_gossip", label: "Work Gossip", icon: "👥" },
      { id: "career_change", label: "Career Change", icon: "🔮" },
    ],
  },
  money: {
    top: [
      { id: "luck_gambling", label: "Luck / Gambling / Lottery", icon: "🎰" },
      { id: "return_investment", label: "Return of Investment", icon: "📈" },
      { id: "unknown_funds", label: "Unknown Funds", icon: "❓" },
      { id: "general_business", label: "General Business Read", icon: "💼" },
      { id: "business_partner", label: "Business Partner Read", icon: "🤝" },
    ],
  },
  general: {
    top: [
      { id: "celtic_jupiter", label: "Celtic Read — Jupiter Alignment", icon: "✦" },
    ],
  },
};

export default function StepSubCategory({ category, onSelect, onBack }) {
  const [loveStage, setLoveStage] = useState("top"); // top | relationship | single | all

  const options = SUB_OPTIONS[category];
  if (!options) return null;

  // Love has multi-level
  if (category === "love") {
    const currentOptions =
      loveStage === "top"
        ? options.top
        : loveStage === "relationship"
        ? options.relationship
        : loveStage === "single"
        ? options.single
        : options.all;

    const handleLoveChoice = (id) => {
      if (loveStage === "top") {
        if (id === "relationship" || id === "single" || id === "all") {
          setLoveStage(id);
        } else {
          onSelect(id);
        }
      } else {
        onSelect(id);
      }
    };

    return (
      <SubLayout
        title="Love & Relationships"
        subtitle={
          loveStage === "top"
            ? "What best describes your situation?"
            : loveStage === "relationship"
            ? "Which type of relationship?"
            : loveStage === "single"
            ? "Which single status fits?"
            : "Choose your situation"
        }
        icon="♡"
        onBack={loveStage === "top" ? onBack : () => setLoveStage("top")}
      >
        {currentOptions.map((opt, i) => (
          <OptionButton
            key={opt.id}
            opt={opt}
            index={i}
            onClick={() => handleLoveChoice(opt.id)}
          />
        ))}
      </SubLayout>
    );
  }

  // Career, Money, General — flat list
  return (
    <SubLayout
      title={
        category === "career"
          ? "Career"
          : category === "money"
          ? "Money & Finance"
          : "General Guidance"
      }
      subtitle="Choose your specific focus"
      icon={category === "career" ? "◈" : category === "money" ? "◇" : "✦"}
      onBack={onBack}
    >
      {options.top.map((opt, i) => (
        <OptionButton key={opt.id} opt={opt} index={i} onClick={() => onSelect(opt.id)} />
      ))}
    </SubLayout>
  );
}

function SubLayout({ title, subtitle, icon, onBack, children }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex flex-col items-center justify-center min-h-[80vh] px-6 pb-10"
    >
      <button
        onClick={onBack}
        className="self-start mb-6 min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 hover:bg-purple-800/50 transition-colors flex items-center gap-2 text-base font-semibold"
      >
        ← Back
      </button>
      <div className="text-3xl mb-4 opacity-70">{icon}</div>
      <h2 className="text-2xl md:text-3xl font-bold text-white mb-2 text-center">{title}</h2>
      <p className="text-gray-400 text-sm mb-8 text-center max-w-sm">{subtitle}</p>
      <div className="flex flex-col gap-3 w-full max-w-sm">{children}</div>
    </motion.div>
  );
}

function OptionButton({ opt, index, onClick }) {
  return (
    <motion.button
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.07 }}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className="relative w-full text-left px-5 py-4 rounded-2xl overflow-hidden border border-purple-800/30 group"
    >
      <div className="absolute inset-0 bg-white/5 group-hover:bg-white/10 transition-all" />
      <div className="relative z-10 flex items-center gap-3">
        <span className="text-xl">{opt.icon}</span>
        <div>
          <p className="text-white font-semibold text-sm">{opt.label}</p>
          {opt.desc && <p className="text-gray-500 text-xs mt-0.5">{opt.desc}</p>}
        </div>
      </div>
    </motion.button>
  );
}