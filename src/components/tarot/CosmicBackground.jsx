import React from "react";

const STARS = Array.from({ length: 64 }, (_, index) => ({
  left: `${(index * 37) % 100}%`,
  top: `${(index * 61) % 100}%`,
  opacity: 0.25 + ((index * 13) % 70) / 100,
  size: `${1 + (index % 2)}px`,
}));

export default function CosmicBackground() {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none bg-gradient-to-b from-[#090711] via-[#100b1b] to-[#09090b]">
      <div className="absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-purple-900/20 blur-3xl" />
      {STARS.map((star, index) => (
        <span
          key={index}
          className="absolute rounded-full bg-white"
          style={{ left: star.left, top: star.top, opacity: star.opacity, width: star.size, height: star.size }}
        />
      ))}
    </div>
  );
}