import { randomUUID } from "node:crypto";
import { createUser, signInAs, stackEnv } from "../../support/supabase";

/**
 * ORACLE of the PostgREST-level matrix (plan 3.1) and the CATALOG it is checked against.
 *
 * The catalog is read from PostgREST's own OpenAPI document served to the SECRET key (it lists every
 * table and every function of `public`, nothing else): `GET /rest/v1/`. The same oracle exists in SQL
 * (`supabase/tests/qa_catalog_matrix.test.sql`, which reads pg_catalog). Rule: a table or function
 * in `public` without an entry here fails `rls-api.test.ts` / `grants.test.ts`, so a new entity can
 * never ship without someone deciding what a user may do with it.
 */

export type Tenancy = "wedding" | "own" | "service";

export type TableSpec = {
  tenancy: Tenancy;
  /** Column holding the wedding id (`id` for weddings, `source` for the system table). */
  key: string;
  /** Can an authenticated member of the wedding read it (with the right permission)? */
  select: boolean;
  /** Columns that must NOT be selectable. */
  hidden?: readonly string[];
  /** Columns a user may INSERT / UPDATE (exactly). */
  insert: readonly string[];
  update: readonly string[];
  /**
   * DELETE allowed for authenticated: `true` = own rows (option_reactions), `"soft_deleted"` = the
   * wedding's rows, but ONLY the ones already soft-deleted (`deleted_at is not null`, with the
   * `guests/delete` permission: ADR-0002); on a live row the DELETE removes nothing.
   */
  delete: boolean | "soft_deleted";
  /** Patch for a granted column, used to attack foreign rows (never applied to a row we own). */
  patch?: Record<string, unknown>;
};

