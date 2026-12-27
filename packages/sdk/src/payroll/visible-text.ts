/** Characters that show nothing or change the direction of the text around them. They can hide words from a person that an
AI agent still reads, or make an approval look different from what it does. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/gu;

export const MAX_NAME_LENGTH = 60;
export const MAX_ROLE_LENGTH = 60;
export const MAX_COMPANY_LENGTH = 64;

/** The unseen characters that move the text after them: tabs and line breaks. `\s` would also match U+FEFF, which has no
width. */
const SPACING = /[\t-\r]/;

/** `text` as a person sees it: on one line, without unseen characters, and cut after `max` characters. */
export const visibleText = (text: string, max = Infinity): string =>
  Array.from(
    text.replace(UNSEEN, (unseen) => (SPACING.test(unseen) ? " " : "")).replace(/\s+/g, " "),
  )
    .slice(0, max)
    .join("")
    .trim();
