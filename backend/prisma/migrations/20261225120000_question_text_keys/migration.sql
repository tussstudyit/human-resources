-- Punctuation inside a word now counts: "a.b" and "a?.b" are two questions.
-- Same rule as keyOf() in question.ts, for questions saved before. The class
-- lists what JavaScript calls whitespace, because PostgreSQL's \s differs.
DO $$
DECLARE
  ws CONSTANT text := '\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  question record;
BEGIN
  FOR question IN
    SELECT "id", btrim(
      regexp_replace(
        regexp_replace(
          lower(normalize("text", NFC) COLLATE "und-x-icu"),
          '[?.!:]+(?=[' || ws || ']|$)', ' ', 'g'
        ),
        '[' || ws || ']+', ' ', 'g'
      )
    ) AS key
    FROM "test_questions"
    WHERE "text" ~ ('[?.!:][^?.!:' || ws || ']')
  LOOP
    BEGIN
      UPDATE "test_questions" SET "textKey" = question.key WHERE "id" = question."id";
    EXCEPTION WHEN unique_violation THEN
      -- The old key still works. It only finds fewer duplicates.
      NULL;
    END;
  END LOOP;
END $$;
