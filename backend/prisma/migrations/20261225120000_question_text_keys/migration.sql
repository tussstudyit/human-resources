-- Punctuation inside a word now counts: "a.b" and "a?.b" are two questions.
-- Same rule as keyOf() in question.ts, for questions saved before.
UPDATE "test_questions"
SET "textKey" = btrim(
  regexp_replace(
    regexp_replace(lower(normalize("text", NFC) COLLATE "und-x-icu"), '[?.!:]+(?=\s|$)', ' ', 'g'),
    '\s+', ' ', 'g'
  )
)
WHERE "text" ~ '[?.!:][^\s?.!:]';
