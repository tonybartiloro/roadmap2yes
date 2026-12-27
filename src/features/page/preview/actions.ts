"use server";

/** The forms of the preview have nowhere to go: without scripts they post here, and nothing happens. */
import { GIFT_IDLE, type GiftFormState } from "@/features/rsvp/public/gifts";
import { IDLE, type RsvpFormState } from "@/features/rsvp/public/state";

export async function previewAnswer(): Promise<RsvpFormState> {
  return IDLE;
}

export async function previewGift(): Promise<GiftFormState> {
  return GIFT_IDLE;
}
