import { useState } from "react";

export default function PasswordInput({ className = "", ...inputProps }) {
  const [visible, setVisible] = useState(false);

  return (
    <span className="relative block">
      <input
        {...inputProps}
        type={visible ? "text" : "password"}
        className={`${className} !pr-16`}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs text-purple-200 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-300"
      >
        {visible ? "Hide" : "Show"}
      </button>
    </span>
  );
}
