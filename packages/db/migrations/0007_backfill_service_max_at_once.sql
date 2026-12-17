-- Custom SQL migration file, put your code below! ---- Spec 005 adds `maxAtOnce` to every service in assistants.services. Services
-- saved before it have no such key; null means "only the salon's limit".
UPDATE "assistants" SET "services" = (
	SELECT coalesce(jsonb_agg(s || '{"maxAtOnce": null}'::jsonb), '[]'::jsonb)
	FROM jsonb_array_elements("services") AS s
) WHERE jsonb_array_length("services") > 0;
