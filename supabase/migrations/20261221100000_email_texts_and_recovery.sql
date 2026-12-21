-- FEAT-2026-020 / T3 - Couple-editable email texts and the app-sent recovery limiter (ADR-0009).
-- ADDITIVE ONLY: two tables, one permission area, three private functions and one public function. No existing
-- row, column, grant or function is touched. Needs 20261201100000_core.sql.
--
-- Rules (read before touching):
--   * public.email_texts: one row per (wedding, kind). kind = invite | reminder | digest | recovery. A null
--     field means "the default" (the default text lives in the app, never in the database). Audit says who,
--     when and which email, NEVER the texts (audit_row excludes subject, greeting, body: B6).
--   * Permission area `email_texts`: read and write for `partner` only. No DELETE grant: "restore" empties the
--     fields. RLS and the text trigger both ask has_permission.
--   * The text rules (B10, plan section 2) are enforced by the BEFORE trigger `email_texts_0_check` for EVERY write,
--     direct ones included. Order: permission (42501) first, then field by field (subject, greeting, body)
--     normalise and validate. Error: P0001 `invalid_text`, detail `{field}:{reason}`. No CHECK with functions
--     (so no extra EXECUTE grant); the trigger name starts with `0` so that it runs before the other BEFORE
--     triggers (Postgres fires them in name order).
--       Normalisation, in this order (the TypeScript twin, src/domain/email-texts, must do the same):
--         1. CRLF, CR, U+2028, U+2029, U+0085  ->  LF (U+000A)
--         2. TAB (U+0009)                       ->  one space
--         3. trim both edges (LF included), ONLY these code points, explicitly (JS `trim()` and Postgres
--            `\s` differ):
--              U+0020 SPACE, U+000A LF, U+00A0, U+1680, U+2000 to U+200B (U+2000..U+200A and ZERO WIDTH
--              SPACE U+200B), U+202F, U+205F, U+2060, U+3000, U+FEFF.
--            Everything else (U+180E for instance, or U+200C/U+200D) stays. Empty after the trim = null.
--       Validation, first reason wins, in this order:
--         not_editable        reminder.subject (the app writes that subject from the due tasks)
--         too_long            code points (char_length): subject 100, greeting 80, body 1000, after the trim
--         control_char        any of: U+0001..U+0009, U+000B..U+001F, U+007F..U+009F, and the characters that
--                             flip the text direction: U+061C, U+200E, U+200F, U+202A..U+202E, U+2066..U+2069.
--                             NOT LF (only multi_line judges it), NOT U+200D (it joins composed emoji).
--                             (NUL and unpaired surrogates cannot reach a Postgres text: PostgREST refuses them.)
--         multi_line          LF inside subject or greeting
--         web_address         `://` or `www.` in any letter case
--         unknown_placeholder a match of \{[^{}\n]*\} that is not allowed for the kind: invite and digest
--                             {nome} {partner}; reminder and recovery {nome}. Case matters. A lone brace is text.
--   * private.recovery_attempts: one row per ACCEPTED recovery request (email_key, ip_key or null, at), kept
--     24 hours. Keys are HMAC-SHA256 made by the server (32 bytes). RLS on, no grant.
--   * public.recovery_take(email_key, ip_key): service_role only. Counts and decides in one step. Locks (advisory,
--     transaction level) first the email key, then the network key, always in this order (no deadlock). The clock
--     is clock_timestamp() taken AFTER the locks (waiting for a lock can take time; now() is the transaction
--     start). Accepts when the email has < 5 rows in 15 minutes and < 10 in 24 hours and the network (if any)
--     has < 20 in 15 minutes: ROLLING windows (a row counts while at > clock - window). A refusal writes
--     NO NEW ROW (it only deletes rows older than 24 h, which no window reads), so it never extends a block. Every
--     call, accepted or refused, starts by deleting those rows (skip locked); with no calls they stay until the next one. Independent from login and RSVP limiters.
--   * Errors of recovery_take: P0001 `invalid_key` (a key that is not 32 bytes, or a null email key: a server bug).

-- ---------------------------------------------------------------------------------------------
-- email_texts
-- ---------------------------------------------------------------------------------------------

create table public.email_texts (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  kind text not null check (kind in ('invite', 'reminder', 'digest', 'recovery')),
  subject text,
  greeting text,
  body text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (wedding_id, kind)
);

insert into private.role_permissions (role, area, action)
values ('partner', 'email_texts', 'read'), ('partner', 'email_texts', 'write');

-- One field: returns the normalised value (null = empty) or raises invalid_text. Pure: reads nothing.
create function private.email_text_clean(p_kind text, p_field text, p_value text)
returns text
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v text := p_value;
  v_max integer;
  v_allowed text[];
  v_token text;
begin
  if v is null then
    return null;
  end if;
  -- 1 and 2: line breaks and tab
  v := regexp_replace(v, '\r\n|[\r\u2028\u2029\u0085]', E'\n', 'g');
  v := replace(v, E'\t', ' ');
  -- 3: explicit trim set (btrim is linear: no regex backtracking on a huge run of spaces)
  v := btrim(v, U&' \000a\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\200b\202f\205f\2060\3000\feff');
  if v = '' then
    return null;
  end if;

  if p_kind = 'reminder' and p_field = 'subject' then
    raise exception 'invalid_text' using errcode = 'P0001', detail = p_field || ':not_editable';
  end if;

  v_max := case p_field when 'subject' then 100 when 'greeting' then 80 else 1000 end;
  if char_length(v) > v_max then
    raise exception 'invalid_text' using errcode = 'P0001', detail = p_field || ':too_long';
  end if;

  if v ~ '[\u0001-\u0009\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]' then
    raise exception 'invalid_text' using errcode = 'P0001', detail = p_field || ':control_char';
  end if;

  if p_field <> 'body' and position(E'\n' in v) > 0 then
    raise exception 'invalid_text' using errcode = 'P0001', detail = p_field || ':multi_line';
  end if;

  if v ~* '://|www\.' then
    raise exception 'invalid_text' using errcode = 'P0001', detail = p_field || ':web_address';
  end if;

  v_allowed := case p_kind when 'invite' then array['{nome}', '{partner}']
                           when 'digest' then array['{nome}', '{partner}']
                           else array['{nome}'] end;
  for v_token in select m[1] from regexp_matches(v, '(\{[^{}\n]*\})', 'g') as m loop
    if not (v_token = any (v_allowed)) then
      raise exception 'invalid_text' using errcode = 'P0001', detail = p_field || ':unknown_placeholder';
    end if;
  end loop;
  return v;