export const TABLES: Record<string, TableSpec> = {
  weddings: {
    tenancy: "wedding",
    key: "id",
    select: true,
    insert: [],
    delete: false,
    update: [
      "comune",
      "guest_band",
      "onboarding_answers",
      "onboarding_unknown",
      "region",
      "rite",
      "style_label",
      "style_note",
      "theme_id",
    ],
    patch: { comune: "Hacked" },
  },
  wedding_partners: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: ["first_name", "label", "last_name"],
    delete: false,
    patch: { label: "Hacked" },
  },
  memberships: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  user_wedding_state: {
    tenancy: "own",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  account_events: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  invitations: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    hidden: ["token_hash"],
    insert: [],
    update: [],
    delete: false,
  },
  audit_log: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  heartbeats: {
    tenancy: "service",
    key: "source",
    select: false,
    insert: [],
    update: [],
    delete: false,
  },
  notification_log: {
    tenancy: "service",
    key: "wedding_id",
    select: false,
    insert: [],
    update: [],
    delete: false,
  },
  decisions: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: ["question"],
    delete: false,
    patch: { question: "Hacked" },
  },
  decision_options: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: [
      "comune",
      "cons",
      "cost_cents",
      "cost_items",
      "decision_id",
      "link",
      "notes",
      "operator_price_cents", // FEAT-2026-015
      "price_adult_cents",
      "price_child_cents",
      "price_infant_cents",
      "pros",
      "title",
      "wedding_id",
    ],
    update: [
      "comune",
      "cons",
      "cost_cents",
      "cost_items",
      "cost_items_writer",
      "deleted_at",
      "link",
      "notes",
      "operator_price_cents", // FEAT-2026-015
      "price_adult_cents",
      "price_child_cents",
      "price_infant_cents",
      "pros",
      "title",
    ],
    patch: { title: "Hacked" },
  },
  date_scenarios: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: ["date_from", "date_to", "kind", "location_option_id", "option_id", "wedding_id"],
    update: ["date_from", "date_to", "kind", "location_option_id"],
    patch: { date_from: "2039-01-01" },
  },
  decision_events: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  option_reactions: {
    tenancy: "own",
    key: "wedding_id",
    select: true,
    delete: true,
    insert: ["option_id", "reaction", "user_id", "wedding_id"],
    update: ["reaction"],
    patch: { reaction: "doubt" },
  },
  task_suggestion_dismissals: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: ["kind", "template_key", "wedding_id"],
    update: [],
    delete: false,
  },
  tasks: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: [
      "assignee",
      "category",
      "due_date",
      "notes",
      "reminders_enabled",
      "title",
      "wedding_id",
    ],
    update: [
      "assignee",
      "category",
      "deleted_at",
      "due_date",
      "keep_open",
      "notes",
      "reminders_enabled",
      "status",
      "title",
    ],
    patch: { title: "Hacked" },
  },
  budget_versions: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: ["reason", "total_cents", "wedding_id"],
    update: [],
    delete: false,
  },
  budget_categories: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: ["assigned_cents", "default_key", "name", "sort_order", "wedding_id"],
    update: ["assigned_cents", "deleted_at", "name", "sort_order"],
    patch: { name: "Hacked" },
  },
  budget_items: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: [
      "agreed_cents",
      "category_id",
      "description",
      "location_option_id",
      "planned_cents",
      "status",
      "supplier_id",
      "wedding_id",
    ],
    update: ["agreed_cents", "deleted_at", "description", "planned_cents", "status", "supplier_id"],
    patch: { description: "Hacked" },
  },
  payments: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: ["amount_cents", "due_date", "item_id", "kind", "paid", "paid_on", "wedding_id"],
    update: ["amount_cents", "deleted_at", "due_date", "kind", "paid", "paid_on"],
    patch: { kind: "other" },
  },
  notification_preferences: {
    tenancy: "own",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: ["digest_enabled", "reminders_enabled", "user_id", "wedding_id"],
    update: ["digest_enabled", "reminders_enabled"],
    patch: { digest_enabled: false },
  },
  guest_groups: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: "soft_deleted",
    insert: ["name", "wedding_id"],
    update: ["deleted_at", "name", "rsvp_mode"],
    patch: { name: "Hacked" },
  },
  guest_tables: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: "soft_deleted",
    insert: ["capacity", "name", "pos_x", "pos_y", "shape", "wedding_id"],
    // M2: `seat_witnesses` is granted; `spouses` is not (a forged INSERT/UPDATE of it is a 42501).
    update: ["capacity", "deleted_at", "name", "pos_x", "pos_y", "seat_witnesses", "shape"],
    patch: { name: "Hacked" },
  },
  guests: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: "soft_deleted",
    insert: [
      "category",
      "email",
      "first_name",
      "group_id",
      "last_name",
      "notes",
      "phone",
      "side",
      "table_id",
      "wedding_id",
      "witness", // M2; `spouse` is not granted
    ],
    update: [
      "category",
      "deleted_at",
      "email",
      "first_name",
      "group_id",
      "last_name",
      "notes",
      "phone",
      "seat",
      "side",
      "table_id",
      "witness",
    ],
    patch: { first_name: "Hacked" },
  },
  // FEAT-2026-004: SELECT-only (every write goes through the RPCs); token_hash is never readable.
  rsvp_links: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    hidden: ["token_hash"],
    insert: [],
    update: [],
    delete: false,
  },
  rsvp_link_people: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  rsvp_responses: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  rsvp_settings: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  // FEAT-2026-006: the number of people for the location estimate (no delete; pk = wedding_id).
  location_estimates: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: ["manual_adults", "manual_children", "manual_infants", "source", "wedding_id"],
    update: ["manual_adults", "manual_children", "manual_infants", "source"],
    patch: { source: "manual" },
  },
  // FEAT-2026-009: wishlist and received gifts (direct writes by column grant; no delete, D11).
  gift_items: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: [
      "amount_cents",
      "kind",
      "name",
      "notes",
      "promised",
      "promised_by",
      "url",
      "wedding_id",
    ],
    update: [
      "amount_cents",
      "deleted_at",
      "kind",
      "name",
      "notes",
      "promised",
      "promised_by",
      "url",
    ],
    patch: { name: "Hacked" },
  },
  gifts_received: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: [
      "amount_cents",
      "giver",
      "item_id",
      "notes",
      "received_on",
      "thanked_on",
      "what",
      "wedding_id",
    ],
    update: [
      "amount_cents",
      "deleted_at",
      "giver",
      "item_id",
      "notes",
      "received_on",
      "thanked_on",
      "what",
    ],
    patch: { giver: "Hacked" },
  },
  // FEAT-2026-013 (T1, migration A): costs beyond the location (direct writes by column grant; no
  // delete, soft delete via `deleted_at`). Area `budget`, so `select` is the budget/read policy.
  // The column lists follow plan.md "Soluzione" and must be confirmed against the migration's grants.
  other_costs: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: [
      "amount_cents",
      "category_id",
      "child_amount_cents",
      "included",
      "kind",
      "name",
      "quantity",
      "wedding_id",
    ],
    update: [
      "amount_cents",
      "category_id",
      "child_amount_cents",
      "deleted_at",
      "included",
      "kind",
      "name",
      "quantity",
    ],
    patch: { name: "Hacked" },
  },
  // FEAT-2026-015 (T1): operators of the estimated costs (area budget; no delete; only the role is editable).
  other_cost_operators: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: ["other_cost_id", "role", "wedding_id"],
    update: ["deleted_at", "role"],
    patch: { role: "Hacked" },
  },
  // FEAT-2026-016 (T8a, written by QA from brief + ADR-0008): switch of the gift list and the guests' choices.
  // SELECT-only for the couple; every write goes through RPCs (no column grant, no delete).
  gift_settings: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: [],
    update: [],
  },
  gift_reservations: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: [],
    update: [],
  },
  // FEAT-2026-020 (T4, written by QA from brief "Utenti e permessi"/AC15 and ADR-0009): the editable e-mail texts.
  // Partner area; direct writes by column grant (the three texts; kind and wedding_id on insert only); NO delete
  // (restoring the defaults empties the fields).
  email_texts: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: ["body", "greeting", "kind", "subject", "wedding_id"],
    update: ["body", "greeting", "subject"],
    patch: { subject: "Hacked" },
  },
  // FEAT-2026-026 (E1, ADR-0010): the e-mail service chosen in the app. SELECT-only (writes through RPCs);
  // the encrypted password/key is readable by nobody (only email_service_read, secret key).
  email_services: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    hidden: ["secret_box"],
    insert: [],
    update: [],
    delete: false,
  },
  // FEAT-2026-026 (T1, ADR-0011): invitations of a group, who is in them, the order of the names. SELECT-only
  // (written by rsvp_set_split / rsvp_set_name_order); the secret key has NO privilege on them (see loadCatalog).
  rsvp_splits: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  rsvp_split_people: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  rsvp_name_order: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  // FEAT-2026-026 (T2): the choices and the texts of the invitations, as above (invite_settings_save, invite_text_save)
  invite_settings: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  invite_texts: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  // FEAT-2026-026 (T16): the archive of the invitations sent, as above (invite_mark_sent, invite_unmark_sent)
  sent_invites: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  sent_invite_people: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  // FEAT-2026-028: the archive of the save the date, as above (save_the_date_mark_sent, save_the_date_unmark_sent)
  sent_save_the_dates: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  // FEAT-2026-034: suppliers and their contacts (area budget; no delete: only delete_supplier).
  suppliers: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: [
      "contact_name",
      "email",
      "name",
      "notes",
      "phone",
      "request_key",
      "site",
      "wedding_id",
    ],
    update: ["contact_name", "email", "name", "notes", "phone", "site"],
    patch: { name: "Hacked" },
  },
  // FEAT-2026-037: the programme of the day (area guests; soft delete only) and its switch (programme_set_visible).
  // The secret key has NO privilege on either (see loadCatalog).
  programme_moments: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: ["audience", "note", "place", "starts_at", "title", "wedding_id"],
    update: ["audience", "deleted_at", "note", "place", "starts_at", "title"],
    patch: { title: "Hacked" },
  },
  programme_settings: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    delete: false,
    insert: [],
    update: [],
  },
  // FEAT-2026-039: the wedding page (area guests), written by RPCs only. The bytes of the photos are never
  // selectable and the secret key has NO privilege on either table.
  wedding_page_parts: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
  wedding_page_images: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    hidden: ["large", "small"],
    insert: [],
    update: [],
    delete: false,
  },
  // FEAT-2026-039 (ADR-0022): phone alerts. The keys are for the secret key's functions only; of a device its owner
  // reads a few columns, never the address or the browser's keys. Written by RPCs only.
  push_keys: {
    tenancy: "service",
    key: "wedding_id",
    select: false,
    insert: [],
    update: [],
    delete: false,
  },
  push_devices: {
    tenancy: "own",
    key: "wedding_id",
    select: true,
    hidden: [
      "endpoint",
      "p256dh",
      "auth",
      "unseen",
      "pending",
      "claim",
      "sent_day",
      "sent_count",
      "tests",
    ],
    insert: [],
    update: [],
    delete: false,
  },
  // FEAT-2026-035: guest photos (area guests). SELECT-only, by column: no hash, box, upload address or device. The
  // secret key has no privilege on these tables (RPCs only).
  photo_settings: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    hidden: ["qr_hash", "trial_hash"],
    insert: [],
    update: [],
    delete: false,
  },
  photo_services: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    hidden: ["account_key", "pending_box", "secret_box"],
    insert: [],
    update: [],
    delete: false,
  },
  photo_uploaders: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    hidden: ["device_hash", "ip_key", "seen_at"],
    insert: [],
    update: [],
    delete: false,
  },
  photos: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    hidden: [
      "upload_ref",
      "address_id",
      "ip_key",
      "m_tries",
      "received_at",
      "relay_bytes",
      "s_tries",
    ],
    insert: [],
    update: [],
    delete: false,
  },
  photo_events: {
    tenancy: "wedding",
    key: "wedding_id",
    select: true,
    insert: [],
    update: [],
    delete: false,
  },
};

