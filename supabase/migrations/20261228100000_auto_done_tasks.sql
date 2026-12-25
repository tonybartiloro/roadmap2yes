-- FEAT-2026-036 / T1 (R-21) - Tasks that are done by themselves. ADDITIVE ONLY: one column on tasks, one private
-- table, three functions. No existing row of any table is changed (decision 2 of the plan).
--
-- Rules (read before touching):
--   * Nothing ever writes "done": public.auto_done_tasks says, when read, which open tasks have their fact true.
--   * A task closes only by itself if it is generated, open, not deleted, not keep_open and not in
--     private.tasks_reopened_before (what the couple did by hand always wins).
--   * private.task_facts gives one template key per true fact. Doubtful facts are left out on purpose (brief).
--   * The function answers with task ids: no name, amount or date leaves it. Who reads Percorso but not Invitati,
--     Soldi or Regali learns only that a fact is true.

do $$
begin
  perform set_config('lock_timeout', '5s', true);
end;
$$;

-- "Riapri": never closes by itself again. Set by the app, for both partners; versioned and audited like any field.
alter table public.tasks add column keep_open boolean not null default false;
grant update (keep_open) on public.tasks to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Tasks reopened by hand before this release (they stay open; the rows of `tasks` are not touched)
-- ---------------------------------------------------------------------------------------------

create table private.tasks_reopened_before (
  task_id uuid primary key references public.tasks (id) on delete cascade
);
alter table private.tasks_reopened_before enable row level security;
revoke all on private.tasks_reopened_before from public, anon, authenticated, service_role;

-- Generated open tasks whose latest change of status, in the log, is done -> todo. Inserts only; run once below.
create function private.record_reopened_tasks()
returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  insert into private.tasks_reopened_before (task_id)
  select t.id
  from public.tasks t
  join (
    select distinct on (a.row_id) a.row_id, a.old_data ->> 'status' as was, a.new_data ->> 'status' as became
    from public.audit_log a
    where a.table_name = 'tasks' and a.op = 'UPDATE'
      and (a.old_data ->> 'status') is distinct from (a.new_data ->> 'status')
    order by a.row_id, a.id desc
  ) c on c.row_id = t.id::text and c.was = 'done' and c.became = 'todo'
  where t.source = 'template' and t.status = 'todo'
  on conflict do nothing;
$$;
revoke all on function private.record_reopened_tasks() from public, anon, authenticated, service_role;

select private.record_reopened_tasks();

-- ---------------------------------------------------------------------------------------------
-- The facts, one template key each (table of the brief)
-- ---------------------------------------------------------------------------------------------

