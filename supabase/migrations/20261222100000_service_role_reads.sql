-- FEAT-2026-022: the app's secret key (`service_role`) may READ the tables that the server code reads directly.
--
-- Why: the production project gives new tables no SELECT/INSERT/UPDATE/DELETE for `service_role`, while the local
-- stack gives them all, so the missing grants never showed in a test. In production every direct read failed with
-- 42501: the weekly check of the heartbeats, the inviter's name on /invito/[token], and, once emails are on, the
-- whole reminders job and the couple's own texts in the recovery email.
--
-- Read only, table by table: no write grant (writes stay in the SECURITY DEFINER functions) and no default
-- privilege. A new direct read needs its own grant in a new migration: tests/unit/service-role-grants
-- compares this list with the code. Additive; rollback = `revoke select` on the same list.

grant select on
  public.audit_log,
  public.budget_items,
  public.decision_events,
  public.decision_options,
  public.decisions,
  public.email_texts,
  public.heartbeats,
  public.memberships,
  public.notification_log,
  public.payments,
  public.tasks,
  public.wedding_partners,
  public.weddings
to service_role;

-- `invitations`: only what `peekInviteToken` shows. Never `token_hash`.
grant select (id, wedding_id, email) on public.invitations to service_role;