end;
$$;

-- BEFORE INSERT OR UPDATE: permission first, then the rules. SECURITY DEFINER only to call has_permission with
-- a fixed search_path; it reads and writes nothing else.
create function private.email_texts_check()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if not public.has_permission(new.wedding_id, 'email_texts', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  new.subject := private.email_text_clean(new.kind, 'subject', new.subject);
  new.greeting := private.email_text_clean(new.kind, 'greeting', new.greeting);
  new.body := private.email_text_clean(new.kind, 'body', new.body);
  return new;
end;
$$;

create trigger email_texts_0_check before insert or update on public.email_texts
  for each row execute function private.email_texts_check();
create trigger email_texts_set_audit_cols before insert on public.email_texts
  for each row execute function private.set_audit_cols();
create trigger email_texts_bump_version before update on public.email_texts
  for each row execute function private.bump_version();
create trigger email_texts_guard before update on public.email_texts
  for each row execute function private.guard_row('kind');
-- Who, when, which email: never the texts.
create trigger email_texts_audit after insert or update or delete on public.email_texts
  for each row execute function private.audit_row('subject', 'greeting', 'body');

alter table public.email_texts enable row level security;
create policy email_texts_select on public.email_texts for select to authenticated
  using (public.has_permission(wedding_id, 'email_texts', 'read'));
create policy email_texts_insert on public.email_texts for insert to authenticated
  with check (public.has_permission(wedding_id, 'email_texts', 'write'));
create policy email_texts_update on public.email_texts for update to authenticated
  using (public.has_permission(wedding_id, 'email_texts', 'write'))
  with check (public.has_permission(wedding_id, 'email_texts', 'write'));
grant select on public.email_texts to authenticated;
grant insert (wedding_id, kind, subject, greeting, body) on public.email_texts to authenticated;
grant update (subject, greeting, body) on public.email_texts to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Recovery limiter
-- ---------------------------------------------------------------------------------------------

create table private.recovery_attempts (
  id bigint generated always as identity primary key,
  email_key bytea not null check (octet_length(email_key) = 32),
  ip_key bytea check (ip_key is null or octet_length(ip_key) = 32),
  at timestamptz not null default clock_timestamp()
);
create index recovery_attempts_email_idx on private.recovery_attempts (email_key, at);
create index recovery_attempts_ip_idx on private.recovery_attempts (ip_key, at) where ip_key is not null;
create index recovery_attempts_at_idx on private.recovery_attempts (at);
alter table private.recovery_attempts enable row level security;
revoke all on private.recovery_attempts from public, anon, authenticated;

create function public.recovery_take(p_email_key bytea, p_ip_key bytea default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz;
  v_email_15 integer;
  v_email_24 integer;
  v_ip_15 integer;
begin
  if p_email_key is null or octet_length(p_email_key) <> 32
     or (p_ip_key is not null and octet_length(p_ip_key) <> 32) then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;

  -- Same order for everybody: email key, then network key.
  perform pg_advisory_xact_lock(hashtextextended('r2y-recovery-email:' || encode(p_email_key, 'hex'), 0));
  if p_ip_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('r2y-recovery-ip:' || encode(p_ip_key, 'hex'), 0));
  end if;

  -- After the locks: waiting for them can take time.
  v_now := clock_timestamp();

  -- Retention (24 h, ADR-0009): clean at the START of every call, accepted or refused, never waiting for a
  -- concurrent cleanup. Deleting rows older than the longest window cannot extend any block: no window reads them.
  delete from private.recovery_attempts a
  where a.id in (
    select x.id from private.recovery_attempts x
    where x.at <= v_now - interval '24 hours'
    for update skip locked
  );

  select count(*) filter (where a.at > v_now - interval '15 minutes'), count(*)
    into v_email_15, v_email_24
  from private.recovery_attempts a
  where a.email_key = p_email_key and a.at > v_now - interval '24 hours';

  if v_email_15 >= 5 or v_email_24 >= 10 then
    return jsonb_build_object('allowed', false);
  end if;

  if p_ip_key is not null then
    select count(*) into v_ip_15
    from private.recovery_attempts a
    where a.ip_key = p_ip_key and a.at > v_now - interval '15 minutes';
    if v_ip_15 >= 20 then
      return jsonb_build_object('allowed', false);
    end if;
  end if;

  -- Accepted: count it.
  insert into private.recovery_attempts (email_key, ip_key, at) values (p_email_key, p_ip_key, v_now);
  return jsonb_build_object('allowed', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: revoke from everybody first, then grant explicitly.
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.email_text_clean(text, text, text),
  private.email_texts_check(),
  public.recovery_take(bytea, bytea)
from public, anon, authenticated;

grant execute on function public.recovery_take(bytea, bytea) to service_role;
