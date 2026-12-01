import React, { useRef } from "react";
import { motion } from "framer-motion";
import { Link, useLocation, useNavigate } from "react-router-dom";
import CosmicBackground from "@/components/tarot/CosmicBackground";
import StickyCTA from "@/components/tarot/StickyCTA";
import ServiceCatalog from "@/components/checkout/ServiceCatalog";
import { useAuth } from "@/lib/AuthContext";

export default function Offers() {
  const topRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const searchParams = new URLSearchParams(location.search);
  const serviceId = searchParams.get("service");
  const readingCreditType = searchParams.get("readingCreditType") === "ten_card"
    ? "ten_card"
    : "standard";

  return (
    <div className="min-h-screen relative" ref={topRef}>
      <CosmicBackground />
      <StickyCTA
        onHome={() => navigate("/")}
        onDrawCard={() => navigate("/?start=category")}
      />
      <div className="relative z-10 w-full max-w-6xl mx-auto px-4 pb-8 pt-20">

        {/* Header */}
        <div className="mb-8">
          <div className="text-center">
            <h1 className="text-3xl md:text-4xl font-bold text-white mb-2">Customized Reading</h1>
            <p className="text-gray-400 text-base">Simple readings for simple answers</p>
          </div>
        </div>

        {/* Split screen */}
        <div className="flex flex-col lg:flex-row gap-6">

          {/* VIDEO — top on mobile */}
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="lg:hidden"
          >
            <div className="rounded-2xl overflow-hidden border border-purple-800/30 shadow-2xl shadow-purple-900/30 aspect-[9/16] w-full max-w-xs mx-auto">
              <iframe
                className="w-full h-full"
                src="https://www.youtube.com/embed/H-KVJuSqFo8?rel=0"
                title="Paid Reading Preview"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
            <p className="text-gray-600 text-xs text-center mt-3 italic">See what a reading looks like</p>
          </motion.div>

          {/* LEFT: One-time service catalog + secure checkout */}
          <div className="flex-1 flex flex-col gap-5">
            <ServiceCatalog serviceId={serviceId} readingCreditType={readingCreditType} />

            <div className="flex flex-col items-center gap-1 mt-1">
              <p className="text-gray-500 text-xs">{user ? "Already have an account?" : "Create a free account or sign in:"}</p>
              <Link
                to={user ? "/account" : "/login"}
                className="button-link mt-1"
              >
              {user ? "View your account" : "Sign in or create an account"}
              </Link>
            </div>

            <p className="text-gray-700 text-xs text-center">
              For entertainment and spiritual guidance purposes only.
            </p>
          </div>

          {/* RIGHT: Video — desktop only */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="hidden lg:block lg:w-80 xl:w-96 flex-shrink-0"
          >
            <div className="sticky top-20">
              <div className="rounded-2xl overflow-hidden border border-purple-800/30 shadow-2xl shadow-purple-900/30 aspect-[9/16] w-full max-w-xs mx-auto lg:max-w-none">
                <iframe
                  className="w-full h-full"
                  src="https://www.youtube.com/embed/H-KVJuSqFo8?rel=0"
                  title="Paid Reading Preview"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
              <p className="text-gray-600 text-xs text-center mt-3 italic">See what a reading looks like</p>
            </div>
          </motion.div>

        </div>
      </div>
    </div>
  );
}