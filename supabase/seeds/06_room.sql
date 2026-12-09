-- FEAT-2026-010 / T12 seed: FAKE data for the Sala (the repository is PUBLIC: invented names only, emails
-- ONLY @example.test). Local and CI only (`supabase db push` never runs seeds). Idempotent (fixed ids).
-- Access code of the demo users: the same fake one as 01_core.sql.
--  1. the demo wedding of 01_core: its two tables placed in the room (a NEW wedding: it has the two
--     spouses and the wedding-party table from the M2 trigger);
--  2. an EXISTING-wedding shape (AC28): the wedding-party table only, no spouse, as a wedding was
--     before M2; the spouses are removed with the maintenance flag the migration reserves to that;
--  3. a big room: 80 tables of 10 seats with generate_series (the first 40 placed on the grid, the
--     other 40 in "Da posizionare"), 400 invented people seated at the first 40 tables.

do $$
declare
  v_demo uuid := '00000000-0000-4000-8000-0000000000e1';
  v_code text := 'demo-seed-code-2027';
  v_user uuid;
  v_wedding uuid;
  v_i integer;
begin
  -- 1. the demo wedding: tables on the grid (they exist after 04_guests.sql)
  update public.guest_tables set pos_x = 2, pos_y = 2
  where id = '00000000-0000-4000-8000-0000000a1001' and pos_x is null;
  update public.guest_tables set pos_x = 12, pos_y = 2
  where id = '00000000-0000-4000-8000-0000000a1002' and pos_x is null;

  -- 2 and 3: two more weddings, one founder each
  for v_i in 2..3 loop
    v_user := ('00000000-0000-4000-8000-0000000000c' || v_i)::uuid;
    v_wedding := ('00000000-0000-4000-8000-0000000000e' || v_i)::uuid;
    continue when exists (select 1 from public.weddings where id = v_wedding);

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated',
      'demo.c' || v_i || '@example.test', extensions.crypt(v_code, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"],"r2y_founder":true,"r2y_role":"sposo"}', '{}', now(), now(), '', '', '', '')
    on conflict (id) do nothing;
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    select gen_random_uuid(), u.id, u.id::text, 'email',
           jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
    from auth.users u where u.id = v_user
      and not exists (select 1 from auth.identities i where i.user_id = u.id);

    insert into public.weddings (id, rite, theme_id, created_by) values (v_wedding, 'civile', 'giardino', v_user);
    insert into public.wedding_partners (wedding_id, slot, label, first_name, last_name, email, user_id)
    values (v_wedding, 'A', 'sposo', 'Carla', 'Demo', 'demo.c' || v_i || '@example.test', v_user);
    insert into public.memberships (wedding_id, user_id, role, partner_slot) values (v_wedding, v_user, 'partner', 'A');
  end loop;

  -- 2. existing-wedding shape: no spouse, the wedding-party table stays (flag valid inside this transaction only)
  v_wedding := '00000000-0000-4000-8000-0000000000e2';
  if exists (select 1 from public.guests where wedding_id = v_wedding and spouse is not null) then
    perform set_config('r2y.spouse_admin', 'on', true);
    delete from public.rsvp_responses r using public.guests g
    where g.id = r.id and g.wedding_id = v_wedding and g.spouse is not null;
    delete from public.guests where wedding_id = v_wedding and spouse is not null;
    perform set_config('r2y.spouse_admin', 'off', true);
  end if;
  insert into public.guest_tables (id, wedding_id, name, capacity) values
    ('00000000-0000-4000-8000-0000000b1001', v_wedding, 'Tavolo A', 8),
    ('00000000-0000-4000-8000-0000000b1002', v_wedding, 'Tavolo B', 8)
  on conflict (id) do nothing;
  insert into public.guests (id, wedding_id, first_name, last_name, category, table_id) values
    ('00000000-0000-4000-8000-0000000b2001', v_wedding, 'Elisa', 'Esempio', 'adult', '00000000-0000-4000-8000-0000000b1001'),
    ('00000000-0000-4000-8000-0000000b2002', v_wedding, 'Fabio', 'Esempio', 'adult', '00000000-0000-4000-8000-0000000b1001'),
    ('00000000-0000-4000-8000-0000000b2003', v_wedding, 'Gina', 'Prova', 'child', null)
  on conflict (id) do nothing;

  -- 3. a big room: 80 tables x 10 seats; 40 placed on the grid (6 x 6 cells each, 8 by 5), 40 unplaced
  v_wedding := '00000000-0000-4000-8000-0000000000e3';
  insert into public.guest_tables (id, wedding_id, name, capacity, shape, pos_x, pos_y)
  select ('00000000-0000-4000-8000-00000c' || lpad(n::text, 6, '0'))::uuid, v_wedding, 'Tavolo ' || n, 10, 'round',
         case when n <= 40 then ((n - 1) % 8) * 6 end,
         case when n <= 40 then ((n - 1) / 8) * 6 end
  from generate_series(1, 80) n
  on conflict (id) do nothing;
  insert into public.guests (id, wedding_id, first_name, last_name, category, table_id)
  select ('00000000-0000-4000-8000-00000d' || lpad(n::text, 6, '0'))::uuid, v_wedding,
         'Ospite' || n, 'Finto' || ((n - 1) / 10 + 1), 'adult',
         ('00000000-0000-4000-8000-00000c' || lpad((((n - 1) / 10) + 1)::text, 6, '0'))::uuid
  from generate_series(1, 400) n
  on conflict (id) do nothing;
end;
$$;
