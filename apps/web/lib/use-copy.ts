"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Warning } from "@phosphor-icons/react/ssr";

/** How long a copy button says what came of the last press. */
const RESULT_MS = 1600;

/** What a copy button shows before a press, and for a moment after one that worked or that the browser refused. */
const LOOK = {
  idle: { icon: Copy, text: null },
  copied: { icon: Check, text: "Copied" },
  failed: { icon: Warning, text: "Could not copy" },
};

/** Copies text, and says for a moment whether that worked. A browser refuses when it blocks the clipboard for the page. */
export function useCopy() {
  /** A new object for each press, so pressing again shows the result for the full time again. */
  const [result, setResult] = useState<{ state: keyof typeof LOOK }>({ state: "idle" });

  useEffect(() => {
    if (result.state === "idle") return;
    const timer = setTimeout(() => setResult({ state: "idle" }), RESULT_MS);
    return () => clearTimeout(timer);
  }, [result]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setResult({ state: "copied" });
    } catch {
      setResult({ state: "failed" });
    }
  };

  return { ...LOOK[result.state], isCopied: result.state === "copied", copy };
}