/**
 * 'user'    = EXECUTE for `authenticated` (plan 3.1 allowlist; `has_permission` and `move_budget_items`
 *             were added and accepted in the T2/T9 reviews).
 * 'service' = the secret key only.
 */
export const FUNCTIONS: Record<string, "user" | "service"> = {
  create_wedding: "user",
  complete_onboarding: "user",
  accept_pending_invitation: "user",
  create_invitation: "user",
  rotate_invitation: "user",
  revoke_invitation: "user",
  upsert_partner_b: "user",
  update_partner_email: "user",
  sync_my_email: "user",
  authorize_account_op: "user",
  choose_option: "user",
  reopen_decision: "user",
  add_decision_note: "user",
  set_reference_scenario: "user",
  acknowledge_task_review: "user",
  insert_template_tasks: "user",
  record_seen: "user",
  dismiss_welcome: "user",
  last_heartbeat: "user",
  has_permission: "user",
  move_budget_items: "user",
  create_guest_family: "user",
  guests_bulk: "user",
  guests_bulk_undo: "user",
  guests_set_seat: "user",
  guests_restore_seats: "user",
  set_seat_witnesses: "user", // FEAT-2026-010 M2
  guests_accept_seats: "user", // FEAT-2026-038: the couple's session only (SESSION_ONLY)
  guests_undo_accept_seats: "user", // FEAT-2026-038: as above
  rsvp_status: "user",
  rsvp_create_links: "user",
  rsvp_rotate_link: "user",
  rsvp_revoke_link: "user",
  rsvp_mark_shared: "user",
  rsvp_unmark_shared: "user",
  rsvp_link_matches: "user",
  rsvp_set_response: "user",
  rsvp_mark_presence: "user",
  rsvp_restore_responses: "user",
  rsvp_set_deadline: "user",
  rsvp_dismiss_date_notice: "user",
  location_estimate_counts: "user",
  location_operator_count: "user", // FEAT-2026-015
  location_cost_items_level: "user", // FEAT-2026-017
  create_other_cost_with_operators: "user", // FEAT-2026-015
  gifts_set_visible: "user", // FEAT-2026-016
  gift_reservations_list: "user", // FEAT-2026-016
  gift_reservation_remove: "user", // FEAT-2026-016
  gift_reservation_restore: "user", // FEAT-2026-016
  rsvp_gift_choose: "service", // FEAT-2026-016: service_role only, never authenticated
  recovery_take: "service", // FEAT-2026-020 (ADR-0009): recovery limiter, secret key only
  email_service_save: "service", // FEAT-2026-026 (ADR-0010): secret key only, the server checks code and test first
  email_service_test_take: "service", // FEAT-2026-026: test-mail limiter, secret key only
  email_service_activate: "user", // FEAT-2026-026
  email_service_clear: "user", // FEAT-2026-026
  email_service_read: "service", // FEAT-2026-026: the only door to secret_box, secret key only
  email_service_report: "service", // FEAT-2026-026: marks a refused access, secret key only
  rsvp_set_split: "user", // FEAT-2026-026: the couple's session only, not even the secret key (SESSION_ONLY)
  rsvp_set_name_order: "user", // FEAT-2026-026: as above
  invite_settings_save: "user", // FEAT-2026-026: as above
  invite_text_save: "user", // FEAT-2026-026: as above
  rsvp_open_invite: "user", // FEAT-2026-026: as above
  invite_prepare: "user", // FEAT-2026-026 (T16): as above
  invite_mark_sent: "user", // FEAT-2026-026 (T16): as above
  invite_unmark_sent: "user", // FEAT-2026-026 (T16): as above
  invite_sent_list: "user", // FEAT-2026-026 (T16): as above
  invite_sent_latest: "user", // FEAT-2026-026 (T16): as above
  invite_email_claim: "user", // FEAT-2026-026 (T25): as above
  invite_email_settle: "user", // FEAT-2026-026 (T25): as above
  invite_email_usage: "user", // FEAT-2026-026 (SEC4-4): as above
  save_the_date_mark_sent: "user", // FEAT-2026-028: as above
  save_the_date_unmark_sent: "user", // FEAT-2026-028: as above
  save_supplier: "user", // FEAT-2026-034: the couple's session only (SESSION_ONLY)
  delete_supplier: "user", // FEAT-2026-034: as above
  restore_supplier: "user", // FEAT-2026-034: as above
  auto_done_tasks: "user", // FEAT-2026-036: the couple's session and the secret key (daily job)
  programme_set_visible: "user", // FEAT-2026-037: as above (SESSION_ONLY)
  rsvp_programme: "service", // FEAT-2026-037: the guests' programme, secret key only
  // FEAT-2026-035: the couple's session only (SESSION_ONLY)
  photo_settings_save: "user",
  photo_qr_set: "user",
  photo_trial_set: "user",
  photo_service_pause: "user",
  photo_service_disconnect: "user",
  photos_delete: "user",
  photos_delete_all: "user",
  photo_uploader_rename: "user",
  photo_uploader_block: "user",
  photo_overview: "user",
  photos_hide: "user",
  photos_show: "user",
  photo_traffic_month: "user",
  // FEAT-2026-035: the server's surface, secret key only
  photo_gallery: "service",
  photo_gallery_take: "service",
  photo_gallery_give_back: "service",
  photo_play: "service",
  photo_report: "service",
  photo_tidy: "service",
  photo_identify_guest: "service",
  photo_card: "service",
  photo_gate: "service",
  photo_page: "service",
  photo_identify: "service",
  photo_upload_start: "service",
  photo_upload_opened: "service",
  photo_upload_read: "service",
  photo_upload_seen: "service",
  photo_upload_moved: "service",
  photo_upload_finished: "service",
  photo_upload_previews: "service",
  photo_delete_own: "service",
  photo_file_read: "service",
  photo_deleted: "service",
  photo_service_read: "service",
  photo_service_save: "service",
  photo_service_report: "service",
  photo_service_space: "service",
  photo_traffic_take: "service",
  photo_hit: "service",
  photo_guest_take: "service",
  photo_service_trouble: "service",
  photo_sweep: "service",
  wedding_page_save: "user", // FEAT-2026-039: the couple's session only (SESSION_ONLY)
  wedding_page_show: "user",
  wedding_page_image_save: "user",
  wedding_page_image_remove: "user",
  wedding_page_image_read: "user",
  map_take: "user",
  place_confirmed: "user", // FEAT-2026-039: computed column of the couple's read
  rsvp_info: "service", // FEAT-2026-039: what the guests read, secret key only
  rsvp_info_image: "service",
  test_page: "service", // FEAT-2026-039: what the test page reads, secret key only
  test_page_image: "service",
  push_device_save: "user", // FEAT-2026-039: phone alerts, the signed-in partner's own devices
  push_device_names: "user",
  push_device_remove: "user",
  push_seen: "user",
  push_key_save: "service", // FEAT-2026-039 (ADR-0022): the server's side, secret key only
  push_note: "service",
  push_take: "service",
  push_done: "service",
  push_test_take: "service",
  rsvp_gate: "service",
  rsvp_page: "service",
  rsvp_submit: "service",
  record_heartbeat: "service",
  login_gate: "service",
  login_record: "service",
  auth_user_id_by_email: "service",
  invitation_by_token: "service",
  sync_timeline: "service",
  job_claim_notification: "service",
  job_fail_notification: "service",
  job_mark_notification_sent: "service",
  job_quota_status: "service",
  job_recipients: "service",
  job_sent_item_keys: "service",
  job_unsubscribe: "service",
};

