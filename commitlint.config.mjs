const nonLatinLetter = /[\p{Letter}--\p{Script_Extensions=Latin}]/v;

export default {
  extends: ["@commitlint/config-conventional"],
  defaultIgnores: false,
  // Git and GitHub generate these titles when merging branches.
  ignores: [(message) => /^Merge (?:pull request #\d+ from |(?:remote-tracking )?branch '|branches '|tag ')/.test(message)],
  plugins: [{
    rules: {
      "header-format": ({ header }) => [
        /^\w+(?:\([^()]+\))?!?: \S/.test(header),
        "use type(scope): description, with exactly one space after the colon",
      ],
      "message-english": ({ header, subject, body }) => [
        /[a-z]/i.test(subject ?? "") && !nonLatinLetter.test([header, body].join("\n")),
        "use only Latin letters in the header and body, and include at least one A-Z letter in the subject",
      ],
    },
  }],
  rules: {
    "header-format": [2, "always"],
    "message-english": [2, "always"],
    "scope-case": [2, "always", "lower-case"],
    "subject-case": [0],
    "subject-full-stop": [0],
    "body-leading-blank": [2, "always"],
    "footer-leading-blank": [2, "always"],
    "body-max-line-length": [0],
    "footer-max-line-length": [0],
  },
};
