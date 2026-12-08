-- FEAT-2026-009 / T2: gifts data model, checks, guards (item_deleted, amount_required,
-- item_already_received, kind_locked), soft delete, grants, audit WITHOUT personal data.
-- Descriptions start with the AC/BR they prove (plan P10). All names are FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(124);

select * from tests.make_wedding('gf1') \gset w1_
select * from tests.make_wedding('gf2') \gset w2_

-- Fixtures as the owner. Items: ids a2...NN (kind item unless noted); received: b2...NN.
insert into public.gift_items (id, wedding_id, kind, name, amount_cents) values
  ('a2000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'item', 'I1', 1000),
  ('a2000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'item', 'I2', 2000),
  ('a2000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'item', 'ID', 3000),
  ('a2000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'fund', 'F1', 100000),
  ('a2000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, 'item', 'I5', null),
  ('a2000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'item', 'I6', null),
  ('a2000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'item', 'I7', null),
  ('a2000000-0000-4000-8000-000000000008', :'w1_wedding'::uuid, 'item', 'I8', null),
  ('a2000000-0000-4000-8000-00000000000a', :'w1_wedding'::uuid, 'item', 'I2b', null),
  ('a2000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'item', 'IW2', null);
update public.gift_items set deleted_at = now() where id = 'a2000000-0000-4000-8000-000000000003';

-- ===== Permissions (AC12, BR9) ====================================================================
select is((select array_agg(action order by action) from private.role_permissions where role = 'partner' and area = 'gifts'),
  array['read', 'write']::text[], 'AC12: partner has gifts read and write, and no delete (D11)');
select is((select count(*)::int from private.role_permissions where area = 'gifts' and role <> 'partner'),
  0, 'AC12: no other role has the gifts area');

-- ===== CHECK limits on gift_items (AC3) ============================================================
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name) values (%L, 'item', %L)$$, :'w1_wedding'::uuid, repeat('x', 80)), 'AC3: name 80 chars ok');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name) values (%L, 'item', %L)$$, :'w1_wedding'::uuid, repeat('x', 81)), '23514', null, 'AC3: name 81 chars refused');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name) values (%L, 'item', '   ')$$, :'w1_wedding'::uuid), '23514', null, 'AC3: blank name refused');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name) values (%L, 'item', '')$$, :'w1_wedding'::uuid), '23514', null, 'AC3: empty name refused');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name) values (%L, 'bundle', 'K')$$, :'w1_wedding'::uuid), '23514', null, 'AC3: kind outside item/fund refused');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name) values (%L, null, 'K')$$, :'w1_wedding'::uuid), '23502', null, 'AC3: null kind refused');
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', 'https://example.test/x?a=1')$$, :'w1_wedding'::uuid), 'AC3: https link ok');
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', 'http://example.test')$$, :'w1_wedding'::uuid), 'AC3: http link ok');
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', 'HTTP://Example.test')$$, :'w1_wedding'::uuid), 'AC3: HTTP:// is valid (P9, case-insensitive scheme)');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', 'javascript:alert(1)')$$, :'w1_wedding'::uuid), '23514', null, 'AC3: javascript: link refused (QA-7)');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', 'data:text/html,x')$$, :'w1_wedding'::uuid), '23514', null, 'AC3: data: link refused (QA-7)');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', 'ftp://example.test/x')$$, :'w1_wedding'::uuid), '23514', null, 'AC3: ftp link refused');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', 'https://exa mple.test')$$, :'w1_wedding'::uuid), '23514', null, 'AC3: link with a space refused (QA-7)');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', 'https://')$$, :'w1_wedding'::uuid), '23514', null, 'AC3: scheme without host refused');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', '')$$, :'w1_wedding'::uuid), '23514', null, 'AC3: empty link refused (the app stores null)');
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', %L)$$, :'w1_wedding'::uuid, 'https://e.test/' || repeat('a', 1985)), 'AC3: link of 2000 chars ok');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, url) values (%L, 'item', 'U', %L)$$, :'w1_wedding'::uuid, 'https://e.test/' || repeat('a', 1986)), '23514', null, 'AC3: link of 2001 chars refused');
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name, amount_cents) values (%L, 'item', 'A0', 0)$$, :'w1_wedding'::uuid), 'AC3: amount 0 ok (P8)');
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name, amount_cents) values (%L, 'item', 'A1', 100000000000)$$, :'w1_wedding'::uuid), 'AC3: amount 1e11 ok');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, amount_cents) values (%L, 'item', 'A2', 100000000001)$$, :'w1_wedding'::uuid), '23514', null, 'AC3: amount above 1e11 refused');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, amount_cents) values (%L, 'item', 'A3', -1)$$, :'w1_wedding'::uuid), '23514', null, 'AC3: negative amount refused');
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name, notes) values (%L, 'item', 'N', %L)$$, :'w1_wedding'::uuid, repeat('n', 500)), 'AC3: notes 500 ok');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, notes) values (%L, 'item', 'N', %L)$$, :'w1_wedding'::uuid, repeat('n', 501)), '23514', null, 'AC3: notes 501 refused');
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name, promised, promised_by) values (%L, 'item', 'P', true, %L)$$, :'w1_wedding'::uuid, repeat('p', 120)), 'AC5: promised_by 120 ok');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, promised, promised_by) values (%L, 'item', 'P', true, %L)$$, :'w1_wedding'::uuid, repeat('p', 121)), '23514', null, 'AC5: promised_by 121 refused');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, promised, promised_by) values (%L, 'item', 'P', true, '  ')$$, :'w1_wedding'::uuid), '23514', null, 'AC5: blank promised_by refused (null = "Da chi" facoltativo)');
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name, promised) values (%L, 'item', 'P', true)$$, :'w1_wedding'::uuid), 'AC5: promised without a name ok (DES-10)');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, promised_by) values (%L, 'item', 'P', 'Anna')$$, :'w1_wedding'::uuid), '23514', null, 'AC5: promised_by without promised refused');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name, promised) values (%L, 'fund', 'Q', true)$$, :'w1_wedding'::uuid), '23514', null, 'BR5: a fund cannot be promised');
select is((select promised::text || ':' || version from public.gift_items where id = 'a2000000-0000-4000-8000-000000000001'), 'false:1', 'AC5: promised defaults to false, version starts at 1');

