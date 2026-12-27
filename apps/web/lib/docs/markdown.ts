const inner = (node: Node): string => [...node.childNodes].map(toMarkdown).join("");
const block = (text: string) => (text.trim() ? `\n\n${text.trim()}\n\n` : "");
const oneLine = (node: Node) => inner(node).replace(/\s+/g, " ").trim();

function list(element: Element): string {
  const items = [...element.children].map((item, index) => {
    const mark = element.tagName === "OL" ? `${index + 1}. ` : "- ";
    return (
      mark +
      toMarkdown(item)
        .trim()
        .replace(/\n/g, `\n${" ".repeat(mark.length)}`)
    );
  });
  return block(items.join("\n"));
}

function table(element: HTMLTableElement): string {
  const rows = [...element.rows].map(
    (row) =>
      `| ${[...row.cells].map((cell) => oneLine(cell).replaceAll("|", "\\|")).join(" | ")} |`,
  );
  const rule = `| ${[...(element.rows[0]?.cells ?? [])].map(() => "---").join(" | ")} |`;
  return block([rows[0], rule, ...rows.slice(1)].join("\n"));
}

function toMarkdown(node: Node): string {
  if (node instanceof Text) return node.data.replace(/\s+/g, " ");
  /** Buttons, icons and whatever is marked as part of the page's frame say nothing in Markdown. */
  if (!(node instanceof HTMLElement) || node.matches("button, [data-frame]")) return "";
  if (node instanceof HTMLTableElement) return table(node);
  if (node instanceof HTMLImageElement) return block(`![${node.alt}](${node.src})`);
  if (node instanceof HTMLAnchorElement && !node.querySelector("h3"))
    return `[${oneLine(node)}](${node.href})`;
  switch (node.tagName) {
    case "H1":
      return block(`# ${oneLine(node)}`);
    case "H2":
      return block(`## ${oneLine(node)}`);
    case "H3":
      return block(`### ${oneLine(node)}`);
    case "SUMMARY":
      return block(`**${oneLine(node)}**`);
    case "B":
      return `**${inner(node)}**`;
    case "CODE":
      return `\`${node.textContent}\``;
    case "PRE":
      return block(`\`\`\`${node.dataset.language ?? ""}\n${node.textContent}\n\`\`\``);
    case "UL":
    case "OL":
      return list(node);
    case "P":
    case "DIV":
    case "SECTION":
    case "DETAILS":
    case "FIGURE":
      return block(inner(node));
    default:
      return inner(node);
  }
}

/** The text of a docs page as Markdown, to paste into an AI tool. */
export const pageMarkdown = (article: HTMLElement): string =>
  `${toMarkdown(article)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()}\n`;
