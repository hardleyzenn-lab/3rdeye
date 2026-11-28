import React from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";

export default function StepLanding({ onNext, onZodiacReading, onYesNo }) {
  const navigate = useNavigate();
  const handleLogin = () => navigate("/login");
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex flex-col items-center justify-center min-h-[80vh] px-6 text-center"
    >
      {/* Moon icon */}
      <motion.div
        animate={{ y: [0, -8, 0] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
        className="text-6xl mb-8 opacity-80"
      >
        🌙
      </motion.div>

      <h1 className="text-3xl md:text-4xl font-bold text-white mb-4 leading-tight">
        Want a Quick Answer?
      </h1>

      <p className="text-gray-400 text-lg max-w-sm mb-8 leading-relaxed">
        Focus on your question and draw a card for guidance.
      </p>

      {/* Primary CTA */}
      <motion.button
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.97 }}
        onClick={onNext}
        className="relative px-10 py-4 rounded-full text-white font-semibold text-lg overflow-hidden group mb-4 w-full max-w-xs"
      >
        <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900 group-hover:from-red-800 group-hover:via-red-700 group-hover:to-purple-800 transition-all duration-300" />
        <div className="absolute inset-0 border border-red-600/30 rounded-full" />
        <span className="relative z-10 flex items-center justify-center gap-2">
          ✦ Draw Your Card
        </span>
      </motion.button>

      {/* Divider */}
      <div className="flex items-center gap-3 w-full max-w-xs mb-4">
        <div className="flex-1 h-px bg-purple-800/30" />
        <span className="text-gray-600 text-xs">or</span>
        <div className="flex-1 h-px bg-purple-800/30" />
      </div>

      {/* Yes/No Card */}
      <motion.button
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.97 }}
        onClick={onYesNo}
        className="w-full max-w-xs py-3.5 rounded-full border border-amber-700/40 bg-amber-950/20 hover:bg-amber-950/40 text-amber-200 font-semibold text-base transition-all flex items-center justify-center gap-2"
      >
        🃏 Yes or No Reading
      </motion.button>
      <p className="text-gray-600 text-xs mt-2">Quick answer — flip a card</p>

      {/* Divider */}
      <div className="flex items-center gap-3 w-full max-w-xs mt-3">
        <div className="flex-1 h-px bg-purple-800/30" />
        <span className="text-gray-600 text-xs">or</span>
        <div className="flex-1 h-px bg-purple-800/30" />
      </div>

      {/* Full Moon Zodiac CTA */}
      <motion.button
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.97 }}
        onClick={onZodiacReading}
        className="w-full max-w-xs py-3.5 rounded-full border border-purple-700/50 bg-purple-900/20 hover:bg-purple-900/40 text-purple-200 font-semibold text-base transition-all flex items-center justify-center gap-2"
      >
        🌕 Full Moon Zodiac Reading
      </motion.button>
      <p className="text-gray-600 text-xs mt-2">Free planetary reading for your sign</p>

      <p className="text-gray-600 text-sm mt-6">
        Free · No signup required
      </p>

      {/* Divider */}
      <div className="flex items-center gap-3 w-full max-w-xs mt-6 mb-4">
        <div className="flex-1 h-px bg-purple-800/30" />
        <span className="text-gray-600 text-xs">already a member?</span>
        <div className="flex-1 h-px bg-purple-800/30" />
      </div>

      <button
        onClick={handleLogin}
        className="w-full max-w-xs py-3 rounded-full border border-purple-600/40 bg-transparent hover:bg-purple-900/30 text-purple-300 hover:text-purple-200 font-semibold text-sm transition-all"
      >
        🔐 Login to Your Account
      </button>
      <button
        onClick={() => navigate("/login")}
        className="text-gray-500 hover:text-gray-300 text-xs mt-1 underline underline-offset-2 transition-colors"
      >
        New here? Create an account →
      </button>

      <a
        href="/account"
        className="text-gray-600 hover:text-gray-400 text-xs mt-3 underline underline-offset-2 transition-colors"
      >
        Need help logging in?
      </a>
    </motion.div>
  );
}