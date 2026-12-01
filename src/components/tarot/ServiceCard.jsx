import React from "react";
import { motion } from "framer-motion";
import { ExternalLink, Clock, Loader, CheckCircle } from "lucide-react";

const STATUS_CONFIG = {
  pending: { icon: Clock, color: "text-amber-400", bg: "bg-amber-900/20 border-amber-700/30", label: "Pending" },
  in_progress: { icon: Loader, color: "text-blue-400", bg: "bg-blue-900/20 border-blue-700/30", label: "In Progress" },
  completed: { icon: CheckCircle, color: "text-green-400", bg: "bg-green-900/20 border-green-700/30", label: "Completed" },
};

export default function ServiceCard({ service }) {
  const cfg = STATUS_CONFIG[service.status] || STATUS_CONFIG.pending;
  const Icon = cfg.icon;
  let videoUrl = service.video_url || "";
  if (videoUrl) {
    try {
      const parsed = new URL(videoUrl);
      if (
        ["youtube.com", "www.youtube.com", "youtu.be", "www.youtube-nocookie.com"].includes(parsed.hostname)
      ) {
        parsed.searchParams.set("autoplay", "1");
        parsed.searchParams.set("mute", "1");
        if (!parsed.searchParams.has("rel")) parsed.searchParams.set("rel", "0");
        videoUrl = parsed.href;
      }
    } catch {
      videoUrl = "";
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl border border-purple-800/30 bg-white/5 p-5"
    >
      <div className="flex items-center justify-between mb-3">
        <p className="text-white font-semibold">{service.service_type}</p>
        <span className={`flex items-center gap-1 text-xs px-2 py-1 rounded-full border ${cfg.bg} ${cfg.color}`}>
          <Icon className="w-3 h-3" />
          {cfg.label}
        </span>
      </div>

      {service.status === "pending" && (
        <p className="text-gray-500 text-sm">Your reading is being prepared. We'll notify you when it's ready.</p>
      )}
      {service.status === "in_progress" && (
        <p className="text-gray-400 text-sm">Your reader is working on your request.</p>
      )}
      {service.status === "completed" && (
        <div className="flex flex-col gap-3 mt-2">
          {service.video_url && (
            <div className="rounded-xl overflow-hidden border border-purple-800/30 aspect-video">
              <iframe
                className="w-full h-full"
                src={videoUrl}
                title="Your Reading"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          )}
          {service.meeting_link && (
            <button
              onClick={() => window.open(service.meeting_link, "_blank")}
              className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-purple-900/30 border border-purple-700/40 text-purple-300 text-sm hover:bg-purple-900/50 transition-all"
            >
              <ExternalLink className="w-4 h-4" />
              Join Session
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
}