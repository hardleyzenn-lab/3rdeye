import React from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";

export default function StickyCTA({ onHome, onDrawCard }) {
  const navigate = useNavigate();

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      className="fixed top-0 left-0 right-0 z-50 bg-black/80 backdrop-blur-md border-b border-purple-900/30 px-4 py-2.5 flex gap-2"
    >
      <button
        onClick={onHome}
        className="px-4 py-2.5 rounded-full border border-purple-700/40 bg-purple-900/20 hover:bg-purple-900/40 text-purple-200 font-semibold text-sm transition-all"
      >
        Home
      </button>
      <button
        onClick={() => navigate("/offers")}
        className="px-4 py-2.5 rounded-full border border-amber-700/40 bg-amber-950/20 hover:bg-amber-950/40 text-amber-200 font-semibold text-sm transition-all"
      >
        Offers
      </button>
      <button
        onClick={onDrawCard}
        className="relative flex-1 py-2.5 rounded-full overflow-hidden group"
      >
        <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900 group-hover:from-red-800 group-hover:via-red-700 group-hover:to-purple-800 transition-all" />
        <div className="absolute inset-0 border border-red-600/30 rounded-full" />
        <span className="relative z-10 text-white font-semibold text-sm">✦ Draw Your Card</span>
      </button>
      <button
        onClick={() => navigate("/account")}
        className="px-4 py-2.5 rounded-full border border-white/10 bg-white/5 hover:bg-white/10 text-gray-400 font-semibold text-sm transition-all"
      >
        Account
      </button>
    </motion.div>
  );
}