create function private.task_facts(p_wedding uuid)
returns setof text
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  with list as materialized (  -- live guests, spouses excluded
    select g.id, g.party_only, g.table_id
    from public.guests g
    where g.wedding_id = p_wedding and g.deleted_at is null and g.spouse is null
  ),
  -- Links the invitation left on, as the Inviti tab reads them (`sentOnLink` or a copy that left). Not rsvp_cover:
  -- it is empty once the links expire (BR4).
  sent_links as materialized (
    select l.group_id, l.guest_id, l.split_id
    from public.rsvp_links l
    where l.wedding_id = p_wedding and l.revoked_at is null
      and (coalesce(l.invite_marks[1] <= l.shared_at + interval '60 seconds', false)
        or exists (select 1 from public.sent_invites s
                   where s.link_id = l.id and s.wedding_id = p_wedding and (s.channel <> 'email' or s.status = 'sent')))
  ),
  targets as materialized (select * from private.rsvp_targets(p_wedding)),
  invited as (
    select t.person_id from targets t join sent_links l on l.group_id = t.group_id
    union all
    select t.person_id from targets t join sent_links l on l.guest_id = t.guest_id
    union all
    select t.person_id from targets t join sent_links l on l.split_id = t.split_id
  ),
  answers as materialized (
    select r.id, r.status from public.rsvp_responses r where r.wedding_id = p_wedding
  ),
  to_seat as materialized (  -- everybody who needs a table: not the party only, not who said no
    select g.table_id
    from list g
    where not g.party_only and not exists (select 1 from answers a where a.id = g.id and a.status = 'no')
  )
  select 'scegli-il-rito'
  where exists (select 1 from public.weddings w
                where w.id = p_wedding and w.rite in ('civile', 'religioso', 'simbolico'))

  union all
  select 'scegli-data-e-location'
  where (select count(*) from public.decisions d
         where d.wedding_id = p_wedding and d.key in ('date', 'location') and d.status = 'taken') = 2

  union all
  select 'definisci-budget-iniziale'
  where (select b.total_cents from public.budget_versions b where b.wedding_id = p_wedding
         order by b.created_at desc, b.id desc limit 1) > 0

  union all
  select 'conferma-location-e-caparra'
  where exists (
    select 1
    from public.decisions d
    join public.budget_items i
      on i.location_option_id = d.chosen_option_id and i.wedding_id = d.wedding_id
    join public.payments p on p.item_id = i.id and p.wedding_id = i.wedding_id
    where d.wedding_id = p_wedding and d.key = 'location' and d.status = 'taken'
      and i.deleted_at is null and i.status = 'agreed'
      and p.deleted_at is null and p.kind = 'deposit' and p.paid)

  union all
  select k.key
  from (values ('invia-partecipazioni'), ('lista-invitati-preliminare')) k (key)
  where exists (select 1 from list)
    and not exists (select 1 from list g where g.id not in (select v.person_id from invited v))

  union all
  select 'raccogli-conferme'
  where exists (select 1 from list)
    and not exists (select 1 from list g where g.id not in (select a.id from answers a))

  union all
  select 'organizza-tavoli'
  where exists (select 1 from to_seat)
    and not exists (
      select 1 from to_seat s
      where not exists (select 1 from public.guest_tables gt
                        where gt.id = s.table_id and gt.wedding_id = p_wedding and gt.deleted_at is null))

  union all
  select 'apri-lista-nozze'
  where not exists (select 1 from public.gift_settings gs where gs.wedding_id = p_wedding and not gs.visible)
    and exists (select 1 from public.gift_items gi where gi.wedding_id = p_wedding and gi.deleted_at is null)

  union all
  select k.key
  from (values
    ('scegli-catering', 'catering'),
    ('scegli-musica', 'musica'),
    ('scegli-fiori-allestimento', 'fiori-allestimento'),
    ('scegli-fedi', 'fedi')) k (key, category)
  join public.budget_categories c
    on c.wedding_id = p_wedding and c.default_key = k.category and c.deleted_at is null
  where exists (select 1 from public.budget_items i
                where i.category_id = c.id and i.deleted_at is null and i.status = 'agreed' and i.supplier_id is not null)
    and not exists (select 1 from public.budget_items i
                    where i.category_id = c.id and i.deleted_at is null and i.status = 'planned');
$$;
revoke all on function private.task_facts(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- auto_done_tasks: the open tasks that are done by themselves
-- ---------------------------------------------------------------------------------------------

-- A signed-in user gets their own wedding (the argument is ignored) and needs tasks/read. The argument is for the
-- secret key (the daily job), which has no user.
create function public.auto_done_tasks(p_wedding_id uuid default null)
returns setof uuid
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := p_wedding_id;
begin
  if (select auth.uid()) is not null or coalesce(auth.role(), '') in ('anon', 'authenticated') then
    v_wedding := private.current_wedding_id();
    if v_wedding is null or not public.has_permission(v_wedding, 'tasks', 'read') then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;

  return query
    select t.id
    from public.tasks t
    where t.wedding_id = v_wedding
      and t.source = 'template' and t.status = 'todo' and t.deleted_at is null and not t.keep_open
      and t.template_key in (select private.task_facts(v_wedding))
      and not exists (select 1 from private.tasks_reopened_before r where r.task_id = t.id);
end;
$$;
revoke all on function public.auto_done_tasks(uuid) from public, anon, authenticated, service_role;
grant execute on function public.auto_done_tasks(uuid) to authenticated, service_role;
