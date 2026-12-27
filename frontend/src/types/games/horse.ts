// Type declarations for horse. Split out of card.ts (issue #4366);
// card.ts re-exports this file, so existing imports keep working.

import type { BaseGameResponse, Card } from '../common';

/** H.O.R.S.E. phase value (0=Hand 1=HandEnd 2=GameEnd). */
export type HorsePhaseValue = 0 | 1 | 2;

/**
 * One seat at the H.O.R.S.E. table.
 *
 * `cards` holds only what that seat reveals: every card for the human, and in
 * the stud disciplines the face-up door cards for everyone else. It is empty
 * for a CPU seat in the hold'em-style disciplines, where nothing is face up.
 */
export interface HorseSeat {
  id: number;
  name: string;
  isHuman: boolean;
  chips: number;
  /** Whether this seat has folded the current hand. */
  folded: boolean;
  /** Whether this seat has committed all available chips. */
  allIn: boolean;
  cards: Card[];
  handName?: string;
}

/** The five disciplines, in the order they rotate. */
export interface HorseConfigResponse {
  seats: number;
  initialChips: number;
  handsPerDiscipline: number;
}

/**
 * Response from the /horse/exec endpoint.
 *
 * The betting rules themselves belong to whichever discipline is running, so
 * this response carries the orchestrator's own state — which discipline, which
 * hand, the seats and their chips — plus the cards the table reveals.
 */
export interface HorseResponse extends BaseGameResponse {
  seats: HorseSeat[];
  phase: HorsePhaseValue;
  /** Discipline index (0=Hold'em 1=Omaha Hi-Lo 2=Razz 3=Stud 4=Stud Hi-Lo). */
  discipline: number;
  /** The letter of H.O.R.S.E. currently being played. */
  disciplineLetter: string;
  /** Stable key for the current discipline ("holdem", "omahaHiLo", ...). */
  disciplineName: string;
  /** One-based position of the current discipline in the rotation. */
  disciplinePosition: number;
  /** Number of disciplines in the current rotation. */
  disciplineTotal: number;
  handInDiscipline: number;
  handNumber: number;
  currentTurn: number;
  humanSeat: number;
  isHumanTurn: boolean;
  /** Shared cards; always empty in the stud disciplines. */
  communityCards: Card[];
  pot: number;
  /** Chips the human must put in to call; 0 means checking is legal. */
  toCall: number;
  /** Current highest bet in the betting round. */
  lastBet?: number;
  /** Smallest raise the running discipline accepts. */
  minRaise: number;
  /** Server-provided fixed amount, when positive. */
  fixedBetAmount?: number;
  /** Whether all-in is allowed. */
  allInAllowed?: boolean;
  /** Largest bet/raise the running discipline accepts (0 when uncapped or fixed limit). */
  maxBetAmount: number;
  /** Small and big blinds used by blind based disciplines. */
  smallBlind: number;
  bigBlind: number;
  /** Forced ante and stud bring-in for disciplines that use them. */
  ante: number;
  bringIn: number;
  /** Phase number reported by the running discipline. */
  tablePhase: number;
  gameEndFlag: boolean;
  /** Seat with the most chips once the match is over, -1 while it runs. */
  winnerSeat: number;
  /**
   * Which rotation this table runs: 0 = H.O.R.S.E. (5), 1 = Eight-Game Mix (8).
   *
   * **The page must not infer this from the route.** Both games share one page,
   * and the seat options, the discipline count and the draw controls all follow
   * from the server's answer.
   */
  variant: number;
  /** Discipline indices in the order this table rotates them. */
  rotation: number[];
  /** True while 2-7 Triple Draw waits for the human to exchange cards. */
  isDrawPhase: boolean;
  /** Which draw is running (1..3); 0 when no draw is pending. */
  drawIndex: number;
  config: HorseConfigResponse;
}
