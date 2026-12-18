-- Workstream C: delete-for-me, star/save, notes-to-self, advanced message search.
-- Additive + reversible. Apply Staging first, then Production.

-- 1) Hide message for me only (does not soft-delete for peers)
CREATE TABLE IF NOT EXISTS public.messenger_message_hides (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  hidden_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, message_id)
);

CREATE INDEX IF NOT EXISTS messenger_message_hides_user_conv_idx
  ON public.messenger_message_hides (user_id, conversation_id, hidden_at DESC);

ALTER TABLE public.messenger_message_hides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_message_hides_select_own ON public.messenger_message_hides;
CREATE POLICY messenger_message_hides_select_own
  ON public.messenger_message_hides
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS messenger_message_hides_insert_own ON public.messenger_message_hides;
CREATE POLICY messenger_message_hides_insert_own
  ON public.messenger_message_hides
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  );

DROP POLICY IF EXISTS messenger_message_hides_delete_own ON public.messenger_message_hides;
CREATE POLICY messenger_message_hides_delete_own
  ON public.messenger_message_hides
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.messenger_message_hides FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON TABLE public.messenger_message_hides TO authenticated;
GRANT ALL ON TABLE public.messenger_message_hides TO service_role;

CREATE OR REPLACE FUNCTION public.havkar_hide_chat_message_for_me(
  p_message_id uuid
)
RETURNS public.messenger_message_hides
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  msg public.messages%ROWTYPE;
  row public.messenger_message_hides;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO msg FROM public.messages WHERE id = p_message_id;
  IF msg.id IS NULL THEN
    RAISE EXCEPTION 'message_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.havkar_is_conversation_member(msg.conversation_id) THEN
    RAISE EXCEPTION 'not_member' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.messenger_message_hides (user_id, message_id, conversation_id)
  VALUES (uid, msg.id, msg.conversation_id)
  ON CONFLICT (user_id, message_id) DO UPDATE
    SET hidden_at = now()
  RETURNING * INTO row;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_hide_chat_message_for_me(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_hide_chat_message_for_me(uuid) TO authenticated;

-- 2) Star / save messages (per-user)
CREATE TABLE IF NOT EXISTS public.messenger_message_stars (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  starred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, message_id)
);

CREATE INDEX IF NOT EXISTS messenger_message_stars_user_idx
  ON public.messenger_message_stars (user_id, starred_at DESC);

ALTER TABLE public.messenger_message_stars ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messenger_message_stars_select_own ON public.messenger_message_stars;
CREATE POLICY messenger_message_stars_select_own
  ON public.messenger_message_stars
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS messenger_message_stars_insert_own ON public.messenger_message_stars;
CREATE POLICY messenger_message_stars_insert_own
  ON public.messenger_message_stars
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.havkar_is_conversation_member(conversation_id)
  );

DROP POLICY IF EXISTS messenger_message_stars_delete_own ON public.messenger_message_stars;
CREATE POLICY messenger_message_stars_delete_own
  ON public.messenger_message_stars
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.messenger_message_stars FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON TABLE public.messenger_message_stars TO authenticated;
GRANT ALL ON TABLE public.messenger_message_stars TO service_role;

CREATE OR REPLACE FUNCTION public.havkar_star_chat_message(
  p_message_id uuid,
  p_star boolean DEFAULT true
)
RETURNS public.messenger_message_stars
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  msg public.messages%ROWTYPE;
  row public.messenger_message_stars;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO msg FROM public.messages WHERE id = p_message_id AND deleted_at IS NULL;
  IF msg.id IS NULL THEN
    RAISE EXCEPTION 'message_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.havkar_is_conversation_member(msg.conversation_id) THEN
    RAISE EXCEPTION 'not_member' USING ERRCODE = '42501';
  END IF;
  IF coalesce(p_star, true) THEN
    INSERT INTO public.messenger_message_stars (user_id, message_id, conversation_id)
    VALUES (uid, msg.id, msg.conversation_id)
    ON CONFLICT (user_id, message_id) DO UPDATE
      SET starred_at = now()
    RETURNING * INTO row;
  ELSE
    DELETE FROM public.messenger_message_stars
    WHERE user_id = uid AND message_id = msg.id
    RETURNING * INTO row;
  END IF;
  RETURN row;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_star_chat_message(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_star_chat_message(uuid, boolean) TO authenticated;

-- 3) Notes to self (buyer_id = seller_id = uid, kind = notes)
CREATE OR REPLACE FUNCTION public.havkar_get_or_create_notes_to_self()
RETURNS public.conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  conv public.conversations%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO conv
  FROM public.conversations c
  WHERE c.kind = 'notes'
    AND c.inbox_kind = 'personal'
    AND c.buyer_id = uid
    AND c.seller_id = uid
  ORDER BY c.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    RETURN conv;
  END IF;

  INSERT INTO public.conversations (
    ad_id, buyer_id, seller_id, inbox_kind, is_group, market_category, market_listing_id, kind, title
  ) VALUES (
    NULL, uid, uid, 'personal', false, NULL, NULL, 'notes', 'Notes to self'
  )
  RETURNING * INTO conv;

  INSERT INTO public.conversation_participants (conversation_id, user_id, role)
  VALUES (conv.id, uid, 'owner')
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN conv;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_get_or_create_notes_to_self() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_get_or_create_notes_to_self() TO authenticated;