-- ===== CHECK limits on gifts_received (AC6, AC8) ===================================================
select lives_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on) values (%L, %L, 'W', '2027-01-01')$$, :'w1_wedding'::uuid, repeat('g', 120)), 'AC6: giver 120 ok');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on) values (%L, %L, 'W', '2027-01-01')$$, :'w1_wedding'::uuid, repeat('g', 121)), '23514', null, 'AC6: giver 121 refused');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on) values (%L, ' ', 'W', '2027-01-01')$$, :'w1_wedding'::uuid), '23514', null, 'AC6: blank giver refused');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on) values (%L, null, 'W', '2027-01-01')$$, :'w1_wedding'::uuid), '23502', null, 'AC6: null giver refused');
select lives_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on) values (%L, 'G', %L, '2027-01-01')$$, :'w1_wedding'::uuid, repeat('w', 80)), 'AC6: what 80 ok');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on) values (%L, 'G', %L, '2027-01-01')$$, :'w1_wedding'::uuid, repeat('w', 81)), '23514', null, 'AC6: what 81 refused');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on) values (%L, 'G', ' ', '2027-01-01')$$, :'w1_wedding'::uuid), '23514', null, 'AC6: blank what refused');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, received_on) values (%L, 'G', '2027-01-01')$$, :'w1_wedding'::uuid), '23514', null, 'AC6: off list without "what" refused');
select throws_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, what, received_on) values (%L, 'a2000000-0000-4000-8000-000000000007', 'G', 'W', '2027-01-01')$$, :'w1_wedding'::uuid), '23514', null, 'AC6: linked to an item AND "what" refused');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on) values (%L, 'G', 'W', null)$$, :'w1_wedding'::uuid), '23502', null, 'AC6: null date refused');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, what, amount_cents, received_on) values (%L, 'G', 'W', 0, '2027-01-01')$$, :'w1_wedding'::uuid), '23514', null, 'AC6: amount 0 refused (> 0)');
select lives_ok(format($$insert into public.gifts_received (wedding_id, giver, what, amount_cents, received_on) values (%L, 'G', 'W', 1, '2027-01-01')$$, :'w1_wedding'::uuid), 'AC6: amount 1 ok');
select lives_ok(format($$insert into public.gifts_received (wedding_id, giver, what, amount_cents, received_on) values (%L, 'G', 'W', 100000000000, '2027-01-01')$$, :'w1_wedding'::uuid), 'AC6: amount 1e11 ok');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, what, amount_cents, received_on) values (%L, 'G', 'W', 100000000001, '2027-01-01')$$, :'w1_wedding'::uuid), '23514', null, 'AC6: amount above 1e11 refused');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on, notes) values (%L, 'G', 'W', '2027-01-01', %L)$$, :'w1_wedding'::uuid, repeat('n', 501)), '23514', null, 'AC6: notes 501 refused');
select lives_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on, thanked_on) values (%L, 'G', 'W', '2027-02-28', '2027-02-28')$$, :'w1_wedding'::uuid), 'AC8: thanked on the gift date ok');
select lives_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on, thanked_on) values (%L, 'G', 'W', '2028-02-28', '2028-02-29')$$, :'w1_wedding'::uuid), 'AC8: thanked the day after (29 February) ok');
select throws_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on, thanked_on) values (%L, 'G', 'W', '2027-02-28', '2027-02-27')$$, :'w1_wedding'::uuid), '23514', null, 'AC8: thanked the day before refused (23514)');
select throws_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (%L, 'a2000000-0000-4000-8000-000000000009', 'G', '2027-01-01')$$, :'w1_wedding'::uuid), '23503', null, 'AC12: a received gift cannot point to an item of another wedding (composite FK)');

