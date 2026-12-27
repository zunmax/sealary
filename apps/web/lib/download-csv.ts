/** Quotes every field and defuses = + - @ at its start and after a separator, where some spreadsheets begin a new cell, so
that a name never runs as a formula. A plain number keeps its minus sign, so the amounts can be summed. */
export function csvField(text: string): string {
  const isNumber = /^-\d+(\.\d+)?$/.test(text);
  const safe = isNumber ? text : text.replace(/(^|[;,\t\r\n]\s*)(?=[=+\-@\t\r])/g, "$1'");
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Saves `lines` of fields as a CSV file called `name` on the visitor's computer. */
export function downloadCsv(name: string, lines: readonly (readonly string[])[]): void {
  /** Excel reads a CSV file as UTF-8 only when it starts with a byte order mark. */
  const blob = new Blob(
    ["\uFEFF", lines.map((line) => line.map(csvField).join(",")).join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
