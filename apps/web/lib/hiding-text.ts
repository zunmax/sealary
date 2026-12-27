/** How well `waiting` salaries of one person hide among all the `unclaimed` ones, and what makes it better. Nobody can count
how many of those one company added by itself, so no number is called enough. */
export const hidingText = (waiting: number, unclaimed: number): string =>
  unclaimed <= waiting
    ? "Right now, nobody else's salary waits in the shared list, so others can tell that the ones you add are these. They stay yours, so you can also add them later."
    : `Right now, ${unclaimed} salaries wait in the shared list, and yours hides among them. A company can add many of its own, and adding yours right after payday makes it easier to guess, so a later day hides it better.`;