-- ===== Guard item_deleted (AC11, BR4) ===============================================================
select throws_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (%L, 'a2000000-0000-4000-8000-000000000003', 'G', '2027-01-01')$$, :'w1_wedding'::uuid),
  'P0001', 'item_deleted', 'BR4: a new received gift on a deleted item is refused (item_deleted)');
insert into public.gifts_received (id, wedding_id, item_id, giver, amount_cents, received_on) values
  ('b2000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'a2000000-0000-4000-8000-000000000001', 'G', 900, '2027-01-01');
select throws_ok($$update public.gifts_received set item_id = 'a2000000-0000-4000-8000-000000000003' where id = 'b2000000-0000-4000-8000-000000000001'$$,
  'P0001', 'item_deleted', 'BR4: moving a received gift to a deleted item is refused (item_deleted)');
update public.gift_items set deleted_at = now() where id = 'a2000000-0000-4000-8000-000000000001';
select is((select item_id from public.gifts_received where id = 'b2000000-0000-4000-8000-000000000001'), 'a2000000-0000-4000-8000-000000000001'::uuid,
  'BR4: deleting the item keeps the link of the received gift');
select lives_ok($$update public.gifts_received set giver = 'G2', amount_cents = 950, thanked_on = '2027-01-02' where id = 'b2000000-0000-4000-8000-000000000001'$$,
  'BR4: a received gift of a deleted item stays editable (name, amount, thanked)');
select lives_ok($$update public.gifts_received set deleted_at = now() where id = 'b2000000-0000-4000-8000-000000000001'$$, 'BR4: ...and can be deleted');
select lives_ok($$update public.gifts_received set deleted_at = null where id = 'b2000000-0000-4000-8000-000000000001'$$, 'BR4: ...and restored while the item is deleted');
select lives_ok($$update public.gift_items set deleted_at = null where id = 'a2000000-0000-4000-8000-000000000001'$$, 'BR4: restoring the item works and keeps its state');
select is((select count(*)::int from public.gifts_received where item_id = 'a2000000-0000-4000-8000-000000000001' and deleted_at is null), 1,
  'BR4: after the item restore the link and the received gift are still there');

-- ===== Guard amount_required ========================================================================
select throws_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (%L, 'a2000000-0000-4000-8000-000000000004', 'G', '2027-01-01')$$, :'w1_wedding'::uuid),
  'P0001', 'amount_required', 'AC6: a fund contribution without amount is refused (amount_required)');
select throws_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, amount_cents, received_on) values (%L, 'a2000000-0000-4000-8000-000000000004', 'G', 0, '2027-01-01')$$, :'w1_wedding'::uuid),
  '23514', null, 'AC6: a fund contribution of 0 is refused (> 0)');
insert into public.gifts_received (id, wedding_id, item_id, giver, amount_cents, received_on) values
  ('b2000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'a2000000-0000-4000-8000-000000000004', 'G', 5000, '2027-01-01');
select lives_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, amount_cents, received_on) values (%L, 'a2000000-0000-4000-8000-000000000004', 'G', 7000, '2027-01-02')$$, :'w1_wedding'::uuid),
  'AC7: a fund takes many live contributions');
select throws_ok($$update public.gifts_received set amount_cents = null where id = 'b2000000-0000-4000-8000-000000000002'$$,
  'P0001', 'amount_required', 'AC6: a fund contribution cannot lose its amount (amount_required)');
insert into public.gifts_received (id, wedding_id, giver, what, received_on) values
  ('b2000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'G', 'Fuori', '2027-01-01');
select throws_ok($$update public.gifts_received set item_id = 'a2000000-0000-4000-8000-000000000004', what = null where id = 'b2000000-0000-4000-8000-000000000006'$$,
  'P0001', 'amount_required', 'AC6: moving a received gift without amount onto a fund is refused (amount_required)');
select lives_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (%L, 'a2000000-0000-4000-8000-000000000005', 'G', '2027-01-01')$$, :'w1_wedding'::uuid),
  'AC6: an item (gift) received without amount is fine');
update public.gifts_received set deleted_at = now() where item_id = 'a2000000-0000-4000-8000-000000000005';
update public.gift_items set kind = 'fund' where id = 'a2000000-0000-4000-8000-000000000005';
select throws_ok($$update public.gifts_received set deleted_at = null where item_id = 'a2000000-0000-4000-8000-000000000005'$$,
  'P0001', 'amount_required', 'BR3: restoring a deleted received gift without amount on an item that became a fund is refused (amount_required)');

-- ===== Guard item_already_received (BR3) ============================================================
insert into public.gifts_received (id, wedding_id, item_id, giver, received_on) values
  ('b2000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'a2000000-0000-4000-8000-000000000002', 'G', '2027-01-01');
select throws_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (%L, 'a2000000-0000-4000-8000-000000000002', 'H', '2027-01-02')$$, :'w1_wedding'::uuid),
  'P0001', 'item_already_received', 'BR3: a second live received gift on the same item is refused (item_already_received)');
insert into public.gifts_received (id, wedding_id, item_id, giver, received_on) values
  ('b2000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'a2000000-0000-4000-8000-00000000000a', 'G', '2027-01-01');
select throws_ok($$update public.gifts_received set item_id = 'a2000000-0000-4000-8000-00000000000a' where id = 'b2000000-0000-4000-8000-000000000003'$$,
  'P0001', 'item_already_received', 'BR3: moving a received gift onto an already received item is refused');
select lives_ok($$update public.gifts_received set giver = 'G3', thanked_on = '2027-01-05' where id = 'b2000000-0000-4000-8000-000000000003'$$,
  'BR3: editing the only live received gift of an item is not a duplicate');
select lives_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on) values (%L, 'G', 'Fuori', '2027-01-01')$$, :'w1_wedding'::uuid),
  'BR3: off-list gifts are not limited');
insert into public.gifts_received (id, wedding_id, giver, what, received_on) values
  ('b2000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, 'G', 'Fuori', '2027-01-01');
select throws_ok($$update public.gifts_received set item_id = 'a2000000-0000-4000-8000-000000000002', what = null where id = 'b2000000-0000-4000-8000-000000000005'$$,
  'P0001', 'item_already_received', 'BR3: linking an off-list gift to an already received item is refused');
update public.gifts_received set deleted_at = now() where id = 'b2000000-0000-4000-8000-000000000003';
select lives_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (%L, 'a2000000-0000-4000-8000-000000000002', 'H', '2027-01-02')$$, :'w1_wedding'::uuid),
  'BR3: a deleted received gift does not count: the item can be received again');
select throws_ok($$update public.gifts_received set deleted_at = null where id = 'b2000000-0000-4000-8000-000000000003'$$,
  'P0001', 'item_already_received', 'BR3: restoring a received gift while another one is live is refused (item_already_received)');
select lives_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on, deleted_at) values (%L, 'a2000000-0000-4000-8000-000000000002', 'X', '2027-01-03', now())$$, :'w1_wedding'::uuid),
  'BR3: several deleted received gifts may coexist with a live one');

-- ===== Guard kind_locked (BR5) ======================================================================
insert into public.gifts_received (id, wedding_id, item_id, giver, received_on) values
  ('b2000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'a2000000-0000-4000-8000-000000000007', 'G', '2027-01-01');
select throws_ok($$update public.gift_items set kind = 'fund' where id = 'a2000000-0000-4000-8000-000000000007'$$,
  'P0001', 'kind_locked', 'BR5: the kind cannot change while a live received gift exists (kind_locked)');
select lives_ok($$update public.gift_items set kind = 'item', name = 'I7b' where id = 'a2000000-0000-4000-8000-000000000007'$$,
  'BR5: writing the same kind is not a change');
select throws_ok($$update public.gift_items set kind = 'item' where id = 'a2000000-0000-4000-8000-000000000004'$$,
  'P0001', 'kind_locked', 'BR5: a fund with live contributions cannot become a gift (kind_locked)');
update public.gifts_received set deleted_at = now() where id = 'b2000000-0000-4000-8000-000000000007';
select lives_ok($$update public.gift_items set kind = 'fund' where id = 'a2000000-0000-4000-8000-000000000007'$$,
  'BR5: with only deleted received gifts the kind can change');
update public.gift_items set promised = true, promised_by = 'Anna' where id = 'a2000000-0000-4000-8000-000000000008';
select throws_ok($$update public.gift_items set kind = 'fund' where id = 'a2000000-0000-4000-8000-000000000008'$$,
  '23514', null, 'BR5: turning a promised gift into a fund fails the check unless the app clears the promise');
select lives_ok($$update public.gift_items set kind = 'fund', promised = false, promised_by = null where id = 'a2000000-0000-4000-8000-000000000008'$$,
  'BR5: ...and works when the promise is cleared in the same update');

-- ===== Triggers: version, stamps, soft delete ======================================================
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$insert into public.gift_items (wedding_id, kind, name) values (%L, 'item', 'Trig')$$, :'w1_wedding'::uuid), 'AC3: insert as partner');
select is((select version || ':' || (created_by = auth.uid())::text from public.gift_items where name = 'Trig'), '1:true', 'AC11: insert: version 1, created_by stamped');
select lives_ok($$update public.gift_items set notes = 'n' where name = 'Trig'$$, 'AC11: update as partner');
select is((select version || ':' || (updated_by = auth.uid())::text from public.gift_items where name = 'Trig'), '2:true', 'AC11: update: version bumped, updated_by stamped');
select lives_ok($$update public.gift_items set deleted_at = '2001-01-01' where name = 'Trig'$$, 'AC10: soft delete as partner (client time ignored)');
select is((select (deleted_at > now() - interval '1 minute')::text || ':' || (deleted_by = auth.uid())::text from public.gift_items where name = 'Trig'), 'true:true', 'AC10: deleted_at is the server time, deleted_by the caller');
select lives_ok($$update public.gift_items set deleted_at = null where name = 'Trig'$$, 'AC10: restore as partner');
select is((select deleted_by from public.gift_items where name = 'Trig'), null, 'AC10: restore clears deleted_by');
select throws_ok($$update public.gift_items set wedding_id = gen_random_uuid() where name = 'Trig'$$, '42501', null, 'AC12: wedding_id is not updatable');
select throws_ok($$update public.gift_items set version = 99 where name = 'Trig'$$, '42501', null, 'AC12: version is not updatable');
select throws_ok($$update public.gift_items set deleted_by = auth.uid() where name = 'Trig'$$, '42501', null, 'AC12: deleted_by is not updatable');
select throws_ok($$update public.gifts_received set wedding_id = gen_random_uuid() where id = 'b2000000-0000-4000-8000-000000000001'$$, '42501', null, 'AC12: received wedding_id is not updatable');
select throws_ok($$delete from public.gift_items where name = 'Trig'$$, '42501', null, 'AC12: no DELETE on gift_items (D11)');
select throws_ok($$delete from public.gifts_received where id = 'b2000000-0000-4000-8000-000000000001'$$, '42501', null, 'AC12: no DELETE on gifts_received (D11)');
select lives_ok(format($$insert into public.gifts_received (wedding_id, giver, what, received_on) values (%L, 'RG', 'RW', '2027-01-01')$$, :'w1_wedding'::uuid), 'AC6: insert a received gift as partner');
select lives_ok($$update public.gifts_received set thanked_on = '2027-01-02' where giver = 'RG'$$, 'AC8: thank as partner');
select is((select version::text from public.gifts_received where giver = 'RG'), '2', 'AC11: received version bumped');
select throws_ok($$update public.gifts_received set thanked_on = '2026-12-31' where giver = 'RG'$$, '23514', null, 'AC8: thanked before the gift date refused as partner (23514)');
select throws_ok($$update public.gifts_received set received_on = '2027-01-03' where giver = 'RG'$$, '23514', null, 'AC8: moving the gift date after the thanks refused (23514)');
select ok((select count(*) from public.gift_items where wedding_id = :'w1_wedding'::uuid) > 0, 'AC12: the partner reads the items of the wedding');

