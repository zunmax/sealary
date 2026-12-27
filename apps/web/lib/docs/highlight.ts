export type CodeLanguage = "ts" | "sh" | "json" | "env" | "toml" | "text";
const KINDS = ["comment", "string", "keyword", "number", "name"] as const;
type CodeToken = { text: string; kind?: (typeof KINDS)[number] };

const STRING = /(?<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')/;
const NUMBER = /\b(?<number>\d[\d_]*(?:\.\d+)?n?)\b/;
const TS_WORDS =
  "as|async|await|const|export|for|from|function|if|import|new|null|of|return|throw|true|false|type";

const either = (...parts: RegExp[]) => new RegExp(parts.map((part) => part.source).join("|"), "gm");

/** What to colour in each language: the first part that matches wins, and the rest of the text stays plain. */
const PATTERNS: Record<CodeLanguage, RegExp | null> = {
  ts: either(
    /(?<comment>\/\*[\s\S]*?\*\/|\/\/.*$)/,
    STRING,
    new RegExp(`\\b(?<keyword>${TS_WORDS})\\b`),
    NUMBER,
    /(?<name>[A-Za-z_]\w*)(?=\()/,
  ),
  sh: either(/(?<comment>#.*$)/, STRING, /(?<keyword>(?<=\s)--?[a-z][\w-]*)/, /(?<name>^\S+)/),
  json: either(/(?<name>"[^"\n]*")(?=\s*:)/, STRING, /\b(?<keyword>true|false|null)\b/, NUMBER),
  env: either(/(?<name>^\w+)(?==)/),
  toml: either(/(?<keyword>^\[.+\]$)/, STRING, /(?<name>[\w-]+)(?=\s*=)/),
  text: null,
};

/** Splits `code` into pieces to colour; joined again they give `code` back unchanged. */
export function highlight(code: string, language: CodeLanguage): CodeToken[] {
  const pattern = PATTERNS[language];
  if (!pattern) return [{ text: code }];
  const tokens: CodeToken[] = [];
  let end = 0;
  for (const match of code.matchAll(pattern)) {
    const { groups } = match;
    if (match.index > end) tokens.push({ text: code.slice(end, match.index) });
    tokens.push({ text: match[0], kind: KINDS.find((kind) => groups?.[kind] !== undefined) });
    end = match.index + match[0].length;
  }
  tokens.push({ text: code.slice(end) });
  return tokens;
}
