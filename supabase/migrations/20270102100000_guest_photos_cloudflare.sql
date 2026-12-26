-- FEAT-2026-035, release 3: Cloudflare R2. Its downloads are free, so its videos have no monthly ceiling, and
-- Backblaze's ceiling counts only what is on Backblaze (R3-3). Additive: three functions rewritten with the same
-- signature, so their grants stay; no table, no column.

-- As 20270101200000, `b2` instead of "not Drive".
create or replace function private.photo_far_ceiling()
returns numeric
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select greatest(f.stored, least(2 * f.stored, 1000000000))
  from (select coalesce(sum(coalesce(p.real_bytes, p.declared_bytes)), 0) as stored from public.photos p
    join public.photo_services v on v.id = p.service_id
    where v.kind = 'b2' and p.state in ('ready', 'hidden', 'reported')) f;
$$;

-- As 20270101100000, plus Cloudflare: `far` whatever was watched.
create or replace function private.photo_play_how(p public.photos, p_trial boolean, p_now timestamptz)
returns text
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select case x.way
    when 'far' then case when x.kind = 'r2' or private.photo_traffic_fits('watch_far', x.bytes, p_now)
      then 'far' else 'none' end
    when 'pieces' then case when private.photo_traffic_fits('pieces', x.bytes, p_now)
      and private.photo_traffic_fits('watch', x.bytes, p_now)
      and coalesce((select sum(t.bytes) from private.photo_traffic t where t.purpose = 'watch'
        and t.day > (p_now at time zone 'Europe/Rome')::date - 30), 0) + x.bytes <= 40000000000
      then 'pieces' else 'none' end
    else 'none'
  end
  from (select private.photo_play_way(p, p_trial) as way, coalesce(p.real_bytes, p.declared_bytes) as bytes,
    (select s.kind from public.photo_services s where s.id = p.service_id) as kind) x;
$$;

-- As 20270101100000; for a video on Cloudflare no bytes are counted, of the month or of the address. How often a
-- phone and an address may ask (photo_look, photo_looked) stays: each signed address may cost an operation.
create or replace function public.photo_play(
  p_token_hash bytea, p_id uuid, p_now timestamptz default null, p_ip_key bytea default null,
  p_device_hash bytea default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_a record;
  v_p public.photos;
  v_how text := 'none';
  v_bytes bigint;
  v_who bytea := coalesce(p_device_hash, p_ip_key);
  v_slot timestamptz := date_bin(interval '24 hours', coalesce(p_now, now()), timestamptz '2000-01-01 04:00:00+00');
  v_seen text := 'seen:' || p_id::text;
  v_purpose text;
begin
  perform private.photo_check_keys(p_ip_key, p_device_hash);
  select * into v_a from private.photo_resolve('qr', p_token_hash, v_now);
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  if not private.photo_look('play', p_device_hash, p_ip_key, v_now) then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photo-traffic', 0));
  select * into v_p from public.photos where id = p_id and wedding_id = v_a.wedding_id;
  if v_p.id is not null and private.photo_visible(v_p, v_a.trial, v_now) then
    v_how := private.photo_play_how(v_p, v_a.trial, v_now);
  end if;
  if v_how = 'none' then
    perform private.photo_looked('play', p_device_hash, p_ip_key, v_now);
    return jsonb_build_object('ok', true, 'how', 'none');
  end if;
  v_bytes := coalesce(v_p.real_bytes, v_p.declared_bytes);
  v_purpose := case v_how when 'far' then 'watch_far' else 'watch' end;
  if not exists (select 1 from public.photo_services s where s.id = v_p.service_id and s.kind = 'r2')
     and (v_who is null or private.photo_hit_sum(v_who, v_seen, v_slot - interval '1 second') = 0) then
    if not private.photo_address_fits(v_purpose, p_ip_key, v_bytes,
         case v_how when 'far' then private.photo_far_ceiling() * 2 / 3 else 20000000000 end, v_now) then
      perform private.photo_looked('play', p_device_hash, p_ip_key, v_now);
      return jsonb_build_object('ok', false, 'reason', 'busy');
    end if;
    perform private.photo_traffic_add(v_purpose, v_bytes, v_now);
    perform private.photo_address_add(v_purpose, p_ip_key, v_bytes, v_now);
    if v_who is not null then
      perform private.photo_hit_add(v_who, v_seen, v_slot, 1);
    end if;
  end if;
  perform private.photo_looked('play', p_device_hash, p_ip_key, v_now);
  return jsonb_build_object('ok', true, 'how', v_how, 'mime', v_p.mime, 'bytes', v_bytes)
    || case v_how
      when 'far' then jsonb_build_object('service', private.photo_service_ref(v_p.service_id), 'ref', v_p.remote_ref,
        'version', v_p.remote_version)
      else jsonb_build_object('pieces', (v_bytes + 4194303) / 4194304, 'piece_bytes', 4194304)
    end;
end;
$$;
