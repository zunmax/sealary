/** How far the key to someone's salaries is. They did not sign in yet and the key is not with the relayer (`notJoined`) or is
(`left`). Or they signed in, and the relayer has yet to get it (`due`) or to publish it (`sent`), or they have it (`passed`). */
export type KeyState = "notJoined" | "left" | "due" | "sent" | "passed";

export const hasNotJoined = (state: KeyState | undefined): boolean =>
  state === "notJoined" || state === "left";

/** Whether someone can open their salaries, in words. They can be paid in any case. */
export function keyStatus(state: KeyState | undefined): { text: string; isGood: boolean } {
  switch (state) {
    case undefined:
      return { text: "Checking", isGood: false };
    case "notJoined":
      return { text: "Saving their key", isGood: false };
    case "left":
      return { text: "Not signed in yet", isGood: false };
    case "due":
      return { text: "Sending their key", isGood: false };
    case "sent":
      return { text: "Can open their pay soon", isGood: false };
    case "passed":
      return { text: "Can open their pay", isGood: true };
  }
}