-- 4) Advanced search across chats / messages / media (member ACL only)
CREATE OR REPLACE FUNCTION public.havkar_search_messenger_content(
  p_query text,
  p_limit integer DEFAULT 40
)
RETURNS TABLE (
  hit_kind text,
  conversation_id uuid,
  message_id uuid,
  title text,
  snippet text,
  created_at timestamptz,
  media_kind text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  q text := lower(trim(coalesce(p_query, '')));
  lim integer := greatest(1, least(coalesce(p_limit, 40), 80));
  q_norm text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF length(q) < 1 THEN
    RETURN;
  END IF;

  -- Light FA/CKB letter variants (ي/ی ، ك/ک ، ه/ة)
  q_norm := translate(q, 'يكةؤإأآۀى', 'یکه‌واااهی');

  RETURN QUERY
  WITH member_convs AS (
    SELECT c.id, coalesce(nullif(c.title, ''), c.kind, c.inbox_kind, 'chat') AS ctitle
    FROM public.conversations c
    WHERE public.havkar_is_conversation_member(c.id)
  ),
  msg_hits AS (
    SELECT
      'message'::text AS hit_kind,
      m.conversation_id,
      m.id AS message_id,
      mc.ctitle AS title,
      left(m.message_text, 180) AS snippet,
      m.created_at,
      CASE
        WHEN m.message_text LIKE '[havkar-media]%' AND m.message_text ILIKE '%"kind":"image"%' THEN 'image'
        WHEN m.message_text LIKE '[havkar-media]%' AND m.message_text ILIKE '%"kind":"video"%' THEN 'video'
        WHEN m.message_text LIKE '[havkar-media]%' AND m.message_text ILIKE '%"kind":"audio"%' THEN 'audio'
        WHEN m.message_text LIKE '[havkar-media]%' AND m.message_text ILIKE '%pdf%' THEN 'pdf'
        WHEN m.message_text LIKE '[havkar-media]%' THEN 'file'
        ELSE NULL
      END AS media_kind
    FROM public.messages m
    JOIN member_convs mc ON mc.id = m.conversation_id
    WHERE m.deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.messenger_message_hides h
        WHERE h.user_id = uid AND h.message_id = m.id
      )
      AND (
        lower(m.message_text) LIKE '%' || q || '%'
        OR translate(lower(m.message_text), 'يكةؤإأآۀى', 'یکه‌واااهی') LIKE '%' || q_norm || '%'
      )
    ORDER BY m.created_at DESC
    LIMIT lim
  ),
  conv_hits AS (
    SELECT
      'conversation'::text AS hit_kind,
      mc.id AS conversation_id,
      NULL::uuid AS message_id,
      mc.ctitle AS title,
      mc.ctitle AS snippet,
      now() AS created_at,
      NULL::text AS media_kind
    FROM member_convs mc
    WHERE lower(mc.ctitle) LIKE '%' || q || '%'
       OR translate(lower(mc.ctitle), 'يكةؤإأآۀى', 'یکه‌واااهی') LIKE '%' || q_norm || '%'
    LIMIT 20
  )
  SELECT * FROM conv_hits
  UNION ALL
  SELECT * FROM msg_hits
  LIMIT lim;
END;
$$;

REVOKE ALL ON FUNCTION public.havkar_search_messenger_content(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.havkar_search_messenger_content(text, integer) TO authenticated;
