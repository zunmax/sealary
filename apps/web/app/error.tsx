"use client";

import { MessageScreen } from "@/components/shell/MessageScreen";

export default function PageError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <MessageScreen
      title="This page stopped working"
      text="Something went wrong while showing it. Try again, or reload the page."
    >
      <button type="button" className="btn btn-primary" onClick={retry}>
        Try again
      </button>
    </MessageScreen>
  );
}
