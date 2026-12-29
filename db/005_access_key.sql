-- New accounts need an access key while HobbyDesk is in early access.
--
-- The key itself is NOT in this file (the repository is public). Set or change
-- it in Supabase: Table Editor > signup_keys.
--
-- After running this, turn the check on in Supabase:
-- Authentication > Hooks > Before User Created > public.hook_require_access_key

create table public.signup_keys (
  key text primary key check (length(trim(key)) > 0)
);

-- No policies and no grants: the app can't read or change keys.
alter table public.signup_keys enable row level security;
revoke all on public.signup_keys from anon, authenticated;

-- Supabase Auth calls this before creating a user. Capitals don't matter.
create function public.hook_require_access_key(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.signup_keys
    where lower(trim(key)) = lower(trim(event->'user'->'user_metadata'->>'access_key'))
  ) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'invalid_access_key')
  );
end;
$$;

revoke execute on function public.hook_require_access_key from public, anon, authenticated;
grant execute on function public.hook_require_access_key to supabase_auth_admin;
