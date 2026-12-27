"use client";

import { Moon, Sun } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { applyTheme, currentTheme } from "@/lib/theme";
import styles from "./ThemeToggle.module.css";

/** Both icons render; CSS shows the one for the active theme, so the server and browser markup match. */
export function ThemeToggle() {
  return (
    <button
      type="button"
      className={`btn btn-quiet btn-icon ${styles.toggle}`}
      aria-label="Switch light or dark theme"
      onClick={() => applyTheme(currentTheme() === "dark" ? "light" : "dark")}
    >
      <span className={styles.moon}>
        <Icon icon={Moon} />
      </span>
      <span className={styles.sun}>
        <Icon icon={Sun} />
      </span>
    </button>
  );
}
