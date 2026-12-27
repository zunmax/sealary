import { CopyButton } from "./CopyButton";
import styles from "./CodeBox.module.css";

type CodeBoxProps = {
  /** What the box shows, which can be shortened or have a secret masked. */
  shown: string;
  /** What the icon in its corner copies; without it there is nothing to copy yet. */
  text: string | null;
  label: string;
};

/** A command, key or code to copy, with the copy icon in the corner of its own box. */
export function CodeBox({ shown, text, label }: CodeBoxProps) {
  return (
    <div className={styles.box}>
      <pre>{shown}</pre>
      {text !== null && <CopyButton key={text} text={text} label={label} />}
    </div>
  );
}
