create or replace function public.can_receive_call_topic(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.profiles as profile
    where profile.auth_user_id = (select auth.uid())
      and (
        p_topic = 'call-user:' || profile.id
        or (
          left(p_topic, 13) = 'call-room:dm_'
          and exists (
            select 1
            from public.profiles as participant
            where participant.id <> profile.id
              and substring(p_topic from 14) in (
                profile.id || '_' || participant.id,
                participant.id || '_' || profile.id
              )
          )
        )
        or exists (
          select 1
          from public.servers as server
          cross join lateral jsonb_array_elements(
            coalesce(server.data -> 'channels', '[]'::jsonb)
          ) as channel(value)
          where p_topic = 'call-room:' || (channel.value ->> 'id')
            and (
              server.data ->> 'ownerId' = profile.id
              or coalesce(server.data -> 'members', '[]'::jsonb) ? profile.id
              or coalesce(server.data -> 'members', '[]'::jsonb) ? '*'
            )
            and (
              server.data ->> 'ownerId' = profile.id
              or coalesce(channel.value -> 'allowedRoleIds', '[]'::jsonb) = '[]'::jsonb
              or exists (
                select 1
                from jsonb_array_elements_text(
                  coalesce(channel.value -> 'allowedRoleIds', '[]'::jsonb)
                ) as allowed(role_id)
                where coalesce(
                  server.data -> 'memberRoles' -> profile.id,
                  '[]'::jsonb
                ) ? allowed.role_id
              )
            )
        )
      )
  );
$function$;

revoke all on function public.can_receive_call_topic(text) from public;
grant execute on function public.can_receive_call_topic(text) to authenticated;

drop policy if exists "Authorized users can receive call broadcasts"
  on realtime.messages;
create policy "Authorized users can receive call broadcasts"
  on realtime.messages
  for select
  to authenticated
  using (
    extension = 'broadcast'
    and public.can_receive_call_topic((select realtime.topic()))
  );
