"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { CaretRight, List, X } from "@phosphor-icons/react/ssr";
import { Wordmark } from "@/components/shell/Wordmark";
import { Icon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import { DOC_HREFS, DOC_TABS, docEntry, docPlace } from "@/lib/docs/pages";
import { TabPages } from "./TabPages";
import styles from "./DocsDrawer.module.css";

const TABS = DOC_TABS.map(({ label }) => ({ value: label, label }));

/** Must match the width in the docs' CSS from which the column and the tabs replace this menu. */
const WIDE = "(min-width: 1024px)";

/** The menu of small screens: a row that names the open page, and the panel it slides in from the left edge. */
export function DocsDrawer() {
  const pathname = usePathname();
  const { tab: current } = docPlace(pathname);
  const href = DOC_HREFS.find((candidate) => candidate === pathname);
  const page = href && docEntry(href).label;
  const drawer = useRef<HTMLDialogElement>(null);
  /** The tab whose pages are listed. Choosing another one only lists its pages, and the page behind stays. */
  const [listed, setListed] = useState(current);

  const open = () => {
    setListed(current);
    drawer.current?.showModal();
  };
  const close = () => drawer.current?.close();

  /** An open modal blocks the page even when CSS hides it, as after turning a tablet. */
  useEffect(() => {
    const wide = matchMedia(WIDE);
    const onChange = () => wide.matches && drawer.current?.close();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  return (
    <>
      <button type="button" className={styles.row} aria-haspopup="dialog" onClick={open}>
        <Icon icon={List} size={20} />
        <span className="sr-only">Open the menu of the docs, now at</span>
        <span>{current.label}</span>
        {page && page !== current.label && (
          <>
            <Icon icon={CaretRight} size={12} />
            <b>{page}</b>
          </>
        )}
      </button>
      <dialog
        ref={drawer}
        className={styles.drawer}
        aria-label="Menu of the docs"
        onClick={(event) => event.target === event.currentTarget && close()}
      >
        <div className={`scroll ${styles.panel}`}>
          <div className={styles.head}>
            <Wordmark />
            <button
              type="button"
              className="btn btn-quiet btn-icon"
              aria-label="Close"
              onClick={close}
            >
              <Icon icon={X} size={20} />
            </button>
          </div>
          <Select
            label="Section"
            options={TABS}
            value={listed.label}
            onChange={(label) => setListed(DOC_TABS.find((tab) => tab.label === label) ?? current)}
          />
          <nav aria-label={listed.label}>
            <TabPages tab={listed} onOpen={close} />
          </nav>
        </div>
      </dialog>
    </>
  );
}
