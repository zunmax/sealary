/** Facts about the page for search engines, as schema.org describes them. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  /** An escaped "<" keeps a value from ending the script element. */
  const json = JSON.stringify({ "@context": "https://schema.org", ...data }).replace(
    /</g,
    "\\u003c",
  );
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
