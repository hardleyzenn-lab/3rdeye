import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Loader2, MapPin, Search } from "lucide-react";
import { apiRequest } from "@/api/client";

export default function StepLocationSelect({ data, onUpdate, onNext, onBack }) {
  const [selectedLocation, setSelectedLocation] = useState(() => {
    if (!data.locationId || !data.locationCoordinates || !data.location) return null;
    return {
      id: data.locationId,
      label: data.location,
      latitude: data.locationCoordinates.latitude,
      longitude: data.locationCoordinates.longitude,
    };
  });
  const [query, setQuery] = useState(selectedLocation?.label || "");
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const searchTerm = query.trim();
    if (searchTerm.length < 2 || selectedLocation?.label === searchTerm) {
      setSuggestions([]);
      setSearching(false);
      return undefined;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      setError("");
      try {
        const result = await apiRequest(`/api/locations/search?q=${encodeURIComponent(searchTerm)}`);
        if (active) setSuggestions(result.locations);
      } catch (requestError) {
        if (active) setError(requestError.message);
      } finally {
        if (active) setSearching(false);
      }
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, selectedLocation]);

  const handleQueryChange = (event) => {
    const value = event.target.value;
    setQuery(value);
    setSelectedLocation(null);
    setSuggestions([]);
    setSearching(false);
    setError("");
    onUpdate({ location: "", locationId: null, locationCoordinates: null });
  };

  const handleSelect = (location) => {
    setSelectedLocation(location);
    setQuery(location.label);
    setSuggestions([]);
    setError("");
    onUpdate({
      location: location.label,
      locationId: location.id,
      locationCoordinates: {
        latitude: location.latitude,
        longitude: location.longitude,
      },
    });
  };

  const handleConfirm = () => {
    if (!selectedLocation) {
      setError("Choose a city from the search results before continuing.");
      return;
    }
    onNext();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex min-h-[80vh] flex-col items-center px-5 py-10"
    >
      <button
        type="button"
        onClick={onBack}
        className="self-start mb-6 min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 hover:bg-purple-800/50 transition-colors flex items-center gap-2 text-base font-semibold"
      >
        ← Back
      </button>

      <div className="text-3xl mb-4 opacity-70">🌍</div>
      <h2 className="text-2xl font-bold text-white mb-2 text-center">Where Were You Born?</h2>
      <p className="text-gray-400 text-sm mb-8 text-center max-w-xs">
        Search the worldwide city list, select your birth location, then confirm it to continue.
      </p>

      <div className="relative w-full max-w-sm">
        <label htmlFor="birth-location-search" className="mb-2 block text-gray-300 text-sm">
          Birth city
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <input
            id="birth-location-search"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-controls="birth-location-results"
            aria-expanded={suggestions.length > 0}
            autoComplete="off"
            placeholder="Type a city, region, or country"
            value={query}
            onChange={handleQueryChange}
            className="h-12 w-full rounded-xl border border-purple-800/30 bg-white/5 pl-10 pr-4 text-sm text-white placeholder:text-gray-500 transition-colors focus:border-purple-600 focus:outline-none"
          />
          {searching && <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-purple-300" />}
        </div>

        {suggestions.length > 0 && (
          <ul
            id="birth-location-results"
            role="listbox"
            className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-purple-800/40 bg-[#12091f] shadow-2xl"
          >
            {suggestions.map((location) => (
              <li key={location.id} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={selectedLocation?.id === location.id}
                  onClick={() => handleSelect(location)}
                  className="flex w-full items-center gap-3 border-b border-purple-900/20 px-4 py-3 text-left text-sm text-gray-200 transition last:border-0 hover:bg-purple-900/30"
                >
                  <MapPin className="h-4 w-4 shrink-0 text-purple-400" />
                  <span>{location.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {query.trim().length >= 2 && !searching && suggestions.length === 0 && !error && !selectedLocation && (
        <p className="mt-3 w-full max-w-sm text-center text-xs text-gray-500">
          No city found. Try another spelling or include the region or country.
        </p>
      )}
      {error && <p role="alert" className="mt-3 w-full max-w-sm text-center text-sm text-red-300">{error}</p>}

      {selectedLocation && (
        <p role="status" className="mt-4 flex w-full max-w-sm items-center gap-2 rounded-lg border border-green-800/40 bg-green-950/30 p-3 text-sm text-green-200">
          <MapPin className="h-4 w-4 shrink-0" />
          Confirmed selection: {selectedLocation.label}
        </p>
      )}

      <motion.button
        type="button"
        whileHover={selectedLocation ? { scale: 1.02 } : undefined}
        whileTap={selectedLocation ? { scale: 0.97 } : undefined}
        onClick={handleConfirm}
        disabled={!selectedLocation || searching}
        className="relative mt-8 w-full max-w-sm overflow-hidden rounded-full py-4 text-base font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-40"
      >
        <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900" />
        <div className="absolute inset-0 rounded-full border border-red-600/30" />
        <span className="relative z-10">Confirm Location → Continue</span>
      </motion.button>
    </motion.div>
  );
}
