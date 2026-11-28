import React, { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { MapPin, Loader2, Search } from "lucide-react";

// Common city suggestions for quick picks
const QUICK_PICKS = [
  "New York, NY, USA",
  "Los Angeles, CA, USA",
  "Chicago, IL, USA",
  "Houston, TX, USA",
  "London, England, UK",
  "Toronto, Ontario, Canada",
  "Sydney, NSW, Australia",
  "Mexico City, CDMX, Mexico",
];

export default function StepLocationSelect({ data, onUpdate, onNext, onBack }) {
  const [query, setQuery] = useState(data.location || "");
  const [suggestions, setSuggestions] = useState([]);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState("");
  const debounceRef = useRef(null);

  // Filter suggestions based on query
  useEffect(() => {
    clearTimeout(debounceRef.current);
    if (query.length < 2) {
      setSuggestions([]);
      return;
    }
    debounceRef.current = setTimeout(() => {
      const lower = query.toLowerCase();
      const filtered = QUICK_PICKS.filter((s) => s.toLowerCase().includes(lower));
      // Also generate basic suggestion if not in list
      if (filtered.length === 0 && query.length > 3) {
        setSuggestions([query]);
      } else {
        setSuggestions(filtered);
      }
    }, 250);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  const handleDetect = () => {
    setDetecting(true);
    setError("");
    navigator.geolocation?.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`
          );
          const json = await res.json();
          const addr = json.address;
          const city = addr.city || addr.town || addr.village || "";
          const state = addr.state || "";
          const country = addr.country || "";
          const location = [city, state, country].filter(Boolean).join(", ");
          setQuery(location);
          onUpdate({ location });
        } catch {
          setError("Could not detect location. Please type it in.");
        }
        setDetecting(false);
      },
      () => {
        setError("Location access denied. Please type your city.");
        setDetecting(false);
      }
    );
  };

  const handleSelect = (loc) => {
    setQuery(loc);
    setSuggestions([]);
    onUpdate({ location: loc });
  };

  const handleConfirm = () => {
    if (query.trim()) onUpdate({ location: query.trim() });
    onNext();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex flex-col items-center min-h-[80vh] px-5 py-10"
    >
      <button
        onClick={onBack}
        className="self-start mb-6 min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 hover:bg-purple-800/50 transition-colors flex items-center gap-2 text-base font-semibold"
      >
        ← Back
      </button>

      <div className="text-3xl mb-4 opacity-70">🌍</div>
      <h2 className="text-2xl font-bold text-white mb-2 text-center">Where Were You Born?</h2>
      <p className="text-gray-400 text-sm mb-8 text-center max-w-xs">
        Your birth location powers your astrological chart.
      </p>

      {/* Auto-detect button */}
      <button
        onClick={handleDetect}
        disabled={detecting}
        className="flex items-center gap-2 px-5 py-3 mb-5 rounded-full border border-purple-700/40 bg-purple-900/20 hover:bg-purple-900/40 text-purple-200 text-sm font-semibold transition-all disabled:opacity-50 w-full max-w-sm justify-center"
      >
        {detecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
        {detecting ? "Detecting…" : "Auto-Detect My Location"}
      </button>

      <div className="w-full max-w-sm relative">
        {/* Search input */}
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          <input
            type="text"
            placeholder="City, State/Province, Country"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setError(""); }}
            className="w-full h-12 pl-10 pr-4 bg-white/5 border border-purple-800/30 text-white placeholder:text-gray-500 rounded-xl text-sm focus:outline-none focus:border-purple-600 transition-colors"
          />
        </div>

        {/* Dropdown suggestions */}
        {suggestions.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="absolute top-full left-0 right-0 mt-1 bg-[#12091f] border border-purple-800/40 rounded-xl overflow-hidden z-20 shadow-2xl"
          >
            {suggestions.map((s) => (
              <button
                key={s}
                onClick={() => handleSelect(s)}
                className="w-full text-left px-4 py-3 text-gray-300 text-sm hover:bg-purple-900/30 transition-all flex items-center gap-2 border-b border-purple-900/20 last:border-0"
              >
                <MapPin className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                {s}
              </button>
            ))}
          </motion.div>
        )}
      </div>

      {/* Quick picks */}
      {!query && (
        <div className="w-full max-w-sm mt-4">
          <p className="text-gray-600 text-xs mb-2 text-center">Quick picks</p>
          <div className="flex flex-wrap gap-2 justify-center">
            {QUICK_PICKS.slice(0, 6).map((s) => (
              <button
                key={s}
                onClick={() => handleSelect(s)}
                className="px-3 py-1.5 rounded-full bg-white/5 border border-purple-800/30 text-gray-400 text-xs hover:bg-white/10 transition-all"
              >
                {s.split(",")[0]}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-red-400 text-xs mt-3">{error}</p>}

      {/* Confirm button */}
      <motion.button
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.97 }}
        onClick={handleConfirm}
        className="relative w-full max-w-sm py-4 rounded-full text-white font-semibold text-base overflow-hidden group mt-8"
      >
        <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900 group-hover:from-red-800 group-hover:to-purple-800 transition-all" />
        <div className="absolute inset-0 border border-red-600/30 rounded-full" />
        <span className="relative z-10">{query.trim() ? "Confirm Location → Continue" : "Continue without Location →"}</span>
      </motion.button>
    </motion.div>
  );
}