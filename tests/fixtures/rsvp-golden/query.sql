-- Reads what the golden seed produces: the whole answer of rsvp_page, who answers on each link
-- (rsvp_resolve) and the covered people (private.rsvp_cover) at fixed instants. One JSON document.
-- Nothing volatile is read: every id, date and token comes from the seed, `p_now` is always given, and the
-- limiter is not touched (no ip key). Spouses have random ids: they are never covered, so they never show.
select jsonb_build_object(
  'pages', (
    select jsonb_object_agg(k, v) from (
      select l.label || '@' || n.label as k,
             public.rsvp_page(extensions.digest(l.token, 'sha256'), null, n.ts) as v
      from golden_link l cross join golden_now n
      where n.label in ('open', 'closed', 'expired')
         or (l.label in ('L01', 'L02') and n.label in ('deadline_last_second', 'deadline_passed', 'expiry_last_second'))
      union all
      select 'unknown_token@open', public.rsvp_page(extensions.digest('golden-unknown', 'sha256'), null, '2027-05-01T10:00:00Z')
      union all
      select 'null_token@open', public.rsvp_page(null, null, '2027-05-01T10:00:00Z')
    ) p
  ),
  'resolve', (
    select jsonb_object_agg(l.label || '@' || n.label,
             (select g.label from private.rsvp_resolve(extensions.digest(l.token, 'sha256'), n.ts) r
              join golden_link g on g.id = r.link_id))
    from golden_link l cross join golden_now n
    where n.label in ('open', 'expiry_last_second', 'expired')
  ),
  'cover', (
    select jsonb_object_agg(w.id || '@' || n.label, coalesce((
      select jsonb_agg(jsonb_build_object('link', gl.label, 'guest_id', c.guest_id,
                                          'guest', g.first_name || ' ' || coalesce(g.last_name, ''))
                       order by gl.label, c.guest_id)
      from private.rsvp_cover(w.id, null, n.ts) c
      join golden_link gl on gl.id = c.link_id
      join public.guests g on g.id = c.guest_id), '[]'::jsonb))
    from public.weddings w cross join golden_now n
    where w.id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002')
      and n.label in ('open', 'expiry_last_second', 'expired')
  ),
  'cover_per_link', (
    select jsonb_object_agg(l.label, coalesce((
      select jsonb_agg(c.guest_id order by c.guest_id)
      from private.rsvp_cover(l.wedding, l.id, '2027-05-01T10:00:00Z') c), '[]'::jsonb))
    from golden_link l
  )
)::text;
