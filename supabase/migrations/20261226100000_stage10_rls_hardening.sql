-- Stage 10 additive RLS hardening migration (DO NOT APPLY REMOTELY WITHOUT STAGING CHECK).
-- Ensures a user can never UPDATE or DELETE a torah_ai_messages row belonging to another user's session,
-- nor reassign a message's session_id into another user's session.

drop policy if exists "Users update own torah messages" on public.torah_ai_messages;
create policy "Users update own torah messages"
  on public.torah_ai_messages for update
  to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.torah_ai_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.torah_ai_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );

drop policy if exists "Users delete own torah messages" on public.torah_ai_messages;
create policy "Users delete own torah messages"
  on public.torah_ai_messages for delete
  to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.torah_ai_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );
