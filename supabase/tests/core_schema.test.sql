-- T2: structure, RLS everywhere, EXECUTE allowlist, grants, private schema.
begin;
select plan(21);

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private') and c.relkind in ('r', 'p') and not c.relrowsecurity),
  0, 'RLS enabled on every table of public and private');

select is(
  (select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text collate "C")
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f'
     and has_function_privilege('authenticated', p.oid, 'execute')),
  array[
    'accept_pending_invitation()', 'acknowledge_task_review(uuid)', 'add_decision_note(uuid,text,uuid)',
    'authorize_account_op(text,text,text)', 'auto_done_tasks(uuid)', 'choose_option(uuid,uuid,integer,date)', 'complete_onboarding(jsonb,jsonb)',
    'create_guest_family(text,text,jsonb)', 'create_invitation(text,text,uuid,bytea)',
    'create_other_cost_with_operators(jsonb,text[])',
    'create_wedding()', 'delete_supplier(uuid,integer)', 'dismiss_welcome()',
    'email_service_activate(text,text)', 'email_service_clear(text,integer)',
    'gift_reservation_remove(uuid)', 'gift_reservation_restore(uuid,uuid,uuid,uuid)','gift_reservations_list()',
    'gifts_set_visible(boolean)',
    'guests_accept_seats(jsonb)',  -- FEAT-2026-038
    'guests_bulk(uuid[],text,uuid)', 'guests_bulk_undo(jsonb)',
    'guests_restore_seats(jsonb)', 'guests_set_seat(uuid,uuid,integer,uuid)',
    'guests_undo_accept_seats(jsonb)',  -- FEAT-2026-038
    'has_permission(uuid,text,text)', 'insert_template_tasks(jsonb)',
    'invite_email_claim(uuid,text,uuid,text,jsonb,text,uuid,boolean,integer,timestamp with time zone)', 'invite_email_settle(uuid,text,text,text)', 'invite_email_usage(text,integer)',  -- FEAT-2026-026 (T25)
    'invite_mark_sent(uuid,text,jsonb,text,text,timestamp with time zone,timestamp with time zone)',  -- FEAT-2026-026 (T16)
    'invite_prepare(uuid,timestamp with time zone)', 'invite_sent_latest()', 'invite_sent_list(uuid[],timestamp with time zone,integer)',
    'invite_settings_save(integer,jsonb)', 'invite_text_save(text,text,integer,text)',  -- FEAT-2026-026 (T2)
    'invite_unmark_sent(uuid)',
    'last_heartbeat(text)', 'location_cost_items_level()', 'location_estimate_counts()', 'location_operator_count()',
    'map_take(text)',  -- FEAT-2026-039 (with place_confirmed and wedding_page_*)
    'move_budget_items(uuid,uuid)',
    'photo_overview()', 'photo_qr_set(uuid,uuid,bytea)', 'photo_service_disconnect(text,integer)',  -- FEAT-2026-035 (T1)
    'photo_service_pause(text,integer)', 'photo_settings_save(integer,jsonb)', 'photo_traffic_month()', 'photo_trial_set(uuid,bytea)',
    'photo_uploader_block(uuid,boolean)', 'photo_uploader_rename(uuid,text)', 'photos_delete(uuid[])',
    'photos_delete_all(boolean)', 'photos_hide(uuid[])', 'photos_show(uuid[])',
    'place_confirmed(wedding_page_parts)',
    'programme_set_visible(boolean)',  -- FEAT-2026-037 (T1)
    'push_device_names(uuid,boolean)', 'push_device_remove(uuid,text)', 'push_device_save(text,bytea,bytea,text)',  -- FEAT-2026-039
    'push_keep_only(text)', 'push_seen(text)',
    'record_seen()',
    'reopen_decision(uuid,text,integer)',
    'restore_supplier(jsonb,uuid[])', 'revoke_invitation(uuid)',  -- FEAT-2026-034 (T1): restore_, delete_, save_supplier
    'rotate_invitation(uuid,bytea)',
    'rsvp_create_links(jsonb,timestamp with time zone)', 'rsvp_dismiss_date_notice(timestamp with time zone)',
    'rsvp_link_matches(uuid,bytea)', 'rsvp_mark_presence(uuid[],text)', 'rsvp_mark_shared(uuid,timestamp with time zone,boolean)',
    'rsvp_open_invite(uuid,timestamp with time zone)',
    'rsvp_restore_responses(jsonb)', 'rsvp_revoke_link(uuid)',
    'rsvp_rotate_link(uuid,uuid,bytea,timestamp with time zone)',
    'rsvp_set_deadline(date,integer,timestamp with time zone)',
    'rsvp_set_name_order(uuid[],uuid[])',  -- FEAT-2026-026 (with rsvp_set_split)
    'rsvp_set_response(uuid,text,text[],text,timestamp with time zone)',
    'rsvp_set_split(uuid,integer,text,jsonb)',
    'rsvp_status(timestamp with time zone)', 'rsvp_unmark_shared(uuid,jsonb)',
    'save_supplier(jsonb,jsonb,jsonb)',
    'save_the_date_mark_sent(uuid,jsonb)', 'save_the_date_unmark_sent(uuid)',  -- FEAT-2026-028 (T1)
    'set_reference_scenario(uuid)', 'set_seat_witnesses(uuid,boolean,uuid[])', 'sync_my_email()', 'update_partner_email(text,text)',
    'upsert_partner_b(text,text,text,text)',
    'wedding_page_image_read(text,text,text)', 'wedding_page_image_remove(text,integer)',
    'wedding_page_image_save(text,integer,text,text,integer,integer)', 'wedding_page_save(text,integer,jsonb)',
    'wedding_page_show(text,boolean)'
  ]::text[], 'authenticated can execute exactly the allowlist (T8/T9 extend it)');

-- R-18: export/import are gone, the functions with them (a leftover would also fail the allowlist above).
select hasnt_function('public', 'import_guests', array['jsonb'], 'import_guests(jsonb) is dropped');
select hasnt_function('public', 'undo_guest_import', array['uuid'], 'undo_guest_import(uuid) is dropped');
select hasnt_function('public', 'record_export', array[]::text[], 'record_export() is dropped');

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute')),
  0, 'anon cannot execute any public function');

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('service_role', p.oid, 'execute')
     and not has_function_privilege('authenticated', p.oid, 'execute')),
  array['auth_user_id_by_email', 'email_service_read', 'email_service_report', 'email_service_save', 'email_service_test_take', 'invitation_by_token', 'job_claim_notification', 'job_fail_notification',
    'job_mark_notification_sent', 'job_quota_status', 'job_recipients', 'job_sent_item_keys',
    'job_unsubscribe', 'login_gate', 'login_record',
    'photo_card', 'photo_delete_own', 'photo_deleted', 'photo_file_read', 'photo_gallery', 'photo_gallery_give_back', 'photo_gallery_take', 'photo_gate', 'photo_guest_take', 'photo_hit', 'photo_identify', 'photo_identify_guest', 'photo_page',  -- FEAT-2026-035 (T1, G4)
    'photo_play', 'photo_report', 'photo_service_read', 'photo_service_report', 'photo_service_save', 'photo_service_space', 'photo_service_trouble', 'photo_sweep',
    'photo_tidy', 'photo_traffic_take','photo_upload_finished', 'photo_upload_moved', 'photo_upload_opened', 'photo_upload_previews',
    'photo_upload_read', 'photo_upload_seen', 'photo_upload_start', 'push_done', 'push_key_save', 'push_note', 'push_take', 'push_test_take', 'record_heartbeat', 'recovery_take', 'rsvp_gate', 'rsvp_gift_choose', 'rsvp_info', 'rsvp_info_image', 'rsvp_page', 'rsvp_programme', 'rsvp_submit',
    'sync_timeline', 'test_page', 'test_page_image']::text[],
  'secret-key-only functions are not executable by authenticated');

