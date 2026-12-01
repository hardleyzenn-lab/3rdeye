import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { apiRequest } from "@/api/client";
import { getTarotCardImage, TAROT_CARDS } from "./tarotData";
import defaultSpreadDocument from "../../../carddefine/Tarot Meanings Action_Environment.json";

const JSON_FILES = import.meta.glob([
  "../../../carddefine/*.json",
  "!../../../carddefine/Tarot Meanings Action_Environment.json",
  "!../../../carddefine/AI Tarot Meanings.json",
], {
  import: "default",
});
const DEFAULT_LAYOUT_FILE = "Tarot Meanings Action_Environment.json";
const MEANING_SOURCES = [
  { match: /who\s*\/?\s*what/i, file: "tarot_meanings Who_What.json", fields: ["who", "what"] },
  { match: /action\s*\/?\s*environment/i, file: "Tarot Meanings Action_Environment.json", fields: ["action", "environment"] },
  { match: /present|current situation/i, file: "Tarot Meanings Present Situation.json", fields: ["present_situation"] },
  { match: /challenge/i, file: "Tarot Meanings Challenge.json", fields: ["challenge"] },
  { match: /need to focus/i, file: "Tarot Meanings Need to Focus.json", fields: ["need_to_focus"] },
  { match: /past.*leav|leav.*past/i, file: "Tarot Meanings Your Past_Leaving.json", fields: ["past_leaving"] },
  { match: /strength/i, file: "Tarot Meanings Strengths.json", fields: ["strengths"] },
  { match: /near future/i, file: "Tarot Meanings Future.json", fields: ["near_future"] },
  { match: /potential outcome/i, file: "Tarot Meanings Future.json", fields: ["future"] },
  { match: /advice/i, file: "Tarot Meanings Advice_2.json", fields: ["advice"] },
  { match: /environment/i, file: "Tarot Meanings External Influences.json", fields: ["external_influences"] },
  { match: /hope.*fear/i, file: "Tarot Meanings Hopes & Fears.json", fields: ["hopes_and_fears"] },
  { match: /past influence/i, file: "Tarot Meanings Past Influence.json", fields: ["past_influence"] },
  { match: /root cause/i, file: "Tarot Meanings Root Cause_2.json", fields: ["root_cause"] },
];

function getFilename(path) {
  return path.split(/[\\/]/).pop();
}

async function loadJsonFile(filename) {
  if (filename === DEFAULT_LAYOUT_FILE) return defaultSpreadDocument;
  const entry = Object.entries(JSON_FILES).find(([path]) => getFilename(path) === filename);
  if (!entry) {
    throw new Error(`Could not find "${filename}" in the carddefine folder.`);
  }
  return entry[1]();
}

function normalizeSpreads(document) {
  if (Array.isArray(document?.spreads)) return document.spreads;
  if (Array.isArray(document?.positions)) return [document];
  return [];
}

function getPositions(spread) {
  const positions = Array.isArray(spread?.positions)
    ? spread.positions
    : Array.isArray(spread?.sections)
      ? spread.sections.flatMap((section) => section.positions || [])
      : [];
  return positions.filter((position) => position && typeof position === "object");
}

function getCardRecord(data, cardName) {
  const records = Array.isArray(data) ? data : data?.cards;
  if (!Array.isArray(records)) return null;
  return records.find((record) => (
    record.card_name?.toLowerCase() === cardName.toLowerCase()
  )) || null;
}

function asMeaningText(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.filter((item) => typeof item === "string").join("; ");
  return "";
}

function getPositionSource(position) {
  if (typeof position.meaningFile === "string" && typeof position.meaningField === "string") {
    return { file: position.meaningFile, fields: [position.meaningField] };
  }
  const title = `${position.title || ""} ${position.position || ""} ${position.meaningKey || ""}`;
  return MEANING_SOURCES.find((source) => source.match.test(title)) || null;
}

