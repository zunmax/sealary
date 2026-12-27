/** A subject of at most eight words, with no body or footer. */
const MAX_WORDS = 8;

export default {
  extends: ["@commitlint/config-conventional"],
  plugins: [
    {
      rules: {
        "subject-max-words": ({ subject }) => [
          (subject ?? "").trim().split(/\s+/).length <= MAX_WORDS,
          `the subject must have at most ${MAX_WORDS} words`,
        ],
      },
    },
  ],
  rules: {
    "subject-max-words": [2, "always"],
    "body-empty": [2, "always"],
    "footer-empty": [2, "always"],
  },
};
