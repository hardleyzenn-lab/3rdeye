import React from "react";
import { motion } from "framer-motion";
import { BookOpen, Home as HomeIcon, LogOut, Tag, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";

export default function StickyCTA({ onHome, onDrawCard, onSignOut }) {
  const navigate = useNavigate();

  return (
    <motion.header
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      className="fixed top-0 left-0 right-0 z-50 border-b border-purple-900/30 bg-black/80 px-3 py-2 backdrop-blur-md sm:px-4 sm:py-2.5"
    >
      <nav
        aria-label="Main navigation"
        className={`grid ${onSignOut ? "grid-cols-[44px_44px_minmax(0,1fr)_44px_44px_44px]" : "grid-cols-[44px_44px_minmax(0,1fr)_44px_44px]"} gap-1 sm:flex sm:gap-2`}
      >
        <button
          onClick={onHome}
          aria-label="Home"
          className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-purple-700/40 bg-purple-900/20 text-sm font-semibold text-purple-200 transition-all hover:bg-purple-900/40 sm:w-auto sm:px-4"
        >
          <HomeIcon aria-hidden="true" className="h-4 w-4 sm:hidden" />
          <span className="hidden sm:inline">Home</span>
        </button>
        <button
          onClick={() => navigate("/offers")}
          aria-label="Offers"
          className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-amber-700/40 bg-amber-950/20 text-sm font-semibold text-amber-200 transition-all hover:bg-amber-950/40 sm:w-auto sm:px-4"
        >
          <Tag aria-hidden="true" className="h-4 w-4 sm:hidden" />
          <span className="hidden sm:inline">Offers</span>
        </button>
        <button
          onClick={onDrawCard}
          aria-label="Draw Your Cards"
          className="group relative flex min-h-11 min-w-0 items-center justify-center overflow-hidden rounded-full sm:flex-1 sm:py-2.5"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900 group-hover:from-red-800 group-hover:via-red-700 group-hover:to-purple-800 transition-all" />
          <div className="absolute inset-0 border border-red-600/30 rounded-full" />
          <span className="relative z-10 whitespace-nowrap text-xs font-semibold text-white sm:text-sm">
            <span className="sm:hidden">✦ Draw</span>
            <span className="hidden sm:inline">✦ Draw Your Cards</span>
          </span>
        </button>
        <button
          onClick={() => navigate("/definitions")}
          aria-label="Card meanings"
          className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-purple-700/40 bg-purple-900/20 text-sm font-semibold text-purple-200 transition-all hover:bg-purple-900/40 sm:w-auto sm:px-4"
        >
          <BookOpen aria-hidden="true" className="h-4 w-4 sm:hidden" />
          <span className="hidden sm:inline">Meanings</span>
        </button>
        <button
          onClick={() => navigate("/account")}
          aria-label="Account"
          className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-sm font-semibold text-gray-400 transition-all hover:bg-white/10 sm:w-auto sm:px-4"
        >
          <UserRound aria-hidden="true" className="h-4 w-4 sm:hidden" />
          <span className="hidden sm:inline">Account</span>
        </button>
        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-red-900/40 bg-red-950/20 text-sm font-semibold text-red-200 transition-all hover:bg-red-950/50 sm:w-auto sm:px-4"
          >
            <LogOut aria-hidden="true" className="h-4 w-4 sm:hidden" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        )}
      </nav>
    </motion.header>
  );
}