-- Other wedding and anon: no read, no write (T4 owns the full matrix).
reset role;
select tests.login(:'w2_founder'::uuid);
select is((select count(*)::int from public.gift_items where wedding_id = :'w1_wedding'::uuid), 0, 'AC12: another wedding sees no item');
select is((select count(*)::int from public.gifts_received where wedding_id = :'w1_wedding'::uuid), 0, 'AC12: another wedding sees no received gift');
select throws_ok(format($$insert into public.gift_items (wedding_id, kind, name) values (%L, 'item', 'Intruso')$$, :'w1_wedding'::uuid), '42501', null, 'AC12: another wedding cannot insert');
select throws_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (%L, 'a2000000-0000-4000-8000-000000000002', 'Spia', '2027-01-09')$$, :'w1_wedding'::uuid), '42501', null, 'AC12: other-wedding partner inserting a received gift on my already-received item gets 42501, not item_already_received (QA-17)');
select throws_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (%L, 'a2000000-0000-4000-8000-000000000003', 'Spia', '2027-01-09')$$, :'w1_wedding'::uuid), '42501', null, 'AC12: other-wedding partner on my deleted item gets 42501, not item_deleted (QA-17)');
select throws_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (%L, 'a2000000-0000-4000-8000-000000000004', 'Spia', '2027-01-09')$$, :'w1_wedding'::uuid), '42501', null, 'AC12: other-wedding partner on my fund gets 42501, not amount_required (QA-17)');
select throws_ok(format($$insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (%L, 'a2000000-0000-4000-8000-000000000002', 'Spia', '2027-01-09')$$, :'w2_wedding'::uuid), '23503', null, 'AC12: with its own wedding_id and my item id: FK error, no state leaked (QA-17)');
select lives_ok($$update public.gifts_received set item_id = 'a2000000-0000-4000-8000-000000000002', giver = 'Spia' where giver <> 'Spia'$$, 'AC12: other-wedding update on received gifts touches no row (QA-17)');
reset role;
:su
select is((select count(*)::int from public.gifts_received where giver = 'Spia'), 0, 'AC12: no received gift created or changed by the other wedding (QA-17)');
select tests.login_anon();
select throws_ok($$select 1 from public.gift_items$$, '42501', null, 'AC12: anon cannot read gift_items');
select throws_ok($$select 1 from public.gifts_received$$, '42501', null, 'AC12: anon cannot read gifts_received');
:su

select ok(not has_function_privilege('anon', 'private.gifts_received_guard()', 'execute')
  and not has_function_privilege('authenticated', 'private.gifts_received_guard()', 'execute')
  and not has_function_privilege('anon', 'private.gift_items_guard_kind()', 'execute')
  and not has_function_privilege('authenticated', 'private.gift_items_guard_kind()', 'execute'),
  'AC12: the guard functions are not executable by API roles');
select is((select count(*)::int from information_schema.role_table_grants
  where table_schema = 'public' and table_name in ('gift_items', 'gifts_received') and grantee = 'anon'), 0, 'AC12: anon has no grant on the gift tables');
select is((select count(*)::int from pg_policies where tablename in ('gift_items', 'gifts_received') and cmd = 'DELETE'), 0, 'AC12: no DELETE policy');

-- ===== Audit WITHOUT personal data (AC12, QA-11) ===================================================
select tests.login(:'w1_founder'::uuid);
insert into public.gift_items (wedding_id, kind, name, url, amount_cents, notes, promised, promised_by) values
  (:'w1_wedding'::uuid, 'item', 'Marco Finto Regalo', 'https://finto.example.test/marco', 4200, 'Nota Marco Finto', true, 'Marco Finto')
  returning id as ai \gset
update public.gift_items set name = 'Marco Finto Regalo 2', notes = 'Nota Marco Finto 2', promised_by = 'Marco Finto 2' where id = :'ai'::uuid;
insert into public.gifts_received (wedding_id, item_id, giver, amount_cents, received_on, notes) values
  (:'w1_wedding'::uuid, :'ai'::uuid, 'Marco Finto', 4200, '2027-01-01', 'Nota Marco Finto') returning id as ar \gset
