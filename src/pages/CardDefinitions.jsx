import { useEffect, useMemo, useState } from "react";
import { BookOpen, Sparkles } from "lucide-react";

import CosmicBackground from "@/components/tarot/CosmicBackground";
import StickyCTA from "@/components/tarot/StickyCTA";
import { getTarotCardImage } from "@/components/tarot/tarotData";
import { apiRequest } from "@/api/client";
import { useNavigate } from "react-router-dom";

const SUITS = [
  { name: "Wands", symbol: "♧", theme: "Inspiration, energy & action" },
  { name: "Cups", symbol: "♡", theme: "Feelings, connection & intuition" },
  { name: "Swords", symbol: "⚔", theme: "Thought, truth & decisions" },
  { name: "Pentacles", symbol: "◇", theme: "Work, resources & the tangible" },
];

function MeaningDetails({ meaning, visualTags, aiSummary }) {
  if (!meaning && !aiSummary) {
    return (
      <div className="mt-4 border-t border-white/10 pt-4">
        <p className="text-sm leading-6 text-purple-100/70">
          An expanded interpretation for this card is not available in the current meaning files yet.
        </p>
        {visualTags?.length > 0 && (
          <p className="mt-3 text-xs leading-5 text-purple-200/60">
            <span className="font-semibold text-purple-200/80">Pip card imagery: </span>
            {visualTags.join(" · ")}
          </p>
        )}
      </div>
    );
  }

  const symbolMeanings = Object.entries(meaning?.symbol_meanings || {});

  return (
    <div className="mt-4 border-t border-white/10 pt-4">
      {aiSummary && <p className="text-sm leading-6 text-purple-100/85">{aiSummary}</p>}
      {meaning?.number_meaning && (
        <p className={`${aiSummary ? "mt-3 " : ""}text-sm leading-6 text-purple-100/80`}>{meaning.number_meaning}</p>
      )}
      {meaning?.connection_to_archetype && (
        <p className="mt-3 text-sm leading-6 text-amber-100/75">{meaning.connection_to_archetype}</p>
      )}
      {visualTags?.length > 0 && (
        <p className="mt-3 text-xs leading-5 text-purple-200/60">
          <span className="font-semibold text-purple-200/80">Pip card imagery: </span>
          {visualTags.join(" · ")}
        </p>
      )}
      {symbolMeanings.length > 0 && (
        <details className="group mt-4">
          <summary className="w-fit cursor-pointer list-none text-xs font-semibold text-purple-300 hover:text-purple-100 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Explore the card symbols +</span>
            <span className="hidden group-open:inline">Hide card symbols −</span>
          </summary>
          <dl className="mt-3 space-y-3">
            {symbolMeanings.map(([symbol, description]) => (
              <div key={symbol}>
                <dt className="text-xs font-semibold text-purple-100">{symbol}</dt>
                <dd className="mt-1 text-sm leading-6 text-white/65">{description}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}

function CardMeaning({ card, meaning, visualTags, aiMeaning }) {
  const aiSummary = aiMeaning?.ai_summary?.trim();
  const image = getTarotCardImage(card.card_name);

  return (
    <article className="rounded-2xl border border-purple-300/10 bg-[#15111f]/85 p-5 shadow-lg shadow-black/10">
      <div className="flex items-start gap-4">
        <img
          src={image}
          alt={card.card_name}
          loading="lazy"
          decoding="async"
          className="h-36 w-24 shrink-0 rounded-xl border border-white/10 object-cover shadow-md shadow-black/30 sm:h-40 sm:w-28"
        />
        <div className="min-w-0 pt-1">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-purple-300/70">
            {meaning?.archetype || card.archetype || "Card meaning"}
          </p>
          <h3 className="mt-1 text-xl font-semibold text-white">{card.card_name}</h3>
        </div>
      </div>
      <MeaningDetails meaning={meaning} visualTags={visualTags} aiSummary={aiSummary} />
    </article>
  );
}

export default function CardDefinitions() {
  const navigate = useNavigate();
  const [arcana, setArcana] = useState("major");
  const [selectedSuit, setSelectedSuit] = useState("Wands");
  const [datasets, setDatasets] = useState(null);
  const [dataError, setDataError] = useState("");
  const [aiMeanings, setAiMeanings] = useState([]);
  const [aiError, setAiError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      import("../../carddefine/Pip Cards.json"),
      import("../../carddefine/Pip Meaning.json"),
    ]).then(([cardsModule, meaningsModule]) => {
      if (!active) return;
      if (!Array.isArray(cardsModule.default) || !Array.isArray(meaningsModule.default)) {
        throw new Error("The tarot card data files have an unexpected format.");
      }
      setDatasets({ pipCards: cardsModule.default, pipMeanings: meaningsModule.default });
    }).catch((error) => {
      console.error("Unable to load card definition data.", error);
      if (active) setDataError("Card definitions could not be loaded. Please try again later.");
    });

    apiRequest("/api/tarot/ai-meanings")
      .then(({ meanings }) => {
        if (!Array.isArray(meanings)) {
          throw new Error("The AI tarot definitions have an unexpected format.");
        }
        if (active) setAiMeanings(meanings);
      })
      .catch((error) => {
        console.error("Unable to load AI tarot definitions.", error);
        if (active) setAiError("AI definitions could not be loaded; available Pip meanings are still shown.");
      });

    return () => {
      active = false;
    };
  }, []);

  const pipCards = datasets?.pipCards || [];
  const pipMeanings = datasets?.pipMeanings || [];
  const meaningByName = useMemo(
    () => new Map(pipMeanings.map((meaning) => [meaning.card_name, meaning])),
    [pipMeanings],
  );
  const aiMeaningByName = useMemo(
    () => new Map(aiMeanings.map((meaning) => [meaning.card_name, meaning])),
    [aiMeanings],
  );
  const visualsByName = useMemo(
    () => new Map(pipCards.map((card) => [card.card_name, card.visual_tags])),
    [pipCards],
  );
  const majorCards = useMemo(
    () => Array.from(new Map(
      pipMeanings
        .filter((meaning) => /^\d+$/.test(meaning.card_number))
        .map((meaning) => [meaning.card_name, meaning]),
    ).values()),
    [pipMeanings],
  );
  const minorCards = useMemo(
    () => pipCards.filter((card) => card.suit === selectedSuit),
    [pipCards, selectedSuit],
  );

  return (
    <div className="relative min-h-screen">
      <CosmicBackground />
      <StickyCTA
        onHome={() => navigate("/")}
        onDrawCard={() => navigate("/?start=category")}
      />

      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-20 pt-24 sm:px-6">
        <header className="mx-auto max-w-3xl text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-300/20 bg-purple-500/10 text-purple-200">
            <BookOpen aria-hidden="true" className="h-6 w-6" />
          </div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.24em] text-purple-300">
            The card guide
          </p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
            Tarot definitions
          </h1>
          <p className="mt-4 text-base leading-7 text-white/65">
            Explore the archetypes, number meanings, symbols, and visual details behind the cards.
          </p>
        </header>

        <div className="mx-auto mt-9 flex w-fit rounded-full border border-white/10 bg-black/30 p-1" aria-label="Choose arcana">
          {[
            { id: "major", label: "Major Arcana" },
            { id: "minor", label: "Minor Arcana" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setArcana(item.id)}
              aria-pressed={arcana === item.id}
              className={`min-h-11 rounded-full px-5 text-sm font-semibold transition-colors ${
                arcana === item.id
                  ? "bg-purple-700/80 text-white shadow"
                  : "text-white/60 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {dataError && (
          <p role="alert" className="mx-auto mt-8 max-w-3xl rounded-xl border border-red-800/40 bg-red-950/40 p-4 text-sm text-red-200">
            {dataError}
          </p>
        )}
        {aiError && (
          <p role="status" className="mx-auto mt-4 max-w-3xl rounded-xl border border-amber-800/30 bg-amber-950/30 p-4 text-sm text-amber-100/80">
            {aiError}
          </p>
        )}
        {!datasets && !dataError ? (
          <p role="status" className="mt-12 text-center text-sm text-white/60">
            Loading card definitions…
          </p>
        ) : arcana === "major" ? (
          <section aria-labelledby="major-heading" className="mt-10">
            <div className="mb-5 flex items-center gap-3">
              <Sparkles aria-hidden="true" className="h-5 w-5 text-amber-300" />
              <div>
                <h2 id="major-heading" className="text-2xl font-semibold text-white">Major Arcana</h2>
                <p className="mt-1 text-sm text-white/55">The 22 archetypal chapters of the journey.</p>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {majorCards.map((card) => (
                <CardMeaning
                  key={card.card_name}
                  card={card}
                  meaning={meaningByName.get(card.card_name)}
                  aiMeaning={aiMeaningByName.get(card.card_name)}
                />
              ))}
            </div>
          </section>
        ) : (
          <section aria-labelledby="minor-heading" className="mt-10">
            <div className="mb-5 flex items-center gap-3">
              <Sparkles aria-hidden="true" className="h-5 w-5 text-amber-300" />
              <div>
                <h2 id="minor-heading" className="text-2xl font-semibold text-white">Minor Arcana</h2>
                <p className="mt-1 text-sm text-white/55">Choose a suit to explore its cards and meanings.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {SUITS.map((suit) => (
                <button
                  key={suit.name}
                  type="button"
                  onClick={() => setSelectedSuit(suit.name)}
                  aria-pressed={selectedSuit === suit.name}
                  className={`min-h-28 rounded-2xl border p-4 text-left transition-colors ${
                    selectedSuit === suit.name
                      ? "border-purple-300/40 bg-purple-500/15 text-white"
                      : "border-white/10 bg-black/20 text-white/70 hover:border-purple-300/25 hover:bg-purple-500/10"
                  }`}
                >
                  <span className="flex items-center justify-between">
                    <span className="text-lg font-semibold">{suit.name}</span>
                    <span aria-hidden="true" className="text-2xl text-purple-200">{suit.symbol}</span>
                  </span>
                  <span className="mt-2 block text-xs text-white/50">{suit.theme}</span>
                </button>
              ))}
            </div>
            <div className="mb-4 mt-8 flex items-baseline justify-between gap-3">
              <h3 className="text-xl font-semibold text-white">{selectedSuit}</h3>
              <p className="text-sm text-white/50">{minorCards.length} cards</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {minorCards.map((card) => (
                <CardMeaning
                  key={card.card_name}
                  card={card}
                  meaning={meaningByName.get(card.card_name)}
                  visualTags={visualsByName.get(card.card_name)}
                  aiMeaning={aiMeaningByName.get(card.card_name)}
                />
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
