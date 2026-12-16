-- Custom SQL migration file, put your code below! ---- Before spec 003 every incoming message came from a customer and every
-- outgoing one from the assistant (the salon's own phone messages were not stored).
UPDATE "messages" SET "author" = CASE "direction" WHEN 'in' THEN 'customer' ELSE 'assistant' END WHERE "author" IS NULL;
