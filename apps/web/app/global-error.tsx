"use client";

import "./globals.css";

/** Shown when the root layout itself fails, so it brings its own document and nothing that could fail with it. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          display: "grid",
          placeContent: "center",
          justifyItems: "center",
          gap: 12,
          padding: 24,
          textAlign: "center",
        }}
      >
        <title>Sealary stopped working</title>
        <h1>Sealary stopped working</h1>
        <p>Something went wrong while loading the site. Try again, or reload the page.</p>
        <button type="button" className="btn btn-primary" onClick={retry}>
          Try again
        </button>
      </body>
    </html>
  );
}
