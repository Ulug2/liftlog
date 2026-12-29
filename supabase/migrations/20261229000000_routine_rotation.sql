-- The split as an ordered rotation: {"slots": [day id or "rest", ...], "at", "done", "since"}.
-- See SavedRotation in src/types/models.ts and src/lib/rotation.ts. null = not customised yet (derived from the old weekday schedule).
-- Additive and nullable, so older app versions keep working.
alter table public.routines add column if not exists rotation jsonb;