/** Functions the secret key must NOT execute (FEAT-2026-026: M1-M4 give `service_role` nothing new). */
export const SESSION_ONLY: ReadonlySet<string> = new Set([
  "push_device_save",
  "push_device_names",
  "push_device_remove",
  "push_seen",
  "guests_accept_seats",
  "guests_undo_accept_seats",
  "rsvp_set_split",
  "rsvp_set_name_order",
  "invite_settings_save",
  "invite_text_save",
  "rsvp_open_invite",
  "invite_prepare",
  "invite_mark_sent",
  "invite_unmark_sent",
  "invite_sent_list",
  "invite_sent_latest",
  "invite_email_claim",
  "invite_email_settle",
  "invite_email_usage",
  "save_the_date_mark_sent",
  "save_the_date_unmark_sent",
  "save_supplier",
  "delete_supplier",
  "restore_supplier",
  "programme_set_visible",
  "wedding_page_save",
  "wedding_page_show",
  "wedding_page_image_save",
  "wedding_page_image_remove",
  "wedding_page_image_read",
  "map_take",
  "place_confirmed",
  "photo_settings_save",
  "photo_qr_set",
  "photo_trial_set",
  "photo_service_pause",
  "photo_service_disconnect",
  "photos_delete",
  "photos_delete_all",
  "photo_uploader_rename",
  "photo_uploader_block",
  "photo_overview",
  "photos_hide",
  "photos_show",
  "photo_traffic_month",
]);

