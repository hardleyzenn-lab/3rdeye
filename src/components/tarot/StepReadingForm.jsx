import React, { useRef, useState } from "react";
import { motion } from "framer-motion";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export default function StepReadingForm({ data, onUpdate, onNext, onBack }) {
  const [errors, setErrors] = useState({});
  const dateOfBirthRef = useRef(null);
  const consentRef = useRef(null);

  const validate = () => {
    const errs = {};
    const birthDate = typeof data.date_of_birth === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.date_of_birth)
      ? new Date(`${data.date_of_birth}T00:00:00.000Z`)
      : null;
    if (
      !birthDate
      || Number.isNaN(birthDate.getTime())
      || birthDate.toISOString().slice(0, 10) !== data.date_of_birth
      || data.date_of_birth > new Date().toISOString().slice(0, 10)
    ) {
      errs.date_of_birth = "Enter a valid date of birth that is not in the future";
    }
    if (!data.consent) errs.consent = "Consent is required to continue";
    setErrors(errs);
    if (errs.date_of_birth) {
      dateOfBirthRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      dateOfBirthRef.current?.querySelector("input")?.focus({ preventScroll: true });
    } else if (errs.consent) {
      consentRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      consentRef.current?.querySelector("button")?.focus({ preventScroll: true });
    }
    return Object.keys(errs).length === 0;
  };

  const advance = () => {
    if (validate()) onNext();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    advance();
  };

  const inputClass = "bg-white/5 border-purple-800/30 text-white placeholder:text-gray-500 h-12 rounded-xl focus:border-purple-600";

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex flex-col items-center py-12 px-6"
    >
      <button
        onClick={onBack}
        className="self-start mb-6 min-h-11 px-4 py-2 rounded-full border border-purple-500/60 bg-purple-900/30 text-purple-100 hover:bg-purple-800/50 transition-colors flex items-center gap-2 text-base font-semibold"
      >
        ← Back
      </button>

      <div className="text-3xl mb-4 opacity-70">☽</div>

      <h2 className="text-2xl md:text-3xl font-bold text-white mb-2 text-center">
        Tell Us About You
      </h2>

      <p className="text-gray-400 text-sm mb-8 text-center max-w-sm">
        This helps personalize your reading. The more we know, the better the cards speak.
      </p>

      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={advance}
            className="rounded-full border border-purple-700/40 px-3 py-1.5 text-xs font-medium text-purple-300 transition hover:border-purple-500/60 hover:text-purple-100"
          >
            Skip for now ↓
          </button>
        </div>

        {/* Date of Birth */}
        <div ref={dateOfBirthRef}>
          <Label className="text-gray-400 text-xs mb-1 block">Date of Birth <span className="text-purple-400">(required)</span></Label>
          <Input
            type="date"
            required
            max={new Date().toISOString().slice(0, 10)}
            value={data.date_of_birth || ""}
            onChange={(e) => {
              onUpdate({ date_of_birth: e.target.value });
              setErrors((current) => ({ ...current, date_of_birth: "" }));
            }}
            className={inputClass}
          />
          {errors.date_of_birth && <p className="text-red-400 text-xs mt-1">{errors.date_of_birth}</p>}
        </div>

        {/* Full Birth Name */}
        <div>
          <Label className="text-gray-400 text-xs mb-1 block">Full Birth Name <span className="text-gray-500">(optional, for Life Path Number)</span></Label>
          <Input
            placeholder="Your full name as on birth certificate"
            value={data.full_birth_name || ""}
            onChange={(e) => onUpdate({ full_birth_name: e.target.value, full_name: e.target.value })}
            className={inputClass}
          />
          <p className="text-gray-600 text-[11px] mt-1">Use the name exactly as it appears on your birth certificate</p>
        </div>

        {/* Married Name (optional) */}
        <div>
          <Label className="text-gray-400 text-xs mb-1 block">Married / Current Legal Name <span className="text-gray-600">(optional)</span></Label>
          <Input
            placeholder="e.g. Jane Smith-Johnson"
            value={data.married_name || ""}
            onChange={(e) => onUpdate({ married_name: e.target.value })}
            className={inputClass}
          />
          <p className="text-gray-600 text-[11px] mt-1">If different from birth name — both will be used in your reading</p>
        </div>

        {/* Birth Time */}
        <div>
          <Label className="text-gray-400 text-xs mb-1 block">Birth Time <span className="text-gray-500">(optional)</span></Label>
          <div className="flex gap-2">
            <Input
              type="time"
              value={data.birth_time === "Unknown" ? "" : (data.birth_time || "")}
              onChange={(e) => onUpdate({ birth_time: e.target.value })}
              className={`${inputClass} flex-1`}
              disabled={data.birth_time === "Unknown"}
            />
            <button
              type="button"
              onClick={() => onUpdate({ birth_time: data.birth_time === "Unknown" ? "" : "Unknown" })}
              className={`px-4 rounded-xl text-sm transition-all border ${
                data.birth_time === "Unknown"
                  ? "bg-purple-900/40 border-purple-600/50 text-purple-300"
                  : "bg-white/5 border-purple-800/30 text-gray-500"
              }`}
            >
              Unknown
            </button>
          </div>
        </div>

        {/* Consent */}
        <div ref={consentRef} className="flex items-start gap-3 pt-2">
          <Checkbox
            id="consent"
            aria-required="true"
            aria-invalid={Boolean(errors.consent)}
            checked={data.consent || false}
            onCheckedChange={(checked) => {
              onUpdate({ consent: checked === true });
              setErrors((current) => ({ ...current, consent: "" }));
            }}
            className="mt-1 border-purple-600/50 data-[state=checked]:bg-purple-700 data-[state=checked]:border-purple-600"
          />
          <label htmlFor="consent" className="text-gray-400 text-xs leading-relaxed cursor-pointer">
            I consent to receiving a tarot reading for spiritual guidance and entertainment purposes. <span className="text-purple-400">(required)</span>
          </label>
        </div>
        {errors.consent && <p className="text-red-400 text-xs" role="alert">{errors.consent}</p>}
        <motion.button
          type="submit"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          className="relative w-full px-8 py-4 rounded-full text-white font-semibold text-base overflow-hidden group mt-4"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-red-900 via-red-800 to-purple-900 group-hover:from-red-800 group-hover:to-purple-800 transition-all" />
          <div className="absolute inset-0 border border-red-600/30 rounded-full" />
          <span className="relative z-10">Continue →</span>
        </motion.button>
        <button
          type="button"
          onClick={advance}
          className="w-full min-h-11 rounded-full border border-purple-500/60 bg-purple-900/20 px-6 py-3 text-purple-200 font-semibold hover:bg-purple-800/40 transition-colors"
        >
          Skip for now
        </button>
      </form>
    </motion.div>
  );
}