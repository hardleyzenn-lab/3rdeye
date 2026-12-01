import React, { useState } from "react";
import { motion } from "framer-motion";
import { Download, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { getTarotCardImage } from "./tarotData";
import defaultSpreadDocument from "../../../carddefine/Tarot Meanings Action_Environment.json";

function getPositionDescription(payload, slot) {
  if (typeof slot.positionDescription === "string" && slot.positionDescription) {
    return slot.positionDescription;
  }
  if (payload.meta?.subtitle?.toLowerCase() !== "automated extended reading") {
    return "";
  }

  const positionName = typeof slot.position === "string"
    ? slot.position.split(" · ")[0].trim()
    : "";
  const spread = defaultSpreadDocument.spreads?.find((item) => item.spread_name === payload.spreadName);
  const positions = Array.isArray(spread?.positions)
    ? spread.positions
    : spread?.sections?.flatMap((section) => section.positions || []) || [];
  return positions.find((position) => position.position === positionName)?.description || "";
}

function removeLegacyPositionDescription(meaning, positionDescription) {
  if (typeof meaning !== "string" || !positionDescription) return meaning;
  const suffix = `\n\n${positionDescription}`;
  if (meaning.endsWith(suffix)) return meaning.slice(0, -suffix.length).trimEnd();
  return meaning === positionDescription ? "" : meaning;
}

function ReaderPublishedReadingCard({ reading }) {
  const payload = reading.payload || reading;
  const meta = payload.meta || {};
  const client = payload.client || {};
  const media = payload.media || {};
  const isAutomatedExtendedReading = meta.subtitle?.trim().toLowerCase() === "automated extended reading";
  const slots = Array.isArray(payload.slots) ? payload.slots : [];
  const dateValue = meta.date || reading.createdAt || reading.created_date || reading.updatedAt;
  const parsedDate = dateValue
    ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(dateValue) ? `${dateValue}T00:00:00` : dateValue)
    : null;
  const date = parsedDate && !Number.isNaN(parsedDate.getTime())
    ? parsedDate.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
    : "";
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  const downloadBirthChart = async () => {
    setDownloading(true);
    setDownloadError("");
    try {
      const response = await fetch(`/api/readings/${encodeURIComponent(reading.id)}/birth-chart-pdf`, {
        credentials: "same-origin",
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || "Could not download the birth chart PDF.");
      }

      const file = await response.blob();
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = reading.birthChartPdfFilename || "birth-chart.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setDownloadError(error.message);
    } finally {
      setDownloading(false);
    }
  };

  let embedUrl = typeof media.embedUrl === "string" && /^https:\/\//i.test(media.embedUrl)
    ? media.embedUrl
    : "";
  if (embedUrl) {
    try {
      const parsed = new URL(embedUrl);
      if (
        ["youtube.com", "www.youtube.com", "youtu.be", "www.youtube-nocookie.com"].includes(parsed.hostname)
      ) {
        parsed.searchParams.set("autoplay", "1");
        parsed.searchParams.set("mute", "1");
        if (!parsed.searchParams.has("rel")) parsed.searchParams.set("rel", "0");
        embedUrl = parsed.href;
      }
    } catch {
      embedUrl = "";
    }
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4 rounded-2xl border border-purple-800/30 bg-white/5 p-5"
    >
      <header className="rounded-xl border border-purple-800/30 bg-black/20 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-purple-300">Reader reading</p>
            <h2 className="mt-1 text-xl font-bold text-white">{meta.title || reading.title || "Personalized Tarot Reading"}</h2>
            {meta.subtitle && <p className="mt-1 text-sm italic text-gray-300">{meta.subtitle}</p>}
          </div>
          <div className="text-right text-xs text-gray-400">
            {client.name && <p className="text-sm font-semibold text-gray-200">{client.name}</p>}
            {date && <p>{date}</p>}
          </div>
        </div>
        {meta.question && (
          <div className="mt-4 rounded-lg border border-purple-800/30 bg-black/30 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-300">Question / focus</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-gray-200">{meta.question}</p>
          </div>
        )}
      </header>

      {!isAutomatedExtendedReading && (
        <section className="rounded-xl border border-purple-800/30 bg-black/20 p-4">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-widest text-amber-300">Astrological placements</h3>
          <dl className="grid gap-3 sm:grid-cols-3">
            {[
              ["Sun", client.sun],
              ["Moon", client.moon],
              ["Rising", client.rising],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-black/30 p-3">
                <dt className="text-[10px] uppercase text-gray-500">{label}</dt>
                <dd className="mt-1 text-sm text-gray-200">{value || "Not specified"}</dd>
              </div>
            ))}
          </dl>
          {client.astrologyNotes && (
            <p className="mt-3 whitespace-pre-wrap rounded-lg bg-black/30 p-3 text-sm text-gray-300">
              {client.astrologyNotes}
            </p>
          )}
        </section>
      )}
      {reading.hasBirthChartPdf && (
        <div>
          <button
            type="button"
            onClick={downloadBirthChart}
            disabled={downloading}
            className="button-link border-purple-700/40 bg-purple-900/30 text-sm text-purple-100 hover:bg-purple-800/40 disabled:opacity-50"
          >
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download birth chart PDF
          </button>
          {downloadError && <p role="alert" className="mt-2 text-xs text-red-300">{downloadError}</p>}
        </div>
      )}

      {embedUrl && (
        <section className="rounded-xl border border-purple-800/30 bg-black/20 p-4">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-widest text-amber-300">Recorded video</h3>
          <div className="aspect-video overflow-hidden rounded-lg bg-black">
            <iframe
              src={embedUrl}
              title={meta.title || "Reader video"}
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        </section>
      )}

      <section className="rounded-xl border border-purple-800/30 bg-black/20 p-4">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-widest text-amber-300">
          {payload.spreadName || "Card"} spread
        </h3>
        {slots.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {slots.map((slot, index) => {
              const positionDescription = getPositionDescription(payload, slot);
              const legacyMeaning = removeLegacyPositionDescription(slot.meaning, positionDescription);
              return (
                <article key={slot.id || `${slot.position || "position"}-${index}`} className="rounded-lg border border-purple-800/20 bg-black/30 p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-purple-300">
                    {slot.position || `Card ${index + 1}`}
                  </p>
                  {positionDescription && (
                    <p className="mt-1 text-xs text-gray-400">{positionDescription}</p>
                  )}
                  <h4 className="mt-2 font-semibold text-white">{slot.cardName || "Card not selected"}</h4>
                  <p className="mt-1 text-xs text-gray-400">{slot.reversed ? "Reversed orientation" : "Upright orientation"}</p>
                  {getTarotCardImage(slot.cardName) && (
                    <div className="mt-3 aspect-[2/3] max-w-40 overflow-hidden rounded-lg border border-amber-700/40">
                      <img
                        src={getTarotCardImage(slot.cardName)}
                        alt={slot.cardName}
                        className={`h-full w-full object-cover${slot.reversed ? " rotate-180" : ""}`}
                        loading="lazy"
                      />
                    </div>
                  )}
                  {slot.cardMeaning || slot.positionMeaning || slot.aiSummary ? (
                    <>
                      {slot.cardMeaning && (
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-gray-300">
                          {slot.cardMeaning}
                        </p>
                      )}
                      {slot.positionMeaning && (
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-gray-400">
                          {slot.positionMeaning}
                        </p>
                      )}
                      {slot.aiSummary && (
                        <div className="mt-3 border-t border-purple-800/30 pt-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                            GPT card definition
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-gray-200">
                            {slot.aiSummary}
                          </p>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-gray-300">
                      {legacyMeaning || "No written interpretation provided for this card position."}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-gray-400">Your reader is preparing the card spread.</p>
        )}
      </section>

      {meta.summary && (
        <section className="rounded-xl border border-purple-800/30 bg-black/20 p-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-widest text-amber-300">Reading synthesis & guidance</h3>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-200">{meta.summary}</p>
        </section>
      )}
    </motion.article>
  );
}

export default function ReadingCard({ reading }) {
  if (!reading.isThreeCardReading) {
    return <ReaderPublishedReadingCard reading={reading} />;
  }

  const payload = reading.payload || reading;
  const date = new Date(reading.createdAt || reading.created_date || reading.updatedAt).toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric",
  });
  const cards = reading.cards || payload.cards || payload.slots?.map((slot) => slot.card).filter(Boolean) || [];
  const category = reading.category || payload.category || payload.meta?.category || "general";
  const summary = reading.ai_summary || payload.ai_summary || reading.reading_summary || payload.reading_summary || payload.meta?.summary;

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

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-purple-800/30 pt-4">
        <p className="text-sm text-gray-400">Want a deeper reading?</p>
        <Link
          to="/offers?service=automated-extended-reading"
          className="button-link text-sm"
        >
          Get an automated extended reading
        </Link>
      </div>
    </motion.div>
  );
}