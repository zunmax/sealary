import { CopyButton } from "@/components/ui/CopyButton";
import { highlight, type CodeLanguage } from "@/lib/docs/highlight";
import styles from "./Guide.module.css";

type CodeBlockProps = { title: string; language: CodeLanguage; children: string };

/** Code under a bar with its file name and the copy icon. */
export function CodeBlock({ title, language, children }: CodeBlockProps) {
  return (
    <div className={styles.code}>
      <div className={styles.codeBar} data-frame>
        <span>{title}</span>
        <CopyButton text={children} label={`Copy ${title}`} />
      </div>
      <pre data-language={language}>
        {highlight(children, language).map(({ text, kind }, index) =>
          kind ? (
            <span key={index} data-kind={kind}>
              {text}
            </span>
          ) : (
            text
          ),
        )}
      </pre>
    </div>
  );
}
