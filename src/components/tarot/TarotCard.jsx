import React, { useState } from "react";
import { motion } from "framer-motion";

export default function TarotCard({ card, onFlip, isFlipped: controlledFlip, size = "large" }) {
  const [internalFlipped, setInternalFlipped] = useState(false);
  const isFlipped = controlledFlip !== undefined ? controlledFlip : internalFlipped;

  const handleClick = () => {
    if (!isFlipped) {
      setInternalFlipped(true);
      onFlip?.();
    }
  };

  const sizeClasses = {
    large: "w-52 h-80 md:w-60 md:h-96",
    medium: "w-36 h-56 md:w-44 md:h-68",
    small: "w-28 h-44 md:w-32 md:h-52",
  };

  return (
    <div
      className={`${sizeClasses[size]} cursor-pointer perspective-1000`}
      onClick={handleClick}
      style={{ perspective: "1000px" }}
    >
      <motion.div
        className="relative w-full h-full"
        initial={false}
        animate={{ rotateY: isFlipped ? 180 : 0 }}
        transition={{ duration: 0.8, ease: [0.4, 0, 0.2, 1] }}
        style={{ transformStyle: "preserve-3d" }}
      >
        {/* Card Back */}
        <div
          className="absolute inset-0 rounded-xl overflow-hidden border-2 border-purple-800/50 shadow-2xl shadow-purple-900/30"
          style={{ backfaceVisibility: "hidden" }}
        >
          <div className="w-full h-full bg-gradient-to-br from-[#1a0a2e] via-[#16082a] to-[#0d0520] flex items-center justify-center relative">
            {/* Decorative border pattern */}
            <div className="absolute inset-2 border border-purple-700/30 rounded-lg" />
            <div className="absolute inset-4 border border-red-900/20 rounded-lg" />
            
            {/* Center design */}
            <div className="relative">
              <div className="w-20 h-20 rounded-full border-2 border-purple-600/40 flex items-center justify-center">
                <div className="w-14 h-14 rounded-full border border-red-800/40 flex items-center justify-center">
                  <span className="text-3xl">☽</span>
                </div>
              </div>
              {/* Corner stars */}
              <div className="absolute -top-8 -left-8 text-purple-500/40 text-lg">✦</div>
              <div className="absolute -top-8 -right-8 text-purple-500/40 text-lg">✦</div>
              <div className="absolute -bottom-8 -left-8 text-purple-500/40 text-lg">✦</div>
              <div className="absolute -bottom-8 -right-8 text-purple-500/40 text-lg">✦</div>
            </div>
          </div>
        </div>

        {/* Card Front */}
        <div
          className="absolute inset-0 rounded-xl overflow-hidden border-2 border-amber-700/40 shadow-2xl shadow-amber-900/20"
          style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
        >
          {card ? (
            <div className="w-full h-full bg-gradient-to-b from-[#1a1520] to-[#0f0a15] flex flex-col items-center p-3">
              <div className="flex-1 w-full rounded-lg overflow-hidden border border-amber-800/20">
                <img
                  src={card.image}
                  alt={card.name}
                  className="w-full h-full object-cover"
                  loading="eager"
                />
              </div>
              <p className="text-amber-200/90 text-sm font-medium mt-2 text-center tracking-wide">
                {card.name}
              </p>
            </div>
          ) : (
            <div className="w-full h-full bg-gradient-to-b from-[#1a1520] to-[#0f0a15] flex items-center justify-center">
              <span className="text-purple-400/50 text-4xl">✦</span>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}