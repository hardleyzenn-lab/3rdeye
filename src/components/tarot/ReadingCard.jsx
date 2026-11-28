import React from "react";
import { motion } from "framer-motion";

export default function ReadingCard({ reading }) {
  const payload = reading.payload || reading;
  const date = new Date(reading.createdAt || reading.created_date || reading.updatedAt).toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric",
  });
  const cards = reading.cards || payload.cards || payload.slots?.map((slot) => slot.card).filter(Boolean) || [];
  const category = reading.category || payload.category || payload.meta?.category || "general";
  const summary = reading.reading_summary || payload.reading_summary || payload.meta?.summary;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl border border-purple-800/30 bg-white/5 p-5"
    >
      <div className="flex items-center justify-between mb-4">
        <p className="text-gray-400 text-xs">{date}</p>
        <span className="text-xs px-2 py-1 rounded-full bg-purple-900/40 border border-purple-700/30 text-purple-300">
          {category}
        </span>
      </div>

      {/* Mini card spread */}
      {cards.length > 0 && (
        <div className="flex gap-2 mb-4">
          {cards.map((card, i) => (
            <div key={i} className="flex-1 flex flex-col items-center">
              <div className="w-full aspect-[2/3] rounded-lg overflow-hidden border border-amber-700/40">
                {card.image ? (
                  <img src={card.image} alt={card.name} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-purple-900/30 flex items-center justify-center text-2xl">
                    🔮
                  </div>
                )}
              </div>
              <p className="text-[10px] text-gray-500 text-center mt-1 leading-tight">{card.name}</p>
            </div>
          ))}
        </div>
      )}

      {/* Interpretation */}
      {summary ? (
        <div className="flex flex-col gap-3 text-sm">
          <p className="text-gray-300 leading-relaxed whitespace-pre-wrap">{summary}</p>
        </div>
      ) : <p className="text-gray-500 text-sm">Your reader is preparing the interpretation.</p>}
    </motion.div>
  );
}