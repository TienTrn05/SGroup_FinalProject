-- Align older schemas with the existing many-mentor relationship.
-- Preserve assignments from both class_mentors and the legacy classes.mentor_id.
BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.class_mentors (
  class_id integer NOT NULL,
  mentor_id integer NOT NULL,
  CONSTRAINT pk_class_mentor PRIMARY KEY (class_id, mentor_id),
  CONSTRAINT fk_class_mentor_class
    FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE,
  CONSTRAINT fk_class_mentor_user
    FOREIGN KEY (mentor_id) REFERENCES public.users(id) ON DELETE RESTRICT
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'classes' AND column_name = 'mentor_id'
  ) THEN
    INSERT INTO public.class_mentors (class_id, mentor_id)
      SELECT id, mentor_id FROM public.classes WHERE mentor_id IS NOT NULL
      ON CONFLICT (class_id, mentor_id) DO NOTHING;
    ALTER TABLE public.classes DROP COLUMN mentor_id;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_class_mentors_mentor_id
  ON public.class_mentors(mentor_id);

COMMIT;
