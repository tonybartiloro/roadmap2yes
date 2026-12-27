import type { ReactNode, RefObject } from "react";
import type { Occupancy, GuestFilters } from "@/domain/guests";
import type { SendChoice } from "@/features/invites/couple/SendMenu";
import type { Recipient } from "@/features/rsvp/view";
import type { GroupView, GuestView, TableView } from "./data";
import type { MenuAction } from "./GroupHeader";
import type { ListHandlers, ListState } from "./GuestList";
import type { GuestSheetRsvp } from "./GuestSheet";
import type { RsvpProps } from "./GuestsScreen";
import type { MoveRequest, Vista } from "./room-basics";
import type { ColumnPerson } from "./use-column-person";
import type { ColumnPresence } from "./use-column-presence";
import type { useGuestActions } from "./use-guest-actions";
import type { GuestsModel } from "./use-guests-model";
import type { ProposalData } from "./use-seat-proposal";
import type { PartnerNames } from "./view";

export type { InvitesProps, RsvpProps } from "./GuestsScreen";
export type { GuestsModel };

type RecipientRef = { kind: Recipient["kind"]; id: string };

/** The sheet or dialog open on the screen, one at a time. */
export type ScreenSheet =
  | { kind: "guest"; guest: GuestView | null; groupId: string | null }
  | { kind: "family" }
  | { kind: "rename"; group: GroupView }
  | { kind: "add" }
  | { kind: "deleted" }
  /** `formOnly`: name, capacity and shape without the seats (they are in the right column). */
  | { kind: "table"; table: TableView | null; fromRoom?: boolean; formOnly?: boolean }
  /** `invite`: "Manda l'invito"; `archive`: only its "Inviti mandati". */
  | { kind: "link" | "invite" | "archive"; recipient: RecipientRef }
  /** "Manda per email", from the row or from the sheet of one person. */
  | { kind: "email"; recipient: RecipientRef; guestId?: string }
  | { kind: "emailAll" }
  | { kind: "mode"; groupId: string }
  | { kind: "split"; groupId: string }
  | { kind: "names"; recipient: RecipientRef }
  | { kind: "createAll" }
  | { kind: "queue" }
  | { kind: "markPresence" }
  | { kind: "deadline" }
  | null;

export interface PeoplePaneProps {
  model: GuestsModel;
  partners: PartnerNames;
  canWrite: boolean;
  rsvp?: RsvpProps | undefined;
  filters: GuestFilters;
  onFilters: (next: GuestFilters) => void;
  list: ListState;
  /** `onOpen` decides between the sheet and the column. */
  handlers: ListHandlers;
  /** Who the right column shows. */
  column: ColumnPerson;
  presenceOf: (person: GuestView, rsvp: GuestSheetRsvp) => ColumnPresence;
  /** Set to the id of a person just deleted: the row of the next one takes the focus. */
  focusChosenRef: RefObject<string | null>;
  /** Presence and invitation of the person shown in the column. */
  personRsvp: (guest: GuestView) => GuestSheetRsvp | undefined | null;
  menu: readonly MenuAction[];
  send: readonly SendChoice[];
  /** `SelectionBar`, when the pane places it (in the column). */
  selection: ReactNode | null;
  openSheet: (sheet: ScreenSheet) => void;
  askDelete: (guest: GuestView) => void;
  /** Extension point of the empty state. */
  emptyExtra?: ReactNode;
  /** The lens of a phone: the search field is shown. */
  searchOpen: boolean;
  onCloseSearch: () => void;
}

export interface TablesPaneProps {
  tables: readonly TableView[];
  /** Live people. */
  guests: readonly GuestView[];
  groups: readonly GroupView[];
  occupancies: ReadonlyMap<string, Occupancy>;
  /** Answers by person, for "Proponi i posti"; `null` = they could not be read. */
  presence?: ProposalData["presence"];
  canWrite: boolean;
  roomReady: boolean;
  actions: ReturnType<typeof useGuestActions>;
  vista: Vista;
  tableId: string | null;
  onTable: (id: string | null) => void;
  /** The sheet on a phone, the choice on a computer. */
  onOpen: (table: TableView) => void;
  /** `null` = "Crea tavolo". */
  onForm: (table: TableView | null) => void;
  onDelete: (table: TableView) => void;
  onMove: (id: string) => void;
  focusRequest: MoveRequest | null;
  moveRequest: MoveRequest | null;
  onFocusHandled: () => void;
  onMoveHandled: () => void;
}