type OpenApiProperty = { format?: string; type?: string; items?: { type?: string } };
type OpenApi = {
  paths: Record<
    string,
    {
      post?: {
        parameters?: {
          in?: string;
          schema?: { properties?: Record<string, OpenApiProperty>; required?: string[] };
        }[];
      };
    }
  >;
  definitions?: Record<string, { properties?: Record<string, unknown> }>;
};

export type Catalog = {
  tables: string[];
  functions: string[];
  columns: Record<string, string[]>;
  /** Required arguments (with a dummy value each) per function, from the OpenAPI body schema. */
  args: Record<string, Record<string, unknown>>;
  raw: OpenApi;
};

/** OpenAPI document as seen by `key` (publishable/secret key as apikey, optional user JWT). */
export async function fetchOpenApi(apikey: string, jwt?: string): Promise<OpenApi> {
  const { url } = stackEnv();
  const response = await fetch(`${url}/rest/v1/`, {
    headers: { apikey, ...(jwt ? { authorization: `Bearer ${jwt}` } : {}) },
  });
  if (!response.ok) throw new Error(`OpenAPI request failed: ${response.status}`);
  return (await response.json()) as OpenApi;
}

function dummyValue(property: OpenApiProperty): unknown {
  switch (property.format) {
    case "uuid":
      return randomUUID();
    case "bytea":
      return `\\x${"00".repeat(32)}`;
    case "int32":
    case "int64":
    case "integer":
    case "bigint":
      return 1;
    case "boolean":
      return true;
    case "date":
      return "2030-01-01";
    case "timestamp with time zone":
      return new Date().toISOString();
    case "jsonb":
    case "json":
      return [];
    case "text[]":
      return [];
    default:
      return property.type === "array" ? [] : "probe";
  }
}

