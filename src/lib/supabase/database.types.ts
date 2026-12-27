
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "account_events": {
                  Row: {
                    "actor_id": string,"at": string,"id": number,"kind": string,"target_user_id": string | null,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"at"?: string,"id"?: never,"kind": string,"target_user_id"?: string | null,"wedding_id": string
                  }
                  Update: {
                    "actor_id"?: string,"at"?: string,"id"?: never,"kind"?: string,"target_user_id"?: string | null,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "account_events_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "actor_id": string | null,"at": string,"id": number,"new_data": Json | null,"old_data": Json | null,"op": string,"row_id": string | null,"table_name": string,"wedding_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"at"?: string,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"op": string,"row_id"?: string | null,"table_name": string,"wedding_id"?: string | null
                  }
                  Update: {
                    "actor_id"?: string | null,"at"?: string,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"op"?: string,"row_id"?: string | null,"table_name"?: string,"wedding_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"budget_categories": {
                  Row: {
                    "assigned_cents": number | null,"created_at": string,"created_by": string | null,"default_key": string | null,"deleted_at": string | null,"id": string,"name": string,"sort_order": number,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_cents"?: number | null,"created_at"?: string,"created_by"?: string | null,"default_key"?: string | null,"deleted_at"?: string | null,"id"?: string,"name": string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "assigned_cents"?: number | null,"created_at"?: string,"created_by"?: string | null,"default_key"?: string | null,"deleted_at"?: string | null,"id"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_categories_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"budget_items": {
                  Row: {
                    "agreed_cents": number | null,"category_id": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"description": string,"id": string,"location_option_id": string | null,"other_cost_id": string | null,"planned_cents": number,"status": string,"supplier_id": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agreed_cents"?: number | null,"category_id": string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description": string,"id"?: string,"location_option_id"?: string | null,"other_cost_id"?: string | null,"planned_cents"?: number,"status"?: string,"supplier_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "agreed_cents"?: number | null,"category_id"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string,"id"?: string,"location_option_id"?: string | null,"other_cost_id"?: string | null,"planned_cents"?: number,"status"?: string,"supplier_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_items_category_id_wedding_id_fkey"
      columns: ["category_id","wedding_id"]
isOneToOne: false
      referencedRelation: "budget_categories"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "budget_items_cost_fk"
      columns: ["other_cost_id","wedding_id"]
isOneToOne: false
      referencedRelation: "other_costs"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "budget_items_location_fk"
      columns: ["location_option_id","wedding_id"]
isOneToOne: false
      referencedRelation: "decision_options"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "budget_items_supplier_fk"
      columns: ["supplier_id","wedding_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "budget_items_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"budget_versions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"reason": string | null,"total_cents": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"reason"?: string | null,"total_cents": number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"reason"?: string | null,"total_cents"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_versions_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"date_scenarios": {
                  Row: {
                    "created_at": string,"created_by": string | null,"date_from": string,"date_to": string | null,"id": string,"kind": string,"location_option_id": string | null,"option_id": string,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"date_from": string,"date_to"?: string | null,"id"?: string,"kind": string,"location_option_id"?: string | null,"option_id": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"date_from"?: string,"date_to"?: string | null,"id"?: string,"kind"?: string,"location_option_id"?: string | null,"option_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "date_scenarios_location_option_id_wedding_id_fkey"
      columns: ["location_option_id","wedding_id"]
isOneToOne: false
      referencedRelation: "decision_options"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "date_scenarios_option_id_wedding_id_fkey"
      columns: ["option_id","wedding_id"]
isOneToOne: false
      referencedRelation: "decision_options"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "date_scenarios_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"decision_events": {
                  Row: {
                    "actor_id": string | null,"at": string,"decision_id": string,"id": number,"kind": string,"option_id": string | null,"payload": NonNullable<Json>,"reason": string | null,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"at"?: string,"decision_id": string,"id"?: never,"kind": string,"option_id"?: string | null,"payload"?: NonNullable<Json>,"reason"?: string | null,"wedding_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"at"?: string,"decision_id"?: string,"id"?: never,"kind"?: string,"option_id"?: string | null,"payload"?: NonNullable<Json>,"reason"?: string | null,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "decision_events_decision_id_wedding_id_fkey"
      columns: ["decision_id","wedding_id"]
isOneToOne: false
      referencedRelation: "decisions"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "decision_events_option_id_wedding_id_fkey"
      columns: ["option_id","wedding_id"]
isOneToOne: false
      referencedRelation: "decision_options"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "decision_events_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"decision_options": {
                  Row: {
                    "comune": string | null,"cons": (string)[],"cost_cents": number | null,"cost_items": NonNullable<Json>,"cost_items_writer": number,"created_at": string,"created_by": string | null,"decision_id": string,"deleted_at": string | null,"deleted_by": string | null,"id": string,"link": string | null,"notes": string | null,"operator_price_cents": number | null,"party_price_adult_cents": number | null,"party_price_child_cents": number | null,"party_price_infant_cents": number | null,"price_adult_cents": number | null,"price_child_cents": number | null,"price_infant_cents": number | null,"pros": (string)[],"status": string,"title": string,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comune"?: string | null,"cons"?: (string)[],"cost_cents"?: number | null,"cost_items"?: NonNullable<Json>,"cost_items_writer"?: number,"created_at"?: string,"created_by"?: string | null,"decision_id": string,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"link"?: string | null,"notes"?: string | null,"operator_price_cents"?: number | null,"party_price_adult_cents"?: number | null,"party_price_child_cents"?: number | null,"party_price_infant_cents"?: number | null,"price_adult_cents"?: number | null,"price_child_cents"?: number | null,"price_infant_cents"?: number | null,"pros"?: (string)[],"status"?: string,"title": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "comune"?: string | null,"cons"?: (string)[],"cost_cents"?: number | null,"cost_items"?: NonNullable<Json>,"cost_items_writer"?: number,"created_at"?: string,"created_by"?: string | null,"decision_id"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"link"?: string | null,"notes"?: string | null,"operator_price_cents"?: number | null,"party_price_adult_cents"?: number | null,"party_price_child_cents"?: number | null,"party_price_infant_cents"?: number | null,"price_adult_cents"?: number | null,"price_child_cents"?: number | null,"price_infant_cents"?: number | null,"pros"?: (string)[],"status"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "decision_options_decision_id_wedding_id_fkey"
      columns: ["decision_id","wedding_id"]
isOneToOne: false
      referencedRelation: "decisions"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "decision_options_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"decisions": {
                  Row: {
                    "chosen_at": string | null,"chosen_by": string | null,"chosen_option_id": string | null,"created_at": string,"created_by": string | null,"id": string,"key": string,"question": string,"status": string,"type": string,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chosen_at"?: string | null,"chosen_by"?: string | null,"chosen_option_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"key": string,"question": string,"status"?: string,"type": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "chosen_at"?: string | null,"chosen_by"?: string | null,"chosen_option_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"key"?: string,"question"?: string,"status"?: string,"type"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "decisions_chosen_option_fk"
      columns: ["chosen_option_id","wedding_id"]
isOneToOne: false
      referencedRelation: "decision_options"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "decisions_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"email_services": {
                  Row: {
                    "address": string | null,"created_at": string,"created_by": string | null,"failed_at": string | null,"failed_code": string | null,"guest_daily_cap": number | null,"id": string,"is_active": boolean,"reply_to": string | null,"secret_box": string | null,"secret_saved_at": string | null,"secret_saved_by": string | null,"sender_name": string | null,"service": string,"tested_at": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"created_by"?: string | null,"failed_at"?: string | null,"failed_code"?: string | null,"guest_daily_cap"?: number | null,"id"?: string,"is_active"?: boolean,"reply_to"?: string | null,"secret_box"?: string | null,"secret_saved_at"?: string | null,"secret_saved_by"?: string | null,"sender_name"?: string | null,"service": string,"tested_at"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"created_by"?: string | null,"failed_at"?: string | null,"failed_code"?: string | null,"guest_daily_cap"?: number | null,"id"?: string,"is_active"?: boolean,"reply_to"?: string | null,"secret_box"?: string | null,"secret_saved_at"?: string | null,"secret_saved_by"?: string | null,"sender_name"?: string | null,"service"?: string,"tested_at"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_services_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"email_texts": {
                  Row: {
                    "body": string | null,"created_at": string,"created_by": string | null,"greeting": string | null,"id": string,"kind": string,"subject": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"created_by"?: string | null,"greeting"?: string | null,"id"?: string,"kind": string,"subject"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"created_by"?: string | null,"greeting"?: string | null,"id"?: string,"kind"?: string,"subject"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_texts_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"gift_items": {
                  Row: {
                    "amount_cents": number | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"kind": string,"name": string,"notes": string | null,"promised": boolean,"promised_by": string | null,"updated_at": string,"updated_by": string | null,"url": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"kind": string,"name": string,"notes"?: string | null,"promised"?: boolean,"promised_by"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"url"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "amount_cents"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"kind"?: string,"name"?: string,"notes"?: string | null,"promised"?: boolean,"promised_by"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"url"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gift_items_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"gift_reservations": {
                  Row: {
                    "created_at": string,"created_by": string | null,"group_id": string | null,"guest_id": string | null,"id": string,"item_id": string,"kind": string,"split_id": string | null,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"group_id"?: string | null,"guest_id"?: string | null,"id"?: string,"item_id": string,"kind": string,"split_id"?: string | null,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"group_id"?: string | null,"guest_id"?: string | null,"id"?: string,"item_id"?: string,"kind"?: string,"split_id"?: string | null,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gift_reservations_group_id_wedding_id_fkey"
      columns: ["group_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guest_groups"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "gift_reservations_guest_id_wedding_id_fkey"
      columns: ["guest_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guests"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "gift_reservations_item_id_wedding_id_kind_fkey"
      columns: ["item_id","wedding_id","kind"]
isOneToOne: false
      referencedRelation: "gift_items"
      referencedColumns: ["id","wedding_id","kind"]
    },{
      foreignKeyName: "gift_reservations_split_id_fkey"
      columns: ["split_id","wedding_id"]
isOneToOne: false
      referencedRelation: "rsvp_splits"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "gift_reservations_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"gift_settings": {
                  Row: {
                    "created_at": string,"created_by": string | null,"updated_at": string,"updated_by": string | null,"version": number,"visible": boolean,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"visible"?: boolean,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"visible"?: boolean,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gift_settings_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: true
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"gifts_received": {
                  Row: {
                    "amount_cents": number | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"giver": string,"id": string,"item_id": string | null,"notes": string | null,"received_on": string,"thanked_on": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string,"what": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"giver": string,"id"?: string,"item_id"?: string | null,"notes"?: string | null,"received_on": string,"thanked_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string,"what"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"giver"?: string,"id"?: string,"item_id"?: string | null,"notes"?: string | null,"received_on"?: string,"thanked_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string,"what"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "gifts_received_item_id_wedding_id_fkey"
      columns: ["item_id","wedding_id"]
isOneToOne: false
      referencedRelation: "gift_items"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "gifts_received_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"guest_groups": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"name": string,"rsvp_mode": string,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"name": string,"rsvp_mode"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"name"?: string,"rsvp_mode"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "guest_groups_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"guest_tables": {
                  Row: {
                    "capacity": number | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"name": string,"pos_x": number | null,"pos_y": number | null,"seat_witnesses": boolean,"shape": string,"spouses": boolean,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "capacity"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"name": string,"pos_x"?: number | null,"pos_y"?: number | null,"seat_witnesses"?: boolean,"shape"?: string,"spouses"?: boolean,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "capacity"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"name"?: string,"pos_x"?: number | null,"pos_y"?: number | null,"seat_witnesses"?: boolean,"shape"?: string,"spouses"?: boolean,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "guest_tables_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"guests": {
                  Row: {
                    "category": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"email": string | null,"first_name": string,"group_id": string | null,"id": string,"last_name": string | null,"notes": string | null,"party_only": boolean,"phone": string | null,"seat": number | null,"side": string | null,"spouse": string | null,"table_id": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string,"witness": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"email"?: string | null,"first_name": string,"group_id"?: string | null,"id"?: string,"last_name"?: string | null,"notes"?: string | null,"party_only"?: boolean,"phone"?: string | null,"seat"?: number | null,"side"?: string | null,"spouse"?: string | null,"table_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string,"witness"?: boolean
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"email"?: string | null,"first_name"?: string,"group_id"?: string | null,"id"?: string,"last_name"?: string | null,"notes"?: string | null,"party_only"?: boolean,"phone"?: string | null,"seat"?: number | null,"side"?: string | null,"spouse"?: string | null,"table_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string,"witness"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "guests_group_id_wedding_id_fkey"
      columns: ["group_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guest_groups"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "guests_table_id_wedding_id_fkey"
      columns: ["table_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guest_tables"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "guests_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"heartbeats": {
                  Row: {
                    "details": NonNullable<Json>,"id": number,"ran_at": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "details"?: NonNullable<Json>,"id"?: never,"ran_at"?: string,"source": string
                  }
                  Update: {
                    "details"?: NonNullable<Json>,"id"?: never,"ran_at"?: string,"source"?: string
                  }
                  Relationships: [
                    
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"created_by": string | null,"email": string,"expires_at": string | null,"id": string,"invitee_user_id": string | null,"last_sent_at": string | null,"method": string,"revoked_at": string | null,"send_count": number,"slot": string,"token_hash": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"email": string,"expires_at"?: string | null,"id"?: string,"invitee_user_id"?: string | null,"last_sent_at"?: string | null,"method": string,"revoked_at"?: string | null,"send_count"?: number,"slot"?: string,"token_hash"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string,"expires_at"?: string | null,"id"?: string,"invitee_user_id"?: string | null,"last_sent_at"?: string | null,"method"?: string,"revoked_at"?: string | null,"send_count"?: number,"slot"?: string,"token_hash"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"invite_settings": {
                  Row: {
                    "ceremony_time": string | null,"created_at": string,"created_by": string | null,"first_partner": number,"party_music": string | null,"party_palette": number,"party_style": string,"party_time": string | null,"save_the_date_music": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string,"wedding_music": string | null,"wedding_palette": number,"wedding_style": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ceremony_time"?: string | null,"created_at"?: string,"created_by"?: string | null,"first_partner": number,"party_music"?: string | null,"party_palette": number,"party_style": string,"party_time"?: string | null,"save_the_date_music"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string,"wedding_music"?: string | null,"wedding_palette": number,"wedding_style": string
                  }
                  Update: {
                    "ceremony_time"?: string | null,"created_at"?: string,"created_by"?: string | null,"first_partner"?: number,"party_music"?: string | null,"party_palette"?: number,"party_style"?: string,"party_time"?: string | null,"save_the_date_music"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string,"wedding_music"?: string | null,"wedding_palette"?: number,"wedding_style"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invite_settings_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: true
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"invite_texts": {
                  Row: {
                    "created_at": string,"created_by": string | null,"event": string,"field": string,"id": string,"updated_at": string,"updated_by": string | null,"value": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"event": string,"field": string,"id"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"event"?: string,"field"?: string,"id"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invite_texts_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"location_estimates": {
                  Row: {
                    "created_at": string,"created_by": string | null,"manual_adults": number | null,"manual_children": number | null,"manual_infants": number | null,"manual_party_adults": number | null,"manual_party_children": number | null,"manual_party_infants": number | null,"source": string,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"manual_adults"?: number | null,"manual_children"?: number | null,"manual_infants"?: number | null,"manual_party_adults"?: number | null,"manual_party_children"?: number | null,"manual_party_infants"?: number | null,"source": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"manual_adults"?: number | null,"manual_children"?: number | null,"manual_infants"?: number | null,"manual_party_adults"?: number | null,"manual_party_children"?: number | null,"manual_party_infants"?: number | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "location_estimates_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: true
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"partner_slot": string | null,"role": string,"user_id": string,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"partner_slot"?: string | null,"role": string,"user_id": string,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"partner_slot"?: string | null,"role"?: string,"user_id"?: string,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_log": {
                  Row: {
                    "attempts": number,"batch_key": string,"claimed_at": string | null,"created_at": string,"id": number,"item_keys": (string)[],"kind": string,"last_error": string | null,"sent_at": string | null,"status": string,"user_id": string,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"batch_key": string,"claimed_at"?: string | null,"created_at"?: string,"id"?: never,"item_keys"?: (string)[],"kind": string,"last_error"?: string | null,"sent_at"?: string | null,"status": string,"user_id": string,"wedding_id": string
                  }
                  Update: {
                    "attempts"?: number,"batch_key"?: string,"claimed_at"?: string | null,"created_at"?: string,"id"?: never,"item_keys"?: (string)[],"kind"?: string,"last_error"?: string | null,"sent_at"?: string | null,"status"?: string,"user_id"?: string,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_log_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_preferences": {
                  Row: {
                    "digest_enabled": boolean,"reminders_enabled": boolean,"updated_at": string,"user_id": string,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "digest_enabled"?: boolean,"reminders_enabled"?: boolean,"updated_at"?: string,"user_id": string,"wedding_id": string
                  }
                  Update: {
                    "digest_enabled"?: boolean,"reminders_enabled"?: boolean,"updated_at"?: string,"user_id"?: string,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_preferences_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"option_reactions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"option_id": string,"reaction": string,"updated_at": string,"updated_by": string | null,"user_id": string,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"option_id": string,"reaction": string,"updated_at"?: string,"updated_by"?: string | null,"user_id": string,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"option_id"?: string,"reaction"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "option_reactions_option_id_wedding_id_fkey"
      columns: ["option_id","wedding_id"]
isOneToOne: false
      referencedRelation: "decision_options"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "option_reactions_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"other_cost_operators": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"id": string,"other_cost_id": string,"role": string,"seq": number,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"other_cost_id": string,"role": string,"seq"?: never,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"other_cost_id"?: string,"role"?: string,"seq"?: never,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "other_cost_operators_other_cost_id_wedding_id_fkey"
      columns: ["other_cost_id","wedding_id"]
isOneToOne: false
      referencedRelation: "other_costs"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "other_cost_operators_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"other_costs": {
                  Row: {
                    "amount_cents": number,"category_id": string,"child_amount_cents": number | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"id": string,"included": boolean,"kind": string,"name": string,"quantity": number | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"category_id": string,"child_amount_cents"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"included"?: boolean,"kind": string,"name": string,"quantity"?: number | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"category_id"?: string,"child_amount_cents"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"included"?: boolean,"kind"?: string,"name"?: string,"quantity"?: number | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "other_costs_category_id_wedding_id_fkey"
      columns: ["category_id","wedding_id"]
isOneToOne: false
      referencedRelation: "budget_categories"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "other_costs_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_cents": number,"created_at": string,"created_by": string | null,"deleted_at": string | null,"due_date": string | null,"id": string,"item_id": string,"kind": string,"paid": boolean,"paid_on": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"due_date"?: string | null,"id"?: string,"item_id": string,"kind"?: string,"paid"?: boolean,"paid_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"due_date"?: string | null,"id"?: string,"item_id"?: string,"kind"?: string,"paid"?: boolean,"paid_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_item_id_wedding_id_fkey"
      columns: ["item_id","wedding_id"]
isOneToOne: false
      referencedRelation: "budget_items"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "payments_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"photo_events": {
                  Row: {
                    "actor_id": string | null,"at": string,"id": number,"kind": string,"n": number,"service_kind": string | null,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"at"?: string,"id"?: never,"kind": string,"n"?: number,"service_kind"?: string | null,"wedding_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"at"?: string,"id"?: never,"kind"?: string,"n"?: number,"service_kind"?: string | null,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "photo_events_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"photo_services": {
                  Row: {
                    "account_key": string | null,"check_code": string | null,"checked_at": string | null,"config": NonNullable<Json>,"created_at": string,"created_by": string | null,"failed_at": string | null,"failed_code": string | null,"id": string,"kind": string,"pending_at": string | null,"pending_box": string | null,"secret_box": string | null,"space_checked_at": string | null,"space_limit": number | null,"space_used": number | null,"state": string,"updated_at": string,"updated_by": string | null,"upload_way": string,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_key"?: string | null,"check_code"?: string | null,"checked_at"?: string | null,"config"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"failed_at"?: string | null,"failed_code"?: string | null,"id"?: string,"kind": string,"pending_at"?: string | null,"pending_box"?: string | null,"secret_box"?: string | null,"space_checked_at"?: string | null,"space_limit"?: number | null,"space_used"?: number | null,"state"?: string,"updated_at"?: string,"updated_by"?: string | null,"upload_way"?: string,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "account_key"?: string | null,"check_code"?: string | null,"checked_at"?: string | null,"config"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"failed_at"?: string | null,"failed_code"?: string | null,"id"?: string,"kind"?: string,"pending_at"?: string | null,"pending_box"?: string | null,"secret_box"?: string | null,"space_checked_at"?: string | null,"space_limit"?: number | null,"space_used"?: number | null,"state"?: string,"updated_at"?: string,"updated_by"?: string | null,"upload_way"?: string,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "photo_services_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"photo_settings": {
                  Row: {
                    "allow_videos": boolean,"created_at": string,"created_by": string | null,"drive_videos": boolean,"enabled": boolean,"gallery": boolean,"guests_until": string | null,"id": string,"max_guest_mb": number,"max_photo_mb": number,"max_total_mb": number | null,"max_video_mb": number,"qr_hash": string | null,"qr_id": string | null,"review_first": boolean,"stopped": boolean,"trial_hash": string | null,"trial_id": string | null,"trial_until": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_videos"?: boolean,"created_at"?: string,"created_by"?: string | null,"drive_videos"?: boolean,"enabled"?: boolean,"gallery"?: boolean,"guests_until"?: string | null,"id"?: string,"max_guest_mb"?: number,"max_photo_mb"?: number,"max_total_mb"?: number | null,"max_video_mb"?: number,"qr_hash"?: string | null,"qr_id"?: string | null,"review_first"?: boolean,"stopped"?: boolean,"trial_hash"?: string | null,"trial_id"?: string | null,"trial_until"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "allow_videos"?: boolean,"created_at"?: string,"created_by"?: string | null,"drive_videos"?: boolean,"enabled"?: boolean,"gallery"?: boolean,"guests_until"?: string | null,"id"?: string,"max_guest_mb"?: number,"max_photo_mb"?: number,"max_total_mb"?: number | null,"max_video_mb"?: number,"qr_hash"?: string | null,"qr_id"?: string | null,"review_first"?: boolean,"stopped"?: boolean,"trial_hash"?: string | null,"trial_id"?: string | null,"trial_until"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "photo_settings_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: true
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"photo_uploaders": {
                  Row: {
                    "blocked_at": string | null,"created_at": string,"device_hash": string | null,"guest_id": string | null,"id": string,"ip_key": string | null,"name": string | null,"notice_at": string | null,"seen_at": string,"trial": boolean,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_at"?: string | null,"created_at"?: string,"device_hash"?: string | null,"guest_id"?: string | null,"id"?: string,"ip_key"?: string | null,"name"?: string | null,"notice_at"?: string | null,"seen_at"?: string,"trial"?: boolean,"wedding_id": string
                  }
                  Update: {
                    "blocked_at"?: string | null,"created_at"?: string,"device_hash"?: string | null,"guest_id"?: string | null,"id"?: string,"ip_key"?: string | null,"name"?: string | null,"notice_at"?: string | null,"seen_at"?: string,"trial"?: boolean,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "photo_uploaders_guest_id_wedding_id_fkey"
      columns: ["guest_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guests"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "photo_uploaders_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"photos": {
                  Row: {
                    "address_id": string | null,"codec": string | null,"created_at": string,"declared_bytes": number,"duration_ms": number | null,"fingerprint": string,"finished_at": string | null,"height": number | null,"hidden_why": string | null,"id": string,"ip_key": string | null,"kind": string,"last_error": string | null,"m_bytes": number | null,"m_ref": string | null,"m_tries": number,"m_version": string | null,"mime": string,"real_bytes": number | null,"received_at": string | null,"relay_bytes": number,"remote_ref": string | null,"remote_version": string | null,"reported_at": string | null,"reports": number,"reserved_at": string,"s_bytes": number | null,"s_ref": string | null,"s_tries": number,"s_version": string | null,"seen_at": string,"seq": number,"service_id": string,"shown_at": string | null,"state": string,"to_decide": boolean,"trial": boolean,"tried_at": string | null,"upload_ref": string | null,"upload_way": string,"uploader_id": string,"wedding_id": string,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address_id"?: string | null,"codec"?: string | null,"created_at"?: string,"declared_bytes": number,"duration_ms"?: number | null,"fingerprint": string,"finished_at"?: string | null,"height"?: number | null,"hidden_why"?: string | null,"id"?: string,"ip_key"?: string | null,"kind": string,"last_error"?: string | null,"m_bytes"?: number | null,"m_ref"?: string | null,"m_tries"?: number,"m_version"?: string | null,"mime": string,"real_bytes"?: number | null,"received_at"?: string | null,"relay_bytes"?: number,"remote_ref"?: string | null,"remote_version"?: string | null,"reported_at"?: string | null,"reports"?: number,"reserved_at"?: string,"s_bytes"?: number | null,"s_ref"?: string | null,"s_tries"?: number,"s_version"?: string | null,"seen_at"?: string,"seq"?: never,"service_id": string,"shown_at"?: string | null,"state"?: string,"to_decide"?: never,"trial"?: boolean,"tried_at"?: string | null,"upload_ref"?: string | null,"upload_way"?: string,"uploader_id": string,"wedding_id": string,"width"?: number | null
                  }
                  Update: {
                    "address_id"?: string | null,"codec"?: string | null,"created_at"?: string,"declared_bytes"?: number,"duration_ms"?: number | null,"fingerprint"?: string,"finished_at"?: string | null,"height"?: number | null,"hidden_why"?: string | null,"id"?: string,"ip_key"?: string | null,"kind"?: string,"last_error"?: string | null,"m_bytes"?: number | null,"m_ref"?: string | null,"m_tries"?: number,"m_version"?: string | null,"mime"?: string,"real_bytes"?: number | null,"received_at"?: string | null,"relay_bytes"?: number,"remote_ref"?: string | null,"remote_version"?: string | null,"reported_at"?: string | null,"reports"?: number,"reserved_at"?: string,"s_bytes"?: number | null,"s_ref"?: string | null,"s_tries"?: number,"s_version"?: string | null,"seen_at"?: string,"seq"?: never,"service_id"?: string,"shown_at"?: string | null,"state"?: string,"to_decide"?: never,"trial"?: boolean,"tried_at"?: string | null,"upload_ref"?: string | null,"upload_way"?: string,"uploader_id"?: string,"wedding_id"?: string,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "photos_service_id_wedding_id_fkey"
      columns: ["service_id","wedding_id"]
isOneToOne: false
      referencedRelation: "photo_services"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "photos_uploader_id_wedding_id_fkey"
      columns: ["uploader_id","wedding_id"]
isOneToOne: false
      referencedRelation: "photo_uploaders"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "photos_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"programme_moments": {
                  Row: {
                    "audience": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"id": string,"note": string | null,"place": string | null,"starts_at": string,"title": string,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audience"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"note"?: string | null,"place"?: string | null,"starts_at": string,"title": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "audience"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"note"?: string | null,"place"?: string | null,"starts_at"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programme_moments_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"programme_settings": {
                  Row: {
                    "created_at": string,"created_by": string | null,"updated_at": string,"updated_by": string | null,"version": number,"visible": boolean,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"visible"?: boolean,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"visible"?: boolean,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programme_settings_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: true
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"push_devices": {
                  Row: {
                    "auth": string,"claim": string | null,"created_at": string,"endpoint": string,"id": string,"kind": string,"last_status": string | null,"p256dh": string,"pending": boolean,"sent_count": number,"sent_day": string | null,"show_names": boolean,"test_claim": string | null,"tests": (string)[],"unseen": (string)[],"user_id": string,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"claim"?: string | null,"created_at"?: string,"endpoint": string,"id"?: string,"kind": string,"last_status"?: string | null,"p256dh": string,"pending"?: boolean,"sent_count"?: number,"sent_day"?: string | null,"show_names"?: boolean,"test_claim"?: string | null,"tests"?: (string)[],"unseen"?: (string)[],"user_id": string,"wedding_id": string
                  }
                  Update: {
                    "auth"?: string,"claim"?: string | null,"created_at"?: string,"endpoint"?: string,"id"?: string,"kind"?: string,"last_status"?: string | null,"p256dh"?: string,"pending"?: boolean,"sent_count"?: number,"sent_day"?: string | null,"show_names"?: boolean,"test_claim"?: string | null,"tests"?: (string)[],"unseen"?: (string)[],"user_id"?: string,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_devices_wedding_id_user_id_fkey"
      columns: ["wedding_id","user_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["wedding_id","user_id"]
    }
                  ]
                },"push_keys": {
                  Row: {
                    "created_at": string,"public_key": string,"secret_box": string,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"public_key": string,"secret_box": string,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"public_key"?: string,"secret_box"?: string,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_keys_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: true
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"rsvp_link_people": {
                  Row: {
                    "guest_id": string,"link_id": string,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "guest_id": string,"link_id": string,"wedding_id": string
                  }
                  Update: {
                    "guest_id"?: string,"link_id"?: string,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rsvp_link_people_guest_id_wedding_id_fkey"
      columns: ["guest_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guests"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_link_people_link_id_wedding_id_fkey"
      columns: ["link_id","wedding_id"]
isOneToOne: false
      referencedRelation: "rsvp_links"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_link_people_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"rsvp_links": {
                  Row: {
                    "created_at": string,"created_by": string | null,"group_id": string | null,"guest_id": string | null,"id": string,"invite_at": string | null,"invite_marks": (string)[],"revoked_at": string | null,"revoked_by": string | null,"shared_at": string | null,"shared_by": string | null,"split_id": string | null,"token_hash": string,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"group_id"?: string | null,"guest_id"?: string | null,"id": string,"invite_at"?: string | null,"invite_marks"?: (string)[],"revoked_at"?: string | null,"revoked_by"?: string | null,"shared_at"?: string | null,"shared_by"?: string | null,"split_id"?: string | null,"token_hash": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"group_id"?: string | null,"guest_id"?: string | null,"id"?: string,"invite_at"?: string | null,"invite_marks"?: (string)[],"revoked_at"?: string | null,"revoked_by"?: string | null,"shared_at"?: string | null,"shared_by"?: string | null,"split_id"?: string | null,"token_hash"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rsvp_links_group_id_wedding_id_fkey"
      columns: ["group_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guest_groups"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_links_guest_id_wedding_id_fkey"
      columns: ["guest_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guests"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_links_split_id_fkey"
      columns: ["split_id","wedding_id"]
isOneToOne: false
      referencedRelation: "rsvp_splits"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_links_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"rsvp_name_order": {
                  Row: {
                    "guest_id": string,"position": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "guest_id": string,"position": number,"wedding_id": string
                  }
                  Update: {
                    "guest_id"?: string,"position"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rsvp_name_order_guest_id_wedding_id_fkey"
      columns: ["guest_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guests"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_name_order_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"rsvp_responses": {
                  Row: {
                    "answered_at": string,"created_at": string,"created_by": string | null,"diet": (string)[],"diet_note": string | null,"id": string,"source": string,"status": string,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at"?: string,"created_at"?: string,"created_by"?: string | null,"diet"?: (string)[],"diet_note"?: string | null,"id": string,"source"?: string,"status": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "answered_at"?: string,"created_at"?: string,"created_by"?: string | null,"diet"?: (string)[],"diet_note"?: string | null,"id"?: string,"source"?: string,"status"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rsvp_responses_id_wedding_id_fkey"
      columns: ["id","wedding_id"]
isOneToOne: false
      referencedRelation: "guests"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_responses_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"rsvp_settings": {
                  Row: {
                    "created_at": string,"created_by": string | null,"date_notice_dismissed_for": string | null,"deadline_version": number,"responses_until": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"date_notice_dismissed_for"?: string | null,"deadline_version"?: number,"responses_until"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"date_notice_dismissed_for"?: string | null,"deadline_version"?: number,"responses_until"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rsvp_settings_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: true
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"rsvp_split_people": {
                  Row: {
                    "guest_id": string,"split_id": string,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "guest_id": string,"split_id": string,"wedding_id": string
                  }
                  Update: {
                    "guest_id"?: string,"split_id"?: string,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rsvp_split_people_guest_id_wedding_id_fkey"
      columns: ["guest_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guests"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_split_people_split_id_wedding_id_fkey"
      columns: ["split_id","wedding_id"]
isOneToOne: false
      referencedRelation: "rsvp_splits"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_split_people_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"rsvp_splits": {
                  Row: {
                    "created_at": string,"created_by": string | null,"group_id": string,"id": string,"origin_guest_id": string | null,"removed_at": string | null,"removed_people": (string)[] | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"group_id": string,"id"?: string,"origin_guest_id"?: string | null,"removed_at"?: string | null,"removed_people"?: (string)[] | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"group_id"?: string,"id"?: string,"origin_guest_id"?: string | null,"removed_at"?: string | null,"removed_people"?: (string)[] | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rsvp_splits_group_id_wedding_id_fkey"
      columns: ["group_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guest_groups"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_splits_origin_guest_id_wedding_id_fkey"
      columns: ["origin_guest_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guests"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "rsvp_splits_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"sent_invite_people": {
                  Row: {
                    "address": string | null,"first_name": string | null,"guest_id": string | null,"id": string,"part": string,"position": number,"sent_id": string,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"first_name"?: string | null,"guest_id"?: string | null,"id"?: string,"part": string,"position": number,"sent_id": string,"wedding_id": string
                  }
                  Update: {
                    "address"?: string | null,"first_name"?: string | null,"guest_id"?: string | null,"id"?: string,"part"?: string,"position"?: number,"sent_id"?: string,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sent_invite_people_guest_id_wedding_id_fkey"
      columns: ["guest_id","wedding_id"]
isOneToOne: false
      referencedRelation: "guests"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "sent_invite_people_sent_id_wedding_id_fkey"
      columns: ["sent_id","wedding_id"]
isOneToOne: false
      referencedRelation: "sent_invites"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "sent_invite_people_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"sent_invites": {
                  Row: {
                    "channel": string,"claimed_at": string | null,"couple": (string)[],"date": string | null,"event": string,"id": string,"link_id": string | null,"mark": string,"message": string | null,"message_text": string | null,"palette": number,"phrase": string,"place": string | null,"prev_people": (string)[],"prev_shared_at": string | null,"prev_shared_by": string | null,"reason": string | null,"sent_at": string,"sent_by": string,"service": string | null,"status": string,"style": string,"subject": string | null,"time": string | null,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": string,"claimed_at"?: string | null,"couple": (string)[],"date"?: string | null,"event": string,"id"?: string,"link_id"?: string | null,"mark": string,"message"?: string | null,"message_text"?: string | null,"palette": number,"phrase": string,"place"?: string | null,"prev_people"?: (string)[],"prev_shared_at"?: string | null,"prev_shared_by"?: string | null,"reason"?: string | null,"sent_at"?: string,"sent_by": string,"service"?: string | null,"status"?: string,"style": string,"subject"?: string | null,"time"?: string | null,"wedding_id": string
                  }
                  Update: {
                    "channel"?: string,"claimed_at"?: string | null,"couple"?: (string)[],"date"?: string | null,"event"?: string,"id"?: string,"link_id"?: string | null,"mark"?: string,"message"?: string | null,"message_text"?: string | null,"palette"?: number,"phrase"?: string,"place"?: string | null,"prev_people"?: (string)[],"prev_shared_at"?: string | null,"prev_shared_by"?: string | null,"reason"?: string | null,"sent_at"?: string,"sent_by"?: string,"service"?: string | null,"status"?: string,"style"?: string,"subject"?: string | null,"time"?: string | null,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sent_invites_link_id_wedding_id_fkey"
      columns: ["link_id","wedding_id"]
isOneToOne: false
      referencedRelation: "rsvp_links"
      referencedColumns: ["id","wedding_id"]
    },{
      foreignKeyName: "sent_invites_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"sent_save_the_dates": {
                  Row: {
                    "channel": string,"couple": (string)[],"date": string,"event": string,"id": string,"message": string,"palette": number,"phrase": string,"sent_at": string,"sent_by": string,"style": string,"town": string | null,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": string,"couple": (string)[],"date": string,"event": string,"id": string,"message": string,"palette": number,"phrase": string,"sent_at"?: string,"sent_by": string,"style": string,"town"?: string | null,"wedding_id": string
                  }
                  Update: {
                    "channel"?: string,"couple"?: (string)[],"date"?: string,"event"?: string,"id"?: string,"message"?: string,"palette"?: number,"phrase"?: string,"sent_at"?: string,"sent_by"?: string,"style"?: string,"town"?: string | null,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sent_save_the_dates_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"suppliers": {
                  Row: {
                    "contact_name": string | null,"created_at": string,"created_by": string | null,"email": string | null,"id": string,"name": string,"notes": string | null,"phone": string | null,"request_key": string,"site": string | null,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"name": string,"notes"?: string | null,"phone"?: string | null,"request_key"?: string,"site"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "contact_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"name"?: string,"notes"?: string | null,"phone"?: string | null,"request_key"?: string,"site"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "suppliers_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"task_suggestion_dismissals": {
                  Row: {
                    "dismissed_at": string,"dismissed_by": string | null,"id": string,"kind": string,"template_key": string,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "dismissed_at"?: string,"dismissed_by"?: string | null,"id"?: string,"kind": string,"template_key": string,"wedding_id": string
                  }
                  Update: {
                    "dismissed_at"?: string,"dismissed_by"?: string | null,"id"?: string,"kind"?: string,"template_key"?: string,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_suggestion_dismissals_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "advice": string | null,"assignee": string,"category": string | null,"completed_at": string | null,"completed_by": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"due_date": string | null,"due_overridden": boolean,"id": string,"keep_open": boolean,"needs_review": boolean,"notes": string | null,"reminders_enabled": boolean,"source": string,"status": string,"template_key": string | null,"template_offset": Json | null,"template_version": number | null,"title": string,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "advice"?: string | null,"assignee"?: string,"category"?: string | null,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"due_date"?: string | null,"due_overridden"?: boolean,"id"?: string,"keep_open"?: boolean,"needs_review"?: boolean,"notes"?: string | null,"reminders_enabled"?: boolean,"source"?: string,"status"?: string,"template_key"?: string | null,"template_offset"?: Json | null,"template_version"?: number | null,"title": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "advice"?: string | null,"assignee"?: string,"category"?: string | null,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"due_date"?: string | null,"due_overridden"?: boolean,"id"?: string,"keep_open"?: boolean,"needs_review"?: boolean,"notes"?: string | null,"reminders_enabled"?: boolean,"source"?: string,"status"?: string,"template_key"?: string | null,"template_offset"?: Json | null,"template_version"?: number | null,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"user_wedding_state": {
                  Row: {
                    "last_seen_at": string | null,"previous_seen_at": string | null,"user_id": string,"wedding_id": string,"welcome_dismissed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "last_seen_at"?: string | null,"previous_seen_at"?: string | null,"user_id": string,"wedding_id": string,"welcome_dismissed_at"?: string | null
                  }
                  Update: {
                    "last_seen_at"?: string | null,"previous_seen_at"?: string | null,"user_id"?: string,"wedding_id"?: string,"welcome_dismissed_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_wedding_state_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"wedding_page_images": {
                  Row: {
                    "created_at": string,"created_by": string | null,"height": number,"large": string,"slot": string,"small": string,"stamp": string,"updated_at": string,"updated_by": string | null,"version": number,"wedding_id": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"height": number,"large": string,"slot": string,"small": string,"stamp": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id": string,"width": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"height"?: number,"large"?: string,"slot"?: string,"small"?: string,"stamp"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"wedding_id"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "wedding_page_images_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"wedding_page_parts": {
                  Row: {
                    "body": string | null,"colours": Json | null,"created_at": string,"created_by": string | null,"id": string,"lat": number | null,"lon": number | null,"map": Json | null,"note": string | null,"part": string,"place_option_id": string | null,"updated_at": string,"updated_by": string | null,"version": number,"visible": boolean,"wedding_id": string,"place_confirmed": boolean | null
                  }
                  ComputedFields: "place_confirmed"
                  Insert: {
                    "body"?: string | null,"colours"?: Json | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"lat"?: number | null,"lon"?: number | null,"map"?: Json | null,"note"?: string | null,"part": string,"place_option_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"visible"?: boolean,"wedding_id": string
                  }
                  Update: {
                    "body"?: string | null,"colours"?: Json | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"lat"?: number | null,"lon"?: number | null,"map"?: Json | null,"note"?: string | null,"part"?: string,"place_option_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"visible"?: boolean,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wedding_page_parts_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"wedding_partners": {
                  Row: {
                    "created_at": string,"created_by": string | null,"email": string,"first_name": string | null,"id": string,"label": string | null,"last_name": string | null,"slot": string,"updated_at": string,"updated_by": string | null,"user_id": string | null,"version": number,"wedding_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"email": string,"first_name"?: string | null,"id"?: string,"label"?: string | null,"last_name"?: string | null,"slot": string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string | null,"version"?: number,"wedding_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"email"?: string,"first_name"?: string | null,"id"?: string,"label"?: string | null,"last_name"?: string | null,"slot"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string | null,"version"?: number,"wedding_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wedding_partners_wedding_id_fkey"
      columns: ["wedding_id"]
isOneToOne: false
      referencedRelation: "weddings"
      referencedColumns: ["id"]
    }
                  ]
                },"weddings": {
                  Row: {
                    "applied_reference_date": string | null,"comune": string | null,"created_at": string,"created_by": string | null,"guest_band": string | null,"id": string,"manual_reference_option_id": string | null,"onboarding_answers": NonNullable<Json>,"onboarding_completed_at": string | null,"onboarding_unknown": (string)[],"region": string | null,"rite": string | null,"style_label": string | null,"style_note": string | null,"theme_id": string,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_reference_date"?: string | null,"comune"?: string | null,"created_at"?: string,"created_by"?: string | null,"guest_band"?: string | null,"id"?: string,"manual_reference_option_id"?: string | null,"onboarding_answers"?: NonNullable<Json>,"onboarding_completed_at"?: string | null,"onboarding_unknown"?: (string)[],"region"?: string | null,"rite"?: string | null,"style_label"?: string | null,"style_note"?: string | null,"theme_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "applied_reference_date"?: string | null,"comune"?: string | null,"created_at"?: string,"created_by"?: string | null,"guest_band"?: string | null,"id"?: string,"manual_reference_option_id"?: string | null,"onboarding_answers"?: NonNullable<Json>,"onboarding_completed_at"?: string | null,"onboarding_unknown"?: (string)[],"region"?: string | null,"rite"?: string | null,"style_label"?: string | null,"style_note"?: string | null,"theme_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "weddings_manual_reference_fk"
      columns: ["manual_reference_option_id","id"]
isOneToOne: false
      referencedRelation: "decision_options"
      referencedColumns: ["id","wedding_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_pending_invitation":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"acknowledge_task_review":
{ Args: { "p_task_id"?: string }; Returns: number
                           },
"add_decision_note":
{ Args: { "p_decision_id": string,"p_note": string,"p_option_id"?: string }; Returns: number
                           },
"auth_user_id_by_email":
{ Args: { "p_email": string }; Returns: string
                           },
"authorize_account_op":
{ Args: { "p_new_email"?: string,"p_op": string,"p_target_slot"?: string }; Returns: Json
                           },
"auto_done_tasks":
{ Args: { "p_wedding_id"?: string }; Returns: string[]
                           },
"choose_option":
{ Args: { "p_decision_id": string,"p_exact_date"?: string,"p_expected_version"?: number,"p_option_id": string }; Returns: Json
                           },
"complete_onboarding":
{ Args: { "p_scenarios"?: Json,"p_tasks"?: Json }; Returns: Json
                           },
"create_guest_family":
{ Args: { "p_name": string,"p_rows": Json,"p_side": string }; Returns: Json
                           },
"create_invitation":
{ Args: { "p_email": string,"p_invitee_user_id"?: string,"p_method": string,"p_token_hash"?: string }; Returns: Json
                           },
"create_other_cost_with_operators":
{ Args: { "p_cost": Json,"p_roles": (string)[] }; Returns: string
                           },
"create_wedding":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"delete_supplier":
{ Args: { "p_id": string,"p_version": number }; Returns: Json
                           },
"dismiss_welcome":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"email_service_activate":
{ Args: { "p_expected_active": string,"p_service": string }; Returns: Json
                           },
"email_service_clear":
{ Args: { "p_expected_version": number,"p_service": string }; Returns: Json
                           },
"email_service_read":
{ Args: { "p_service"?: string,"p_wedding_id"?: string,"p_with_secret"?: boolean }; Returns: Json
                           },
"email_service_report":
{ Args: { "p_code": string,"p_id": string,"p_version": number }; Returns: boolean
                           },
"email_service_save":
{ Args: { "p_actor": string,"p_expected_version": number,"p_fields": Json,"p_secret": string,"p_service": string,"p_tested": boolean }; Returns: Json
                           },
"email_service_test_take":
{ Args: { "p_actor": string }; Returns: boolean
                           },
"gift_reservation_remove":
{ Args: { "p_id": string }; Returns: Json
                           },
"gift_reservation_restore":
{ Args: { "p_group_id": string,"p_guest_id": string,"p_item_id": string,"p_split_id"?: string }; Returns: Json
                           },
"gift_reservations_list":
{ Args: Record<PropertyKey, never>; Returns: {
              "active": boolean,"created_at": string,"group_id": string,"guest_id": string,"id": string,"item_id": string,"kind": string,"label": string,"split_id": string
            }[]
                           },
"gifts_set_visible":
{ Args: { "p_visible": boolean }; Returns: Json
                           },
"guests_accept_seats":
{ Args: { "p_items": Json }; Returns: Json
                           },
"guests_bulk":
{ Args: { "p_ids": (string)[],"p_op": string,"p_target"?: string }; Returns: Json
                           },
"guests_bulk_undo":
{ Args: { "p_previous": Json }; Returns: Json
                           },
"guests_restore_seats":
{ Args: { "p_previous": Json }; Returns: Json
                           },
"guests_set_seat":
{ Args: { "p_expected"?: string,"p_guest": string,"p_seat": number,"p_table": string }; Returns: Json
                           },
"guests_undo_accept_seats":
{ Args: { "p_items": Json }; Returns: Json
                           },
"has_permission":
{ Args: { "p_action": string,"p_area": string,"p_wedding_id": string }; Returns: boolean
                           },
"insert_template_tasks":
{ Args: { "p_tasks": Json }; Returns: Json
                           },
"invitation_by_token":
{ Args: { "p_token_hash": string }; Returns: Json
                           },
"invite_email_claim":
{ Args: { "p_after"?: string,"p_cap"?: number,"p_confirmed"?: boolean,"p_event": string,"p_guest_id": string,"p_hash": string,"p_link_id": string,"p_now"?: string,"p_service": string,"p_texts": Json }; Returns: Json
                           },
"invite_email_settle":
{ Args: { "p_key": string,"p_reason"?: string,"p_send_id": string,"p_status": string }; Returns: Json
                           },
"invite_email_usage":
{ Args: { "p_cap"?: number,"p_service": string }; Returns: Json
                           },
"invite_mark_sent":
{ Args: { "p_channel": string,"p_drawn": Json,"p_link_id": string,"p_message"?: string,"p_message_text"?: string,"p_now"?: string,"p_opened"?: string }; Returns: Json
                           },
"invite_prepare":
{ Args: { "p_link_id": string,"p_now"?: string }; Returns: Json
                           },
"invite_sent_latest":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"invite_sent_list":
{ Args: { "p_before"?: string,"p_guest_ids": (string)[],"p_limit"?: number }; Returns: Json
                           },
"invite_settings_save":
{ Args: { "p_expected_version": number,"p_fields": Json }; Returns: Json
                           },
"invite_text_save":
{ Args: { "p_event": string,"p_expected_version": number,"p_field": string,"p_value": string }; Returns: Json
                           },
"invite_unmark_sent":
{ Args: { "p_sent_id": string }; Returns: Json
                           },
"job_claim_notification":
{ Args: { "p_batch_key": string,"p_daily_cap"?: number,"p_item_keys"?: (string)[],"p_kind": string,"p_monthly_cap"?: number,"p_now"?: string,"p_user_id": string,"p_wedding_id": string }; Returns: Json
                           },
"job_fail_notification":
{ Args: { "p_error"?: string,"p_id": number }; Returns: string
                           },
"job_mark_notification_sent":
{ Args: { "p_id": number,"p_now"?: string }; Returns: string
                           },
"job_quota_status":
{ Args: { "p_now"?: string }; Returns: Json
                           },
"job_recipients":
{ Args: Record<PropertyKey, never>; Returns: {
              "digest_enabled": boolean,"email": string,"first_name": string,"label": string,"partner_slot": string,"reminders_enabled": boolean,"user_id": string,"wedding_id": string
            }[]
                           },
"job_sent_item_keys":
{ Args: { "p_since": string,"p_user_id": string }; Returns: (string)[]
                           },
"job_unsubscribe":
{ Args: { "p_kind": string,"p_user_id": string }; Returns: undefined
                           },
"last_heartbeat":
{ Args: { "p_source"?: string }; Returns: string
                           },
"location_cost_items_level":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"location_estimate_counts":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"location_operator_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"login_gate":
{ Args: { "p_email_key": string,"p_ip_key"?: string }; Returns: Json
                           },
"login_record":
{ Args: { "p_email_key": string,"p_ip_key": string,"p_lock_minutes"?: number,"p_max_email"?: number,"p_max_ip"?: number,"p_success": boolean,"p_window_minutes"?: number }; Returns: Json
                           },
"map_take":
{ Args: { "p_kind": string }; Returns: Json
                           },
"move_budget_items":
{ Args: { "p_from": string,"p_to": string }; Returns: number
                           },
"photo_card":
{ Args: { "p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"photo_delete_own":
{ Args: { "p_device_hash": string,"p_id": string }; Returns: Json
                           },
"photo_deleted":
{ Args: { "p_ids": (string)[],"p_trash_ids"?: (number)[] }; Returns: number
                           },
"photo_file_read":
{ Args: { "p_id": string }; Returns: Json
                           },
"photo_gallery":
{ Args: { "p_after_at"?: string,"p_after_id"?: string,"p_device_hash"?: string,"p_ip_key"?: string,"p_limit"?: number,"p_mine"?: boolean,"p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"photo_gallery_give_back":
{ Args: { "p_id": string,"p_n"?: number,"p_now"?: string,"p_what": string }; Returns: undefined
                           },
"photo_gallery_take":
{ Args: { "p_id": string,"p_n"?: number,"p_now"?: string,"p_what": string }; Returns: Json
                           },
"photo_gate":
{ Args: { "p_ip_key"?: string,"p_now"?: string,"p_token_hash": string,"p_via"?: string }; Returns: Json
                           },
"photo_guest_take":
{ Args: { "p_bytes": number,"p_id": string,"p_now"?: string,"p_what": string }; Returns: string
                           },
"photo_hit":
{ Args: { "p_device_hash": string,"p_ip_key"?: string,"p_now"?: string,"p_op": string }; Returns: boolean
                           },
"photo_identify":
{ Args: { "p_device_hash": string,"p_ip_key": string,"p_name": string,"p_notice": boolean,"p_now"?: string,"p_token_hash": string,"p_via"?: string }; Returns: Json
                           },
"photo_identify_guest":
{ Args: { "p_device_hash": string,"p_guest_id": string,"p_ip_key": string,"p_notice": boolean,"p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"photo_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"photo_page":
{ Args: { "p_device_hash"?: string,"p_ip_key"?: string,"p_now"?: string,"p_token_hash": string,"p_via"?: string }; Returns: Json
                           },
"photo_play":
{ Args: { "p_device_hash"?: string,"p_id": string,"p_ip_key"?: string,"p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"photo_qr_set":
{ Args: { "p_hash": string,"p_id": string,"p_old_id": string }; Returns: undefined
                           },
"photo_report":
{ Args: { "p_device_hash": string,"p_id": string,"p_ip_key": string,"p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"photo_service_disconnect":
{ Args: { "p_kind": string,"p_version": number }; Returns: Json
                           },
"photo_service_pause":
{ Args: { "p_kind": string,"p_version": number }; Returns: Json
                           },
"photo_service_read":
{ Args: { "p_actor"?: string,"p_id"?: string,"p_kind"?: string,"p_with_secret"?: boolean }; Returns: Json
                           },
"photo_service_report":
{ Args: { "p_code": string,"p_id": string,"p_version": number }; Returns: boolean
                           },
"photo_service_save":
{ Args: { "p_action": string,"p_actor": string,"p_box"?: string,"p_fields"?: Json,"p_kind": string }; Returns: Json
                           },
"photo_service_space":
{ Args: { "p_id": string,"p_limit": number,"p_used": number }; Returns: undefined
                           },
"photo_service_trouble":
{ Args: { "p_device_hash": string,"p_gone"?: boolean,"p_id": string,"p_now"?: string }; Returns: Json
                           },
"photo_settings_save":
{ Args: { "p_fields": Json,"p_version": number }; Returns: Json
                           },
"photo_sweep":
{ Args: { "p_limit": number,"p_now"?: string,"p_wedding_id"?: string }; Returns: Json
                           },
"photo_tidy":
{ Args: { "p_now"?: string }; Returns: Json
                           },
"photo_traffic_month":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"photo_traffic_take":
{ Args: { "p_bytes": number,"p_now"?: string,"p_purpose": string }; Returns: boolean
                           },
"photo_trial_set":
{ Args: { "p_hash": string,"p_id": string }; Returns: string
                           },
"photo_upload_finished":
{ Args: { "p_bytes": number,"p_device_hash": string,"p_id": string,"p_mime": string,"p_now"?: string,"p_version"?: string }; Returns: Json
                           },
"photo_upload_moved":
{ Args: { "p_device_hash": string,"p_error": string,"p_id": string,"p_now"?: string }; Returns: Json
                           },
"photo_upload_opened":
{ Args: { "p_device_hash": string,"p_id": string,"p_now"?: string,"p_ref": string,"p_upload_ref": string,"p_way": string }; Returns: Json
                           },
"photo_upload_previews":
{ Args: { "p_bytes": number,"p_codec"?: string,"p_device_hash": string,"p_duration_ms"?: number,"p_height"?: number,"p_id": string,"p_ref": string,"p_size": string,"p_version": string,"p_width"?: number }; Returns: Json
                           },
"photo_upload_read":
{ Args: { "p_device_hash": string,"p_id": string,"p_now"?: string }; Returns: Json
                           },
"photo_upload_seen":
{ Args: { "p_device_hash": string,"p_id": string,"p_now"?: string,"p_received"?: boolean,"p_relay"?: boolean }; Returns: Json
                           },
"photo_upload_start":
{ Args: { "p_device_hash": string,"p_file": Json,"p_ip_key": string,"p_now"?: string,"p_token_hash": string,"p_via"?: string }; Returns: Json
                           },
"photo_uploader_block":
{ Args: { "p_id": string,"p_on": boolean }; Returns: boolean
                           },
"photo_uploader_rename":
{ Args: { "p_id": string,"p_name": string }; Returns: string
                           },
"photos_delete":
{ Args: { "p_ids": (string)[] }; Returns: Json
                           },
"photos_delete_all":
{ Args: { "p_trial_only": boolean }; Returns: Json
                           },
"photos_hide":
{ Args: { "p_ids": (string)[] }; Returns: Json
                           },
"photos_show":
{ Args: { "p_ids": (string)[] }; Returns: Json
                           },
"place_confirmed":
{ Args: { "p_part": Omit<Database["public"]['Tables']["wedding_page_parts"]['Row'], Database["public"]['Tables']["wedding_page_parts"]['ComputedFields']> }; Returns: boolean
                           },
"programme_set_visible":
{ Args: { "p_visible": boolean }; Returns: Json
                           },
"push_device_names":
{ Args: { "p_device": string,"p_show": boolean }; Returns: boolean
                           },
"push_device_remove":
{ Args: { "p_device"?: string,"p_endpoint"?: string }; Returns: boolean
                           },
"push_device_save":
{ Args: { "p_auth": string,"p_endpoint": string,"p_kind": string,"p_p256dh": string }; Returns: Json
                           },
"push_done":
{ Args: { "p_claim": string,"p_device": string,"p_outcome": string }; Returns: undefined
                           },
"push_keep_only":
{ Args: { "p_endpoint"?: string }; Returns: number
                           },
"push_key_save":
{ Args: { "p_box"?: string,"p_public"?: string,"p_replaces"?: string,"p_wedding": string }; Returns: Json
                           },
"push_note":
{ Args: { "p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"push_seen":
{ Args: { "p_endpoint"?: string }; Returns: string
                           },
"push_take":
{ Args: { "p_now"?: string,"p_wedding"?: string }; Returns: Json
                           },
"push_test_take":
{ Args: { "p_device": string,"p_now"?: string,"p_user": string }; Returns: Json
                           },
"record_heartbeat":
{ Args: { "p_details"?: Json,"p_source": string }; Returns: undefined
                           },
"record_seen":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"recovery_take":
{ Args: { "p_email_key": string,"p_ip_key"?: string }; Returns: Json
                           },
"reopen_decision":
{ Args: { "p_decision_id": string,"p_expected_version"?: number,"p_reason": string }; Returns: Json
                           },
"restore_supplier":
{ Args: { "p_item_ids": (string)[],"p_supplier": Json }; Returns: Json
                           },
"revoke_invitation":
{ Args: { "p_invitation_id": string }; Returns: Json
                           },
"rotate_invitation":
{ Args: { "p_invitation_id": string,"p_token_hash": string }; Returns: Json
                           },
"rsvp_create_links":
{ Args: { "p_items": Json,"p_now"?: string }; Returns: Json
                           },
"rsvp_dismiss_date_notice":
{ Args: { "p_chosen_at": string }; Returns: Json
                           },
"rsvp_gate":
{ Args: { "p_ip_key"?: string,"p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"rsvp_gift_choose":
{ Args: { "p_ip_key": string,"p_item_id": string,"p_kind": string,"p_now"?: string,"p_op": string,"p_token_hash": string }; Returns: Json
                           },
"rsvp_info":
{ Args: { "p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"rsvp_info_image":
{ Args: { "p_ip_key": string,"p_now"?: string,"p_size": string,"p_slot": string,"p_stamp": string,"p_token_hash": string }; Returns: Json
                           },
"rsvp_link_matches":
{ Args: { "p_hash": string,"p_link_id": string }; Returns: boolean
                           },
"rsvp_mark_presence":
{ Args: { "p_ids": (string)[],"p_status": string }; Returns: Json
                           },
"rsvp_mark_shared":
{ Args: { "p_invite"?: boolean,"p_link_id": string,"p_now"?: string }; Returns: Json
                           },
"rsvp_open_invite":
{ Args: { "p_link_id": string,"p_now"?: string }; Returns: Json
                           },
"rsvp_page":
{ Args: { "p_ip_key"?: string,"p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"rsvp_programme":
{ Args: { "p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"rsvp_restore_responses":
{ Args: { "p_items": Json }; Returns: Json
                           },
"rsvp_revoke_link":
{ Args: { "p_link_id": string }; Returns: Json
                           },
"rsvp_rotate_link":
{ Args: { "p_link_id": string,"p_new_hash": string,"p_new_id": string,"p_now"?: string }; Returns: Json
                           },
"rsvp_set_deadline":
{ Args: { "p_expected_version": number,"p_now"?: string,"p_until": string }; Returns: Json
                           },
"rsvp_set_name_order":
{ Args: { "p_expected": (string)[],"p_order": (string)[] }; Returns: Json
                           },
"rsvp_set_response":
{ Args: { "p_diet": (string)[],"p_diet_note": string,"p_expected": string,"p_guest_id": string,"p_status": string }; Returns: Json
                           },
"rsvp_set_split":
{ Args: { "p_expected_version": number,"p_group_id": string,"p_mode": string,"p_splits"?: Json }; Returns: Json
                           },
"rsvp_status":
{ Args: { "p_now"?: string }; Returns: Json
                           },
"rsvp_submit":
{ Args: { "p_answers": Json,"p_ip_key": string,"p_now"?: string,"p_token_hash": string }; Returns: Json
                           },
"rsvp_unmark_shared":
{ Args: { "p_link_id": string,"p_previous": Json }; Returns: Json
                           },
"save_supplier":
{ Args: { "p_item": Json,"p_payments": Json,"p_supplier": Json }; Returns: Json
                           },
"save_the_date_mark_sent":
{ Args: { "p_card": Json,"p_id": string }; Returns: Json
                           },
"save_the_date_unmark_sent":
{ Args: { "p_id": string }; Returns: Json
                           },
"set_reference_scenario":
{ Args: { "p_option_id"?: string }; Returns: Json
                           },
"set_seat_witnesses":
{ Args: { "p_move"?: (string)[],"p_on": boolean,"p_table": string }; Returns: Json
                           },
"sync_my_email":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"sync_timeline":
{ Args: { "p_wedding_id"?: string }; Returns: number
                           },
"test_page":
{ Args: { "p_now"?: string,"p_party": boolean,"p_wedding": string }; Returns: Json
                           },
"test_page_image":
{ Args: { "p_size": string,"p_slot": string,"p_stamp": string,"p_wedding": string }; Returns: Json
                           },
"update_partner_email":
{ Args: { "p_email": string,"p_slot": string }; Returns: Json
                           },
"upsert_partner_b":
{ Args: { "p_email": string,"p_first_name"?: string,"p_label"?: string,"p_last_name"?: string }; Returns: string
                           },
"wedding_page_image_read":
{ Args: { "p_size": string,"p_slot": string,"p_stamp": string }; Returns: string
                           },
"wedding_page_image_remove":
{ Args: { "p_expected_version": number,"p_slot": string }; Returns: Json
                           },
"wedding_page_image_save":
{ Args: { "p_expected_version": number,"p_height": number,"p_large": string,"p_slot": string,"p_small": string,"p_width": number }; Returns: Json
                           },
"wedding_page_save":
{ Args: { "p_expected_version": number,"p_fields": Json,"p_part": string }; Returns: Json
                           },
"wedding_page_show":
{ Args: { "p_part": string,"p_visible": boolean }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
