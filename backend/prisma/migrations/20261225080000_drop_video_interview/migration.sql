-- The video interview was replaced by the online test. These tables are dropped
-- only while they are empty; with data the migration stops and changes nothing.
LOCK TABLE "interview_answers", "interview_questions", "interview_sessions" IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "interview_sessions")
    OR EXISTS (SELECT 1 FROM "interview_questions")
    OR EXISTS (SELECT 1 FROM "interview_answers")
  THEN
    RAISE EXCEPTION 'The interview_* tables still hold data. Export or delete it before dropping them.';
  END IF;
END $$;

DROP TABLE "interview_answers";
DROP TABLE "interview_questions";
DROP TABLE "interview_sessions";
