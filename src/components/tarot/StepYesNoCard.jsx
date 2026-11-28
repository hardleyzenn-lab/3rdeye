import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

const ANSWERS = [
  { text: "YES", color: "from-emerald-600 to-teal-700", emoji: "✨", message: "The universe says yes — trust it." },
  { text: "NO", color: "from-red-800 to-purple-900", emoji: "🌑", message: "Not this path. Another door will open." },
  { text: "MAYBE", color: "from-amber-700 to-orange-900", emoji: "🌙", message: "The answer is unclear. Reflect deeper." },
  { text: "YES", color: "from-emerald-600 to-teal-700", emoji: "✨", message: "A clear YES — move forward with confidence." },
  { text: "NO", color: "from-red-800 to-purple-900", emoji: "🌑", message: "Pause and reconsider your approach." },
  { text: "YES", color: "from-emerald-600 to-teal-700", emoji: "✨", message: "Yes, but only if your heart is pure in intention." },
];

export default function StepYesNoCard({ onBack }) {
  const [question, setQuestion] = useState("");
  const [flipped, setFlipped] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [started, setStarted] = useState(false);

  const handleStart = () => {
    if (!question.trim()) return;
    setStarted(true);
    setFlipped(false);
    setAnswer(null);
  };

  const handleFlip = () => {
    const pick = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
    setAnswer(pick);
    setFlipped(true);
  };

  const handleReset = () => {
    setQuestion("");
    setFlipped(false);
    setAnswer(null);
    setStarted(false);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex flex-col items-center justify-center min-h-[80vh] px-6 text-center"
    >
      <button onClick={onBack} className="self-start min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 hover:bg-purple-800/50 text-base font-semibold mb-6 transition-colors">
        ← Back
      </button>

      <div className="text-5xl mb-4">🃏</div>
      <h2 className="text-2xl font-bold text-white mb-2">Yes or No?</h2>
      <p className="text-gray-400 text-sm mb-8">Ask a yes/no question, then flip the card.</p>

      <AnimatePresence mode="wait">
        {!started ? (
          <motion.div key="input" className="w-full max-w-sm flex flex-col gap-4">
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Type your yes/no question..."
              rows={3}
              className="w-full px-4 py-3 rounded-2xl bg-white/5 border border-purple-800/40 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-purple-500 resize-none"
            />
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={handleStart}
              disabled={!question.trim()}
              className="w-full py-3.5 rounded-full bg-gradient-to-r from-red-900 via-red-800 to-purple-900 text-white font-semibold text-base disabled:opacity-40 transition-all"
            >
              ✦ I'm Ready — Show My Card
            </motion.button>
          </motion.div>
        ) : (
          <motion.div key="card" className="flex flex-col items-center gap-6">
            <p className="text-gray-400 text-sm italic max-w-xs">"{question}"</p>

            {/* Flip Card */}
            <div
              className="w-44 h-72 cursor-pointer"
              style={{ perspective: "1000px" }}
              onClick={!flipped ? handleFlip : undefined}
            >
              <motion.div
                animate={{ rotateY: flipped ? 180 : 0 }}
                transition={{ duration: 0.7, ease: "easeInOut" }}
                style={{ transformStyle: "preserve-3d", position: "relative", width: "100%", height: "100%" }}
              >
                {/* Card Back */}
                <div
                  className="absolute inset-0 rounded-2xl border border-purple-700/50 bg-gradient-to-br from-purple-950 to-black flex items-center justify-center shadow-2xl shadow-purple-900/40"
                  style={{ backfaceVisibility: "hidden" }}
                >
                  <div className="text-6xl opacity-60">🔮</div>
                  <p className="absolute bottom-4 text-purple-400/60 text-xs">Tap to reveal</p>
                </div>

                {/* Card Front */}
                <div
                  className={`absolute inset-0 rounded-2xl bg-gradient-to-br ${answer?.color} flex flex-col items-center justify-center shadow-2xl`}
                  style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
                >
                  <div className="text-5xl mb-3">{answer?.emoji}</div>
                  <p className="text-white font-black text-4xl tracking-widest">{answer?.text}</p>
                </div>
              </motion.div>
            </div>

            {flipped && answer && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col items-center gap-4"
              >
                <p className="text-gray-300 text-sm italic max-w-xs">{answer.message}</p>
                <button
                  onClick={handleReset}
                  className="px-6 py-2.5 rounded-full border border-purple-700/40 text-purple-300 text-sm hover:bg-purple-900/30 transition-all"
                >
                  Ask Another Question
                </button>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}