async function buildReading(spread) {
  const positions = getPositions(spread);
  if (!positions.length) {
    throw new Error("The selected layout does not contain any card positions.");
  }

  const [pipCards, pipMeanings, summaryData, symbolismData, aiMeaningsResult] = await Promise.all([
    loadJsonFile("Pip Cards.json"),
    loadJsonFile("Pip Meaning.json"),
    loadJsonFile("Tarot Meanings Summary.json"),
    loadJsonFile("Tarot Symbolism and Archetypal Guide-v2.json"),
    apiRequest("/api/tarot/ai-meanings"),
  ]);
  if (
    !Array.isArray(pipCards)
    || !Array.isArray(pipMeanings)
    || !Array.isArray(summaryData)
    || !Array.isArray(symbolismData)
    || !Array.isArray(aiMeaningsResult.meanings)
  ) {
    throw new Error("The tarot card data files have an unexpected format.");
  }
  const aiMeanings = aiMeaningsResult.meanings;

  const deck = [
    ...TAROT_CARDS.map((card) => ({ ...card, image: card.image || getTarotCardImage(card.name) })),
    ...pipCards.map((card) => {
      return {
        name: card.card_name,
        image: getTarotCardImage(card.card_name),
      };
    }),
  ];
  if (deck.length < positions.length) {
    throw new Error("There are not enough tarot cards in the deck for this layout.");
  }

  const meaningFiles = [...new Set(
    positions.map(getPositionSource).filter(Boolean).map((source) => source.file),
  )];
  const meaningDataByFile = Object.fromEntries(await Promise.all(
    meaningFiles.map(async (filename) => [filename, await loadJsonFile(filename)]),
  ));

  const shuffledDeck = [...deck];
  for (let index = shuffledDeck.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffledDeck[index], shuffledDeck[swapIndex]] = [shuffledDeck[swapIndex], shuffledDeck[index]];
  }

  const readings = positions.map((position, index) => {
    const card = shuffledDeck[index];
    const cardRecord = getCardRecord(summaryData, card.name);
    const cardMeaning = [
      asMeaningText(cardRecord?.core_story),
      asMeaningText(cardRecord?.general),
    ].filter(Boolean).join("\n\n");
    if (!cardMeaning) {
      throw new Error(`Could not find a card definition for "${card.name}" in Tarot Meanings Summary.json.`);
    }

    const source = getPositionSource(position);
    const record = source
      ? getCardRecord(meaningDataByFile[source.file], card.name)
      : null;
    const positionMeaning = source
      ? source.fields.map((field) => asMeaningText(record?.[field])).filter(Boolean).join("\n\n")
      : asMeaningText(position.meaning);

    return {
      position: position.position || `Card ${index + 1}`,
      positionTitle: position.title || "",
      positionDescription: asMeaningText(position.description),
      cardName: card.name,
      cardImage: card.image,
      cardMeaning,
      aiSummary: getCardRecord(aiMeanings, card.name)?.ai_summary || "",
      cardSources: {
        pipMeaning: getCardRecord(pipMeanings, card.name),
        pipCard: getCardRecord(pipCards, card.name),
        tarotSummary: getCardRecord(summaryData, card.name),
        symbolism: getCardRecord(symbolismData, card.name),
        positionGuidance: record ? {
          how_it_crosses: asMeaningText(record.how_it_crosses),
          cross_talks: Array.isArray(record.cross_talks)
            ? record.cross_talks.filter((item) => typeof item === "string")
            : [],
        } : null,
      },
      positionMeaning: positionMeaning
        || asMeaningText(position.meaning),
    };
  });

  return {
    readings,
    layoutName: spread.spread_name || spread.name || "Tarot reading",
  };
}

