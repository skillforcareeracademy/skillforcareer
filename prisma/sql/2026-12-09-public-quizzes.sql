-- Taster quizzes on the public site.
--
-- "Mai chahta hu ek quiz free bahar koi bhi attempt kr ske. Bina login ke."
--
-- One additive column. It defaults to false, so every existing quiz keeps
-- exactly the visibility it has now and nothing becomes public until somebody
-- ticks it in Admin -> Quizzes -> the quiz -> Settings.
--
-- Safe to run twice: the IF NOT EXISTS makes it a no-op the second time.
ALTER TABLE `Quiz`
  ADD COLUMN IF NOT EXISTS `isPublic` BOOLEAN NOT NULL DEFAULT false;