insert into public.gifts_received (wedding_id, giver, what, received_on) values
  (:'w1_wedding'::uuid, 'Marco Finto', 'Cosa Marco Finto', '2027-01-01') returning id as ar2 \gset
update public.gifts_received set giver = 'Marco Finto 3', thanked_on = '2027-01-02' where id = :'ar'::uuid;
update public.gifts_received set deleted_at = now() where id = :'ar'::uuid;
update public.gift_items set deleted_at = now() where id = :'ai'::uuid;
:su

select cmp_ok((select count(*)::int from public.audit_log where table_name = 'gift_items'), '>=', 3, 'AC12: audit is not vacuous for gift_items');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'gifts_received'), '>=', 4, 'AC12: audit is not vacuous for gifts_received');
select is(
  (select count(*)::int from public.audit_log a
   where a.table_name in ('gift_items', 'gifts_received')
     and (coalesce(a.old_data, '{}'::jsonb) ?| array['name', 'url', 'notes', 'promised_by', 'giver', 'what']
       or coalesce(a.new_data, '{}'::jsonb) ?| array['name', 'url', 'notes', 'promised_by', 'giver', 'what'])),
  0, 'AC12: no audit row of the gift tables carries a personal key');
select is(
  (select count(*)::int from public.audit_log a
   where (coalesce(a.old_data::text, '') || coalesce(a.new_data::text, '')) ~* 'marco finto|finto\.example'),
  0, 'AC12: the sentinel "Marco Finto" appears nowhere in audit_log (QA-11)');
select is((select a.new_data ->> 'amount_cents' from public.audit_log a where a.table_name = 'gifts_received' and a.op = 'INSERT' and a.row_id = :'ar'),
  '4200', 'AC12: the audit keeps the structural fields (amount, item, dates)');
select is((select a.actor_id from public.audit_log a where a.table_name = 'gifts_received' and a.op = 'INSERT' and a.row_id = :'ar'),
  :'w1_founder'::uuid, 'AC12: the audit keeps who did it');

-- Fail-closed allowlist: a new column must be classified by its author.
select is(
  (select array_agg(a.attname::text order by a.attname::text) from pg_attribute a
   where a.attrelid = 'public.gift_items'::regclass and a.attnum > 0 and not a.attisdropped
     and a.attname::text <> all (array['name', 'url', 'notes', 'promised_by'])),
  array['amount_cents', 'created_at', 'created_by', 'deleted_at', 'deleted_by', 'id', 'kind', 'promised',
        'updated_at', 'updated_by', 'version', 'wedding_id']::text[],
  'AC12: gift_items: the non-excluded columns are exactly the structural allowlist');
select is(
  (select array_agg(a.attname::text order by a.attname::text) from pg_attribute a
   where a.attrelid = 'public.gifts_received'::regclass and a.attnum > 0 and not a.attisdropped
     and a.attname::text <> all (array['giver', 'what', 'notes'])),
  array['amount_cents', 'created_at', 'created_by', 'deleted_at', 'deleted_by', 'id', 'item_id', 'received_on',
        'thanked_on', 'updated_at', 'updated_by', 'version', 'wedding_id']::text[],
  'AC12: gifts_received: the non-excluded columns are exactly the structural allowlist');
select is(
  (select array_agg(distinct x.arg order by x.arg) from pg_trigger t join pg_class c on c.oid = t.tgrelid
     cross join lateral unnest(string_to_array(encode(t.tgargs, 'escape'), '\000')) x(arg)
   where c.relname = 'gift_items' and t.tgname = 'gift_items_audit' and x.arg <> ''),
  array['name', 'notes', 'promised_by', 'url']::text[], 'AC12: the gift_items audit trigger excludes exactly the four personal columns');
select is(
  (select array_agg(distinct x.arg order by x.arg) from pg_trigger t join pg_class c on c.oid = t.tgrelid
     cross join lateral unnest(string_to_array(encode(t.tgargs, 'escape'), '\000')) x(arg)
   where c.relname = 'gifts_received' and t.tgname = 'gifts_received_audit' and x.arg <> ''),
  array['giver', 'notes', 'what']::text[], 'AC12: the gifts_received audit trigger excludes exactly the three personal columns');

select * from finish();
rollback;
