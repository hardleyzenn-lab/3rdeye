import React, { useState } from "react";
import { motion } from "framer-motion";
import { Input } from "@/components/ui/input";

export default function StepEmailSignup({ data, onUpdate, onNext, onBack }) {
  const [errors, setErrors] = useState({});

  const validate = () => {
    const errs = {};
    if (!data.name?.trim()) errs.name = "Name is required";
    if (!data.email?.trim()) errs.email = "Email is required";
    else if (!/\S+@\S+\.\S+/.test(data.email)) errs.email = "Enter a valid email";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (validate()) onNext();
  };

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
      <div className="text-4xl mb-6 opacity-70">🌙</div>

      <h2 className="text-2xl md:text-3xl font-bold text-white mb-3">
        Get Free Tarot Readings
      </h2>

      <p className="text-gray-400 text-base max-w-sm mb-8 leading-relaxed">
        Receive additional tarot guidance and messages.
      </p>

      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4">
        <div>
          <Input
            placeholder="Your name"
            value={data.name || ""}
            onChange={(e) => onUpdate({ name: e.target.value })}
            className="bg-white/5 border-purple-800/30 text-white placeholder:text-gray-500 h-12 rounded-xl focus:border-purple-600"
          />
          {errors.name && <p className="text-red-400 text-xs mt-1 text-left">{errors.name}</p>}
        </div>

        <div>
          <Input
            type="email"
            placeholder="Your email"
            value={data.email || ""}
            onChange={(e) => onUpdate({ email: e.target.value })}
            className="bg-white/5 border-purple-800/30 text-white placeholder:text-gray-500 h-12 rounded-xl focus:border-purple-600"
          />
          {errors.email && <p className="text-red-400 text-xs mt-1 text-left">{errors.email}</p>}
        </div>

        <motion.button
          type="submit"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          className="relative w-full px-8 py-4 rounded-full text-white font-semibold text-base overflow-hidden group"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900 group-hover:from-red-800 group-hover:to-purple-800 transition-all" />
          <div className="absolute inset-0 border border-red-600/30 rounded-full" />
          <span className="relative z-10">Get My Free Readings</span>
        </motion.button>
      </form>

      <p className="text-gray-600 text-xs mt-4">
        No spam. Just tarot.
      </p>
    </motion.div>
  );
}