export function catalogFromOpenApi(raw: OpenApi): Catalog {
  const tables: string[] = [];
  const functions: string[] = [];
  const args: Catalog["args"] = {};
  for (const [path, item] of Object.entries(raw.paths)) {
    if (path === "/") continue;
    if (path.startsWith("/rpc/")) {
      const name = path.slice(5);
      functions.push(name);
      const schema = item.post?.parameters?.find((p) => p.in === "body")?.schema;
      args[name] = Object.fromEntries(
        (schema?.required ?? []).map((arg) => [arg, dummyValue(schema?.properties?.[arg] ?? {})]),
      );
    } else {
      tables.push(path.slice(1));
    }
  }
  const columns = Object.fromEntries(
    Object.entries(raw.definitions ?? {}).map(([name, def]) => [
      name,
      Object.keys(def.properties ?? {}),
    ]),
  );
  return { tables: tables.sort(), functions: functions.sort(), columns, args, raw };
}

/**
 * Catalog of `public`: what the secret key sees PLUS what a signed-in user sees. PostgREST hides what the
 * caller has no privilege on, and since FEAT-2026-026 the secret key has none on some objects: the union still
 * holds everything any API role can reach, so a new table or function cannot escape the matrix.
 */
export async function loadCatalog(): Promise<Catalog> {
  const { secretKey, publishableKey } = stackEnv();
  const session = (await (await signInAs(await createUser())).auth.getSession()).data.session!;
  const [service, user] = await Promise.all([
    fetchOpenApi(secretKey),
    fetchOpenApi(publishableKey, session.access_token),
  ]);
  return catalogFromOpenApi({
    paths: { ...user.paths, ...service.paths },
    definitions: { ...user.definitions, ...service.definitions },
  });
}

/** supabase-js cannot type a table name known only at runtime: this is the narrow loose shape. */
export type LooseResult = {
  data: unknown;
  error: { code?: string; message: string } | null;
  status: number;
};
export type LooseBuilder = PromiseLike<LooseResult> & {
  select: (columns?: string) => LooseBuilder;
  eq: (column: string, value: unknown) => LooseBuilder;
  neq: (column: string, value: unknown) => LooseBuilder;
  limit: (n: number) => LooseBuilder;
  maybeSingle: () => LooseBuilder;
};
export type LooseClient = {
  from: (table: string) => LooseBuilder & {
    insert: (row: unknown) => LooseBuilder;
    update: (patch: unknown) => LooseBuilder;
    delete: () => LooseBuilder;
  };
  rpc: (fn: string, args?: unknown) => PromiseLike<LooseResult>;
  schema: (name: string) => LooseClient;
};

export const loose = (client: unknown): LooseClient => client as LooseClient;

export const rows = (result: LooseResult): Record<string, unknown>[] =>
  (result.data as Record<string, unknown>[] | null) ?? [];