-- The one exception: the CHECK of decision_options.cost_items runs as the writing user (pure validator,
-- no data access; its inner helpers are reached through its DEFINER rights).
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.prokind = 'f'
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  array['cost_items_ok']::text[], 'no private function is executable by anon/authenticated, except cost_items_ok (CHECK)');

select ok(not has_schema_privilege('authenticated', 'private', 'usage')
  and not has_schema_privilege('anon', 'private', 'usage'), 'private schema is not usable by API roles');

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  0, 'every SECURITY DEFINER function sets search_path');

select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema = 'public' and grantee = 'anon'),
  0, 'anon has no table privileges');

select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('INSERT', 'TRUNCATE')),
  0, 'authenticated has no table-level INSERT/TRUNCATE on any table');

select is(
  (select array_agg(table_name::text order by table_name::text collate "C") from information_schema.role_table_grants
   where table_schema = 'public' and grantee = 'authenticated' and privilege_type = 'DELETE'),
  array['guest_groups', 'guest_tables', 'guests', 'option_reactions']::text[],
  'DELETE only on option_reactions (own rows) and the three guest tables (soft-deleted rows only: RLS)');

select is(
  (select array_agg(table_name::text order by table_name) from information_schema.role_table_grants
   where table_schema = 'public' and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  null::text[], 'no table-level UPDATE (column grants only)');

select is(
  (select array_agg(table_name::text || '.' || column_name::text order by (table_name::text || '.' || column_name::text) collate "C")
   from information_schema.column_privileges
   where table_schema = 'public' and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  array[
    'budget_categories.assigned_cents', 'budget_categories.deleted_at', 'budget_categories.name',
    'budget_categories.sort_order',
    'budget_items.agreed_cents', 'budget_items.deleted_at', 'budget_items.description',
    'budget_items.planned_cents', 'budget_items.status', 'budget_items.supplier_id',
    'date_scenarios.date_from', 'date_scenarios.date_to', 'date_scenarios.kind', 'date_scenarios.location_option_id',
    'decision_options.comune', 'decision_options.cons', 'decision_options.cost_cents', 'decision_options.cost_items',
    'decision_options.cost_items_writer', 'decision_options.deleted_at', 'decision_options.link', 'decision_options.notes',
    'decision_options.operator_price_cents',
    'decision_options.party_price_adult_cents', 'decision_options.party_price_child_cents',
    'decision_options.party_price_infant_cents',
    'decision_options.price_adult_cents', 'decision_options.price_child_cents', 'decision_options.price_infant_cents',
    'decision_options.pros', 'decision_options.title',
    'decisions.question',
    'email_texts.body', 'email_texts.greeting', 'email_texts.subject',  -- FEAT-2026-020: `kind` is not updatable
    'gift_items.amount_cents', 'gift_items.deleted_at', 'gift_items.kind', 'gift_items.name', 'gift_items.notes',
    'gift_items.promised', 'gift_items.promised_by', 'gift_items.url',
    'gifts_received.amount_cents', 'gifts_received.deleted_at', 'gifts_received.giver', 'gifts_received.item_id',
    'gifts_received.notes', 'gifts_received.received_on', 'gifts_received.thanked_on', 'gifts_received.what',
    'guest_groups.deleted_at', 'guest_groups.name', 'guest_groups.rsvp_mode',
    'guest_tables.capacity', 'guest_tables.deleted_at', 'guest_tables.name', 'guest_tables.pos_x',
    'guest_tables.pos_y', 'guest_tables.seat_witnesses', 'guest_tables.shape',
    'guests.category', 'guests.deleted_at', 'guests.email', 'guests.first_name', 'guests.group_id',
    'guests.last_name', 'guests.notes', 'guests.party_only', 'guests.phone', 'guests.seat', 'guests.side', 'guests.table_id',
    'guests.witness',  -- FEAT-2026-010 M2; `guests.spouse` and `guest_tables.spouses` are NOT granted
    'location_estimates.manual_adults', 'location_estimates.manual_children', 'location_estimates.manual_infants',
    'location_estimates.manual_party_adults', 'location_estimates.manual_party_children',
    'location_estimates.manual_party_infants',
    'location_estimates.source',
    'notification_preferences.digest_enabled', 'notification_preferences.reminders_enabled',
    'option_reactions.reaction',
    'other_cost_operators.deleted_at', 'other_cost_operators.role',
    'other_costs.amount_cents', 'other_costs.category_id', 'other_costs.child_amount_cents',
    'other_costs.deleted_at', 'other_costs.included', 'other_costs.kind', 'other_costs.name', 'other_costs.quantity',
    'payments.amount_cents', 'payments.deleted_at', 'payments.due_date', 'payments.kind',
    'payments.paid', 'payments.paid_on',
    'programme_moments.audience', 'programme_moments.deleted_at', 'programme_moments.note', 'programme_moments.place',
    'programme_moments.starts_at', 'programme_moments.title',  -- FEAT-2026-037
    'suppliers.contact_name', 'suppliers.email', 'suppliers.name', 'suppliers.notes', 'suppliers.phone', 'suppliers.site',
    'tasks.assignee', 'tasks.category', 'tasks.deleted_at', 'tasks.due_date', 'tasks.keep_open', 'tasks.notes',
    'tasks.reminders_enabled', 'tasks.status', 'tasks.title',
    'wedding_partners.first_name', 'wedding_partners.label', 'wedding_partners.last_name',
    'weddings.comune', 'weddings.guest_band', 'weddings.onboarding_answers', 'weddings.onboarding_unknown',
    'weddings.region', 'weddings.rite', 'weddings.style_label', 'weddings.style_note', 'weddings.theme_id'
  ]::text[], 'column UPDATE grants match matrix 3.1 (T8/T9 extend it; sorted in C collation)');

select is(
  (select array_agg(table_name::text || '.' || column_name::text order by (table_name::text || '.' || column_name::text) collate "C")
   from information_schema.column_privileges
   where table_schema = 'public' and grantee = 'authenticated' and privilege_type = 'INSERT'),
  array[
    'budget_categories.assigned_cents', 'budget_categories.default_key', 'budget_categories.name',
    'budget_categories.sort_order', 'budget_categories.wedding_id',
    'budget_items.agreed_cents', 'budget_items.category_id', 'budget_items.description',
    'budget_items.location_option_id', 'budget_items.other_cost_id', 'budget_items.planned_cents',
    'budget_items.status', 'budget_items.supplier_id', 'budget_items.wedding_id',
    'budget_versions.reason', 'budget_versions.total_cents', 'budget_versions.wedding_id',
    'date_scenarios.date_from', 'date_scenarios.date_to', 'date_scenarios.kind',
    'date_scenarios.location_option_id', 'date_scenarios.option_id', 'date_scenarios.wedding_id',
    'decision_options.comune', 'decision_options.cons', 'decision_options.cost_cents', 'decision_options.cost_items',
    'decision_options.decision_id', 'decision_options.link', 'decision_options.notes',
    'decision_options.operator_price_cents',
    'decision_options.party_price_adult_cents', 'decision_options.party_price_child_cents',
    'decision_options.party_price_infant_cents',
    'decision_options.price_adult_cents', 'decision_options.price_child_cents', 'decision_options.price_infant_cents',
    'decision_options.pros', 'decision_options.title', 'decision_options.wedding_id',
    'email_texts.body', 'email_texts.greeting', 'email_texts.kind', 'email_texts.subject', 'email_texts.wedding_id',
    'gift_items.amount_cents', 'gift_items.kind', 'gift_items.name', 'gift_items.notes', 'gift_items.promised',
    'gift_items.promised_by', 'gift_items.url', 'gift_items.wedding_id',
    'gifts_received.amount_cents', 'gifts_received.giver', 'gifts_received.item_id', 'gifts_received.notes',
    'gifts_received.received_on', 'gifts_received.thanked_on', 'gifts_received.wedding_id', 'gifts_received.what',
    'guest_groups.name', 'guest_groups.wedding_id',
    'guest_tables.capacity', 'guest_tables.name', 'guest_tables.pos_x', 'guest_tables.pos_y',
    'guest_tables.shape', 'guest_tables.wedding_id',
    'guests.category', 'guests.email', 'guests.first_name', 'guests.group_id', 'guests.last_name',
    'guests.notes', 'guests.party_only', 'guests.phone', 'guests.side', 'guests.table_id', 'guests.wedding_id',
    'guests.witness',  -- FEAT-2026-010 M2; `guests.spouse` is NOT insertable
    'location_estimates.manual_adults', 'location_estimates.manual_children', 'location_estimates.manual_infants',
    'location_estimates.manual_party_adults', 'location_estimates.manual_party_children',
    'location_estimates.manual_party_infants',
    'location_estimates.source', 'location_estimates.wedding_id',
    'notification_preferences.digest_enabled', 'notification_preferences.reminders_enabled',
    'notification_preferences.user_id', 'notification_preferences.wedding_id',
    'option_reactions.option_id', 'option_reactions.reaction', 'option_reactions.user_id',
    'option_reactions.wedding_id',
    'other_cost_operators.other_cost_id', 'other_cost_operators.role', 'other_cost_operators.wedding_id',
    'other_costs.amount_cents', 'other_costs.category_id', 'other_costs.child_amount_cents',
    'other_costs.included', 'other_costs.kind', 'other_costs.name', 'other_costs.quantity',
    'other_costs.wedding_id',
    'payments.amount_cents', 'payments.due_date', 'payments.item_id', 'payments.kind',
    'payments.paid', 'payments.paid_on', 'payments.wedding_id',
    'programme_moments.audience', 'programme_moments.note', 'programme_moments.place', 'programme_moments.starts_at',
    'programme_moments.title', 'programme_moments.wedding_id',  -- FEAT-2026-037
    'suppliers.contact_name', 'suppliers.email', 'suppliers.name', 'suppliers.notes', 'suppliers.phone',
    'suppliers.request_key', 'suppliers.site', 'suppliers.wedding_id',
    'task_suggestion_dismissals.kind', 'task_suggestion_dismissals.template_key',
    'task_suggestion_dismissals.wedding_id',
    'tasks.assignee', 'tasks.category', 'tasks.due_date', 'tasks.notes', 'tasks.reminders_enabled',
    'tasks.title', 'tasks.wedding_id'
  ]::text[], 'column INSERT grants match matrix 3.1 (T8/T9 extend it; sorted in C collation)');

select ok(not has_column_privilege('authenticated', 'public.invitations', 'token_hash', 'select'),
  'token_hash is not selectable');
select ok(has_column_privilege('authenticated', 'public.invitations', 'email', 'select'), 'invitation email is selectable');

select is(
  (select count(*)::int from public.has_permission('00000000-0000-0000-0000-000000000000', 'wedding', 'read') h where h),
  0, 'has_permission false for unknown wedding');

-- REV-3: account events cannot be declared through the API any more.
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'record_account_event'),
  0, 'record_account_event does not exist in the exposed schema');
select ok(
  not has_function_privilege('authenticated', 'private.record_account_event(uuid,text,uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.account_reusable(uuid,uuid)', 'execute')
  and not has_function_privilege('anon', 'public.invitation_by_token(bytea)', 'execute'),
  'private account helpers and invitation_by_token are not executable by API roles');

select * from finish();
rollback;