export default function LayoutReading({
  layoutFile = DEFAULT_LAYOUT_FILE,
  onCreditUsed,
  cardCounts,
  heading = "Automated Extended Readings",
}) {
  const [layoutDocument, setLayoutDocument] = useState(null);
  const [reading, setReading] = useState(null);
  const [readingSpreadIndex, setReadingSpreadIndex] = useState(null);
  const [loadingLayout, setLoadingLayout] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [generatingDefinitions, setGeneratingDefinitions] = useState(false);
  const [activeSpreadIndex, setActiveSpreadIndex] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoadingLayout(true);
    setError("");
    setLayoutDocument(null);
    setReading(null);
    setReadingSpreadIndex(null);

    loadJsonFile(getFilename(layoutFile))
      .then((document) => {
        if (!active) return;
        if (!normalizeSpreads(document).length) {
          throw new Error("The selected JSON file does not define any spreads or card positions.");
        }
        setLayoutDocument(document);
        setReading(null);
        setReadingSpreadIndex(null);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message);
      })
      .finally(() => {
        if (active) setLoadingLayout(false);
      });

    return () => {
      active = false;
    };
  }, [layoutFile]);

  const spreads = useMemo(() => normalizeSpreads(layoutDocument), [layoutDocument]);
  const orderedSpreads = useMemo(
    () => [...spreads]
      .filter((spread) => !cardCounts || cardCounts.includes(getPositions(spread).length))
      .sort((first, second) => getPositions(first).length - getPositions(second).length),
    [spreads, cardCounts],
  );

  const handleDraw = async (spread, spreadIndex) => {
    if (!spread) return;
    setActiveSpreadIndex(spreadIndex);
    setReadingSpreadIndex(spreadIndex);
    setDrawing(true);
    setGeneratingDefinitions(false);
    setError("");
    setReading(null);
    try {
      const nextReading = await buildReading(spread);
      setReading(nextReading);
      setDrawing(false);
      setGeneratingDefinitions(true);
      const result = await apiRequest("/api/readings/generate", {
        method: "POST",
        body: {
          kind: "layout_spread",
          layoutName: nextReading.layoutName,
          cards: nextReading.readings.map((card) => ({
            position: card.position,
            positionTitle: card.positionTitle,
            positionDescription: card.positionDescription,
            cardName: card.cardName,
            cardMeaning: card.cardMeaning,
            positionMeaning: card.positionMeaning,
            sources: card.cardSources,
          })),
        },
      });
      if (!Array.isArray(result.cardSummaries)) {
        throw new Error("The server returned an unexpected set of card definitions.");
      }
      setReading((current) => current && ({
        ...current,
        readings: current.readings.map((card) => ({
          ...card,
          aiSummary: result.cardSummaries.find((summary) => (
            summary.card_name?.toLowerCase() === card.cardName.toLowerCase()
          ))?.ai_summary || card.aiSummary,
        })),
      }));
      onCreditUsed?.(result);
    } catch (drawError) {
      setError(drawError.message);
    } finally {
      setDrawing(false);
      setGeneratingDefinitions(false);
      setActiveSpreadIndex(null);
    }
  };

  return (
    <section className="space-y-5 rounded-2xl border border-purple-800/30 bg-white/5 p-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">{heading}</h2>
          <p className="mt-1 text-sm text-gray-400">
            Choose a spread for an automated reading with card meanings and saved AI definitions for each card.
          </p>
        </div>
      </header>

      <div className="flex flex-col gap-4">
        {orderedSpreads.map((spread, index) => {
          const cardCount = getPositions(spread).length;
          const descriptions = {
            3: "Quick insight into the subject, situation, and near-future direction.",
            5: "Explore the theme, influences, advice, and potential outcome.",
            10: "A deeper exploration of your foundation, inner landscape, and external dynamics.",
          };
          const isActive = activeSpreadIndex === index;

          return (
            <div
              key={`${spread.spread_number || index}-${spread.spread_name || spread.name}`}
              className="space-y-4"
            >
              <motion.article
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.06 }}
                className="rounded-2xl border border-purple-500/40 bg-gradient-to-br from-purple-950/60 via-black/70 to-black/90 shadow-[0_0_28px_rgba(168,85,247,0.12)]"
              >
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-2xl text-purple-300">✦</span>
                      <h3 className="font-bold text-white">
                        {spread.spread_name || spread.name || `Spread ${index + 1}`}
                      </h3>
                      <span className="rounded-full border border-purple-700/40 bg-purple-900/30 px-2.5 py-1 text-xs text-purple-200">
                        {cardCount} cards
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-gray-400">
                      {descriptions[cardCount] || `${cardCount}-card spread with saved AI definitions for each card.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDraw(spread, index)}
                    disabled={loadingLayout || drawing || generatingDefinitions || cardCount === 0}
                    className="button-link w-full justify-center border-purple-700/40 bg-purple-900/30 text-purple-100 hover:bg-purple-800/40 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    {isActive && drawing
                      ? "Drawing cards..."
                      : isActive && generatingDefinitions
                        ? "Generating card definitions..."
                        : `Draw ${cardCount}-card spread`}
                  </button>
                </div>
              </motion.article>

              {error && readingSpreadIndex === index && (
                <p role="alert" className="rounded-lg border border-red-800/40 bg-red-950/40 p-3 text-sm text-red-200">
                  {error}
                </p>
              )}

              {reading && readingSpreadIndex === index && (
                <>
                  <section className="space-y-3">
                    <h3 className="text-base font-semibold text-white">{reading.layoutName}</h3>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {reading.readings.map((card, cardIndex) => (
                        <article
                          key={`${card.position}-${card.cardName}-${cardIndex}`}
                          className="rounded-xl border border-purple-800/30 bg-black/20 p-4"
                        >
                          <p className="text-xs font-semibold uppercase tracking-wide text-purple-300">
                            {card.position}{card.positionTitle ? ` · ${card.positionTitle}` : ""}
                          </p>
                          {card.positionDescription && (
                            <p className="mt-1 text-xs text-gray-400">{card.positionDescription}</p>
                          )}
                          <h4 className="mt-2 font-semibold text-white">{card.cardName}</h4>
                          {card.cardImage && (
                            <img
                              src={card.cardImage}
                              alt={card.cardName}
                              loading="lazy"
                              className="mt-3 aspect-[2/3] w-full max-w-40 rounded-lg border border-amber-700/40 object-cover"
                            />
                          )}
                          {card.cardMeaning && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-gray-300">{card.cardMeaning}</p>}
                          {card.positionMeaning && (
                            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-gray-400">{card.positionMeaning}</p>
                          )}
                          {(card.aiSummary || generatingDefinitions) && (
                            <div className="mt-3 border-t border-purple-800/30 pt-3">
                              <p className="text-xs font-semibold uppercase tracking-wide text-amber-300">
                                GPT card definition
                              </p>
                              {card.aiSummary
                                ? <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-gray-200">{card.aiSummary}</p>
                                : generatingDefinitions
                                  ? <p role="status" className="mt-1 text-xs text-gray-400">Generating card definition...</p>
                                  : null}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  </section>
                </>
              )}
            </div>
          );
        })}
      </div>

      {error && readingSpreadIndex === null && (
        <p role="alert" className="rounded-lg border border-red-800/40 bg-red-950/40 p-3 text-sm text-red-200">{error}</p>
      )}
    </section>
  );
}