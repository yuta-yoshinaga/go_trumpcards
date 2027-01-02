import type {
  AluetteResponse,
  AnacondaResponse,
  AndarBaharResponse,
  BaccaratBanqueResponse,
  BaseballPokerResponse,
  BasraResponse,
  BatakResponse,
  BeziqueResponse,
  BinokelResponse,
  BoliviaPlayerData,
  BoliviaResponse,
  BouillotteResponse,
  BridgeResponse,
  CalabresellaResponse,
  CallBreakResponse,
  CasinoHoldemResponse,
  CegoResponse,
  ChinchonResponse,
  CinchResponse,
  CirullaResponse,
  CoincheResponse,
  ColourWhistResponse,
  CometResponse,
  ContinentalRummyResponse,
  CostlyColoursResponse,
  CourtPieceResponse,
  CribbageResponse,
  DehlaPakadResponse,
  DilotiResponse,
  DoppelkopfResponse,
  EcarteResponse,
  EgyptianRatscrewResponse,
  EscobaResponse,
  FiveHundredResponse,
  FortyFivesResponse,
  FrenchTarotResponse,
  GaigelResponse,
  GanjifaResponse,
  GermanSoloResponse,
  GleekResponse,
  GongZhuResponse,
  GoStopBreakdown,
  GoStopResponse,
  GutsResponse,
  HachiHachiResponse,
  HanafudaKind,
  HeartsResponse,
  HorseResponse,
  KingResponse,
  KlaverjasResponse,
  KnockoutWhistResponse,
  KoenigrufenResponse,
  KoiKoiResponse,
  LaughAndLieDownResponse,
  LooResponse,
  MachiavelliResponse,
  MadrassoResponse,
  ManilleResponse,
  MariasResponse,
  MarjapussiResponse,
  MatrimonyResponse,
  MichiganResponse,
  MinchiateResponse,
  MinibridgeResponse,
  MississippiStudResponse,
  MusResponse,
  NapResponse,
  OmbreResponse,
  PaiGowResponse,
  PiedmonteseTarotResponse,
  PigResponse,
  PigsTailResponse,
  PinochleResponse,
  PreferenceResponse,
  PrimeroResponse,
  QuadrilleResponse,
  QuodlibetResponse,
  Rummy500Response,
  RussianBankResponse,
  SakuraResponse,
  SambaPlayerData,
  SambaResponse,
  ScartoResponse,
  SchafkopfResponse,
  ScoponeResponse,
  SedmaResponse,
  SevenBridgeResponse,
  SheepsheadResponse,
  ShelemResponse,
  SoloWhistResponse,
  SomersetResponse,
  SpadesResponse,
  SpoilFiveResponse,
  SuecaResponse,
  SutdaResponse,
  TablanetResponse,
  TappTarockResponse,
  TarocchiniResponse,
  TeenPattiResponse,
  ThreeCardBragResponse,
  TrappolaResponse,
  TrenteEtQuaranteResponse,
  TressetteResponse,
  TrogguResponse,
  TuSacResponse,
  TuteResponse,
  TwentyNineResponse,
  TwoTenJackResponse,
  TysiacResponse,
  UltiResponse,
  UnsunKarutaResponse,
  ViraResponse,
  WattenResponse,
  ZwanzigerrufenResponse,
} from '../types/card';
import type { PaiGowHint } from '../types/games/paigow';

/** Creates a default Gaigel response with no completed trick winner. */
export function makeGaigelState(overrides: Partial<GaigelResponse> = {}): GaigelResponse {
  return {
    players: [],
    phase: 0,
    roundNumber: 1,
    trickNumber: 1,
    currentPlayerIdx: 0,
    dealerIdx: 0,
    trumpSuit: 0,
    stockRemaining: 0,
    isEndgame: false,
    currentTrick: [],
    teamScores: [0, 0],
    roundPoints: [0, 0],
    roundMarriage: [0, 0],
    marriageIndices: [],
    gameEndFlag: false,
    winnerTeam: -1,
    leadPlayerIdx: 0,
    trickWinnerIdx: -1,
    message: '',
    config: { cpuDifficulty: 1, targetScore: 101 },
    ...overrides,
  };
}

/** Creates a default Baseball Poker state. */
export function makeBaseballPokerState(overrides: Partial<BaseballPokerResponse> = {}): BaseballPokerResponse {
  return {
    phase: 0,
    seats: [],
    street: 1,
    streetTotal: 4,
    wildValues: [3, 9],
    bonusValue: 4,
    buyInValue: 3,
    pot: 0,
    currentBet: 0,
    toCall: 0,
    raiseCount: 0,
    canRaise: true,
    turnSeat: 0,
    humanSeat: 0,
    isHumanTurn: true,
    buyerSeat: -1,
    buyCost: 0,
    isBuying: false,
    handNumber: 1,
    remainingCards: 0,
    winnerSeat: 0,
    gameEndFlag: false,
    message: '',
    ...overrides,
  };
}

/** Creates a default Tu Sac state. */
export function makeTuSacState(overrides: Partial<TuSacResponse> = {}): TuSacResponse {
  return {
    phase: 0,
    seats: [],
    discardTop: null,
    discardCount: 0,
    stockCount: 0,
    turnSeat: 0,
    humanSeat: 0,
    isHumanTurn: true,
    roundNumber: 1,
    rounds: 1,
    wentOutSeat: -1,
    handSize: 20,
    deckSize: 112,
    meldPointsByKind: [0, 2, 3, 5],
    winnerSeat: 0,
    gameEndFlag: false,
    message: '',
    ...overrides,
  };
}

/** Creates a Pai Gow set-hands response with no server split hint by default. */
export function makePaiGowState(overrides: Partial<PaiGowResponse> = {}): PaiGowResponse {
  return {
    playerCards: [],
    dealerCards: [],
    playerHighHand: [],
    playerLowHand: [],
    dealerHighHand: [],
    dealerLowHand: [],
    phase: 1,
    chips: 1000,
    bet: 0,
    result: 0,
    highHandResult: 0,
    lowHandResult: 0,
    payout: 0,
    commission: 0,
    playerHighRank: 0,
    playerLowRank: 0,
    dealerHighRank: 0,
    dealerLowRank: 0,
    hint: null satisfies PaiGowHint | null,
    message: '',
    ...overrides,
  };
}

/** Creates a Machiavelli response with an empty score history. */
export function makeMachiavelliState(overrides: Partial<MachiavelliResponse> = {}): MachiavelliResponse {
  return {
    players: [
      { id: 0, isHuman: true, cardCount: 0, cards: [], roundScore: 0, cumulativeScore: 0, deadwood: 0 },
      { id: 1, isHuman: false, cardCount: 0, cards: [], roundScore: 0, cumulativeScore: 0, deadwood: 0 },
    ],
    table: [],
    phase: 0,
    roundNumber: 1,
    targetRounds: 3,
    currentPlayerIdx: 0,
    dealerIdx: 0,
    drawPileCount: 0,
    gameEndFlag: false,
    winnerIdx: -1,
    roundWinnerIdx: -1,
    roundScoreHistory: [],
    config: { playerCount: 2, targetRounds: 3 },
    message: '',
    ...overrides,
  };
}

/** Creates a default Pinochle state with an unresolved contract result. */
export function makePinochleState(overrides: Partial<PinochleResponse> = {}): PinochleResponse {
  return {
    players: [],
    phase: 0,
    roundNumber: 1,
    trickNumber: 0,
    currentPlayerIdx: 0,
    bidPlayerIdx: 0,
    dealerIdx: 0,
    trumpSuit: 0,
    highestBid: 0,
    highestBidder: -1,
    currentTrick: [],
    lastTrick: [],
    lastTrickWinner: -1,
    teamScores: [0, 0],
    gameEndFlag: false,
    winnerTeam: -1,
    leadPlayerIdx: -1,
    playerMelds: [[], [], [], []],
    meldTable: [],
    message: '',
    config: { cpuDifficulty: 1, pointLimit: 1500 },
    ...overrides,
  };
}

/** Creates a Chinchón response with round score history defaults. */
export function makeChinchonState(overrides: Partial<ChinchonResponse> = {}): ChinchonResponse {
  return {
    players: [],
    phase: 0,
    roundNumber: 1,
    roundScoreHistory: [],
    currentPlayerIdx: 0,
    discardTop: null,
    drawPileCount: 0,
    gameEndFlag: false,
    winnerIdx: -1,
    knockerIdx: -1,
    wonByChinchon: false,
    knockerMelds: [],
    layoffableIndices: [],
    message: '',
    config: { playerCount: 2, knockThreshold: 5, eliminationLimit: 100 },
    ...overrides,
  };
}

/** Creates a Seven Bridge response with round score history defaults. */
export function makeSevenBridgeState(overrides: Partial<SevenBridgeResponse> = {}): SevenBridgeResponse {
  return {
    players: [],
    phase: 0,
    roundNumber: 1,
    currentPlayerIdx: 0,
    discardTop: null,
    drawPileCount: 0,
    gameEndFlag: false,
    winnerIdx: -1,
    roundWinnerIdx: -1,
    roundScoreHistory: [],
    config: { cpuDifficulty: 1, pointLimit: 1500 },
    message: '',
    ...overrides,
  };
}

/** Creates a Bridge response with legal play defaults. */
export function makeBridgeState(overrides: Partial<BridgeResponse> = {}): BridgeResponse {
  return {
    players: [],
    phase: 0,
    roundNumber: 1,
    trickNumber: 0,
    currentPlayerIdx: 0,
    bidPlayerIdx: 0,
    dealerIdx: 0,
    trumpSuit: 0,
    contractLevel: 0,
    contractSuit: 0,
    doubled: 0,
    declarerIdx: -1,
    dummyIdx: -1,
    bidHistory: [],
    vulnerability: [false, false],
    currentTrick: [],
    teamScores: [0, 0],
    gamesWon: [0, 0],
    belowLine: [0, 0],
    gameEndFlag: false,
    winnerTeam: -1,
    leadPlayerIdx: -1,
    openingLeadDone: false,
    dummyHand: [],
    legalPlayIndices: [],
    config: { cpuDifficulty: 1 },
    message: '',
    ...overrides,
  };
}

/** Creates a default Andar Bahar state. */
export function makeAndarBaharState(overrides?: Partial<AndarBaharResponse>): AndarBaharResponse {
  return {
    andarCards: [],
    baharCards: [],
    firstColumn: 0,
    dealtCount: 0,
    phase: 1,
    chips: 1000,
    betAmount: 0,
    betTarget: 0,
    sideAmount: 0,
    sideBand: -1,
    sideBandProbabilities: [],
    winner: -1,
    result: 0,
    payout: 0,
    mainPayout: 0,
    sidePayout: 0,
    history: [],
    roundHistory: [],
    message: '',
    ...overrides,
  };
}

/** Creates a default Matrimony state. */
export function makeMatrimonyState(overrides?: Partial<MatrimonyResponse>): MatrimonyResponse {
  return {
    tableau: Array.from({ length: 16 }, () => null),
    foundation: Array.from({ length: 4 }, () => []),
    stockCount: 88,
    redealCount: 0,
    maxRedeals: 3,
    waste: [],
    phase: 0,
    moveCount: 0,
    canUndo: false,
    isStalemate: false,
    message: '',
    ...overrides,
  };
}

/** Creates a default Egyptian Ratscrew state. */
export function makeEgyptianRatscrewState(overrides?: Partial<EgyptianRatscrewResponse>): EgyptianRatscrewResponse {
  return {
    phase: 0,
    gameEndFlag: false,
    winnerIdx: -1,
    currentTurnIdx: 0,
    isHumanTurn: true,
    isTopFaceCard: false,
    isSlappable: false,
    slappableReason: 0,
    centerPileSize: 0,
    topCard: null,
    players: [
      { name: 'You', isHuman: true, stockSize: 26 },
      { name: 'CPU', isHuman: false, stockSize: 26 },
    ],
    cpuDifficulty: 1,
    chanceRemaining: 0,
    faceChances: { jack: 1, queen: 2, king: 3, ace: 4 },
    chanceFromIdx: -1,
    pendingKind: 0,
    pendingDeadlineMs: 0,
    lastEventKind: 0,
    lastEventPlayerIdx: 0,
    lastSlapReason: 0,
    message: '',
    ...overrides,
  };
}

/** Base Hearts player data for player 0 (human). */
const heartsHumanPlayer = {
  id: 0,
  isHuman: true,
  cardCount: 13,
  cards: [
    { design: 'SPADE' as const, value: 1 },
    { design: 'HEART' as const, value: 11 },
  ],
  roundScore: 0,
  cumulativeScore: 0,
  trickCount: 0,
  penaltyCards: [],
  tookOmnibusJD: false,
  voidSuits: [],
};

/** Base Hearts state used as the default for {@link makeHeartsState}. */
const baseHeartsState: HeartsResponse = {
  players: [
    heartsHumanPlayer,
    {
      id: 1,
      isHuman: false,
      cardCount: 13,
      cards: [],
      roundScore: 3,
      cumulativeScore: 10,
      trickCount: 1,
      penaltyCards: [],
      tookOmnibusJD: false,
      voidSuits: [],
    },
    {
      id: 2,
      isHuman: false,
      cardCount: 13,
      cards: [],
      roundScore: 5,
      cumulativeScore: 20,
      trickCount: 2,
      penaltyCards: [],
      tookOmnibusJD: false,
      voidSuits: [],
    },
    {
      id: 3,
      isHuman: false,
      cardCount: 13,
      cards: [],
      roundScore: 0,
      cumulativeScore: 5,
      trickCount: 0,
      penaltyCards: [],
      tookOmnibusJD: false,
      voidSuits: [],
    },
  ],
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  validPlays: [],
  currentTrick: [],
  trickPoints: 0,
  heartsBroken: false,
  passDirection: 0,
  gameEndFlag: false,
  winnerIdx: -1,
  leadPlayerIdx: 0,
  message: '',
  config: { cpuDifficulty: 1, pointLimit: 100, omnibusJD: false },
};

/**
 * Creates a {@link HeartsResponse} with sensible defaults.
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial HeartsResponse fields to override.
 * @returns A complete HeartsResponse suitable for use in tests.
 */
export function makeHeartsState(overrides?: Partial<HeartsResponse>): HeartsResponse {
  return { ...baseHeartsState, ...overrides };
}

/** Base Gong Zhu state used as the default for {@link makeGongZhuState}. */
const baseGongZhuState: GongZhuResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 13,
      cards: [
        { design: 'SPADE' as const, value: 12 },
        { design: 'DIAMOND' as const, value: 11 },
      ],
      capturedPointCards: [],
      roundScore: 0,
      cumulativeScore: 0,
      trickCount: 0,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 13,
      cards: [],
      capturedPointCards: [],
      roundScore: 0,
      cumulativeScore: -30,
      trickCount: 1,
    },
    {
      id: 2,
      isHuman: false,
      cardCount: 13,
      cards: [],
      capturedPointCards: [],
      roundScore: 0,
      cumulativeScore: -10,
      trickCount: 2,
    },
    {
      id: 3,
      isHuman: false,
      cardCount: 13,
      cards: [],
      capturedPointCards: [],
      roundScore: 0,
      cumulativeScore: -50,
      trickCount: 0,
    },
  ],
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  currentTrick: [],
  heartsBroken: false,
  exposed: { pig: false, sheep: false, ace: false, doubler: false },
  exposableIndices: [],
  // 既定は「手札 2 枚とも出せる」。空にすると全ページテストの play が黙って死ぬ。
  playableIndices: [0, 1],
  gameEndFlag: false,
  winnerIdx: -1,
  leadPlayerIdx: 0,
  message: '',
  config: { cpuDifficulty: 1, pointLimit: 1000 },
};

/**
 * Creates a {@link GongZhuResponse} with sensible defaults.
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial GongZhuResponse fields to override.
 * @returns A complete GongZhuResponse suitable for use in tests.
 */
export function makeGongZhuState(overrides?: Partial<GongZhuResponse>): GongZhuResponse {
  return { ...baseGongZhuState, ...overrides };
}

/** Base Spades player data used by {@link makeSpadesState}. */
const spadesPlayers: SpadesResponse['players'] = [
  {
    id: 0,
    isHuman: true,
    cardCount: 13,
    cards: [
      { design: 'SPADE' as const, value: 1 },
      { design: 'HEART' as const, value: 11 },
    ],
    bid: 3,
    roundScore: 0,
    cumulativeScore: 0,
    trickCount: 0,
    bags: 0,
    scoreBreakdown: { bidScore: 0, overtrickScore: 0, nilScore: 0, bagPenalty: 0 },
  },
  {
    id: 1,
    isHuman: false,
    cardCount: 13,
    cards: [],
    bid: 4,
    roundScore: 3,
    cumulativeScore: 10,
    trickCount: 1,
    bags: 2,
    scoreBreakdown: { bidScore: 30, overtrickScore: 1, nilScore: 0, bagPenalty: 0 },
  },
  {
    id: 2,
    isHuman: false,
    cardCount: 13,
    cards: [],
    bid: 3,
    roundScore: 5,
    cumulativeScore: 20,
    trickCount: 2,
    bags: 1,
    scoreBreakdown: { bidScore: 30, overtrickScore: 2, nilScore: 0, bagPenalty: 0 },
  },
  {
    id: 3,
    isHuman: false,
    cardCount: 13,
    cards: [],
    bid: 2,
    roundScore: 0,
    cumulativeScore: 5,
    trickCount: 0,
    bags: 0,
    scoreBreakdown: { bidScore: 0, overtrickScore: 0, nilScore: 0, bagPenalty: 0 },
  },
];

/** Base Spades state used as the default for {@link makeSpadesState}. */
const baseSpadesState: SpadesResponse = {
  players: spadesPlayers,
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  bidPlayerIdx: 0,
  currentTrick: [],
  spadesBroken: false,
  gameEndFlag: false,
  winnerIdx: -1,
  leadPlayerIdx: 0,
  validPlayIndices: [0, 1],
  message: '',
  config: { cpuDifficulty: 1, pointLimit: 500, nilBonus: 100, bagPenaltyThreshold: 10 },
};

/**
 * Creates a {@link SpadesResponse} with sensible defaults.
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial SpadesResponse fields to override.
 * @returns A complete SpadesResponse suitable for use in tests.
 */
export function makeSpadesState(overrides?: Partial<SpadesResponse>): SpadesResponse {
  return { ...baseSpadesState, ...overrides };
}

/** Creates a default Somerset state. */
export function makeSomersetState(overrides?: Partial<SomersetResponse>): SomersetResponse {
  return {
    tableau: Array.from({ length: 10 }, () => []),
    foundation: [[], [], [], []],
    legalTargets: {},
    totalCardCount: 52,
    phase: 0,
    moveCount: 0,
    canUndo: false,
    isStalemate: false,
    message: '',
    ...overrides,
  };
}

/** Base Call Break player data used by {@link makeCallBreakState}. */
const callBreakPlayers: CallBreakResponse['players'] = [
  {
    id: 0,
    isHuman: true,
    cardCount: 13,
    cards: [
      { design: 'SPADE' as const, value: 1 },
      { design: 'HEART' as const, value: 11 },
    ],
    bid: 3,
    roundScore: 0,
    cumulativeScore: 0,
    trickCount: 0,
    bags: 0,
  },
  {
    id: 1,
    isHuman: false,
    cardCount: 13,
    cards: [],
    bid: 4,
    roundScore: 0,
    cumulativeScore: 41,
    trickCount: 1,
    bags: 0,
  },
  {
    id: 2,
    isHuman: false,
    cardCount: 13,
    cards: [],
    bid: 3,
    roundScore: 0,
    cumulativeScore: 30,
    trickCount: 2,
    bags: 0,
  },
  {
    id: 3,
    isHuman: false,
    cardCount: 13,
    cards: [],
    bid: 2,
    roundScore: 0,
    cumulativeScore: -20,
    // **既定を全部 0 にしない。**バッグ表示のテストが「0 が出ている」だけで
    // 通ってしまい、サーバー値を読まなくなっても気づけなくなる (#4752)。
    trickCount: 5,
    bags: 3,
  },
];

/** Base Call Break state for {@link makeCallBreakState}. */
const baseCallBreakState: CallBreakResponse = {
  players: callBreakPlayers,
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  bidPlayerIdx: 0,
  currentTrick: [],
  spadesBroken: false,
  gameEndFlag: false,
  winnerIdx: -1,
  leadPlayerIdx: 0,
  message: '',
  config: { cpuDifficulty: 1, maxRounds: 5 },
  validPlayIndices: [],
  playRejectCodes: [],
};

/**
 * Creates a {@link CallBreakResponse} with sensible defaults. Scores are int×10
 * (e.g. 41 = 4.1 points).
 */
export function makeCallBreakState(overrides?: Partial<CallBreakResponse>): CallBreakResponse {
  return { ...baseCallBreakState, ...overrides };
}

/** Base Batak player data used by {@link makeBatakState}. */
const batakPlayers: BatakResponse['players'] = [
  {
    id: 0,
    isHuman: true,
    cardCount: 13,
    cards: [
      { design: 'SPADE' as const, value: 1 },
      { design: 'HEART' as const, value: 11 },
    ],
    bid: 5,
    roundScore: 0,
    cumulativeScore: 0,
    trickCount: 0,
    scoreBreakdown: { declarerBidPoints: 0, declarerBidPenalty: 0, defenderTricks: 0 },
  },
  {
    id: 1,
    isHuman: false,
    cardCount: 13,
    cards: [],
    bid: 0,
    roundScore: 0,
    cumulativeScore: 4,
    trickCount: 1,
    scoreBreakdown: { declarerBidPoints: 0, declarerBidPenalty: 0, defenderTricks: 0 },
  },
  {
    id: 2,
    isHuman: false,
    cardCount: 13,
    cards: [],
    bid: 0,
    roundScore: 0,
    cumulativeScore: 3,
    trickCount: 2,
    scoreBreakdown: { declarerBidPoints: 0, declarerBidPenalty: 0, defenderTricks: 0 },
  },
  {
    id: 3,
    isHuman: false,
    cardCount: 13,
    cards: [],
    bid: 0,
    roundScore: 0,
    cumulativeScore: -5,
    trickCount: 5,
    scoreBreakdown: { declarerBidPoints: 0, declarerBidPenalty: 0, defenderTricks: 0 },
  },
];

/** Base Batak state for {@link makeBatakState}. */
const baseBatakState: BatakResponse = {
  players: batakPlayers,
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  bidPlayerIdx: 0,
  declarerIdx: 0,
  highBid: 5,
  minLegalBid: 0,
  currentTrick: [],
  spadesBroken: false,
  gameEndFlag: false,
  winnerIdx: -1,
  leadPlayerIdx: 0,
  message: '',
  config: { cpuDifficulty: 1, maxRounds: 5 },
  validPlayIndices: [],
  playRejectCodes: [],
};

/**
 * Creates a {@link BatakResponse} with sensible defaults.
 */
export function makeBatakState(overrides?: Partial<BatakResponse>): BatakResponse {
  return { ...baseBatakState, ...overrides };
}

/** Base Two Ten Jack player data used by {@link makeTwoTenJackState}. */
const twoTenJackPlayers: TwoTenJackResponse['players'] = [
  {
    id: 0,
    isHuman: true,
    cardCount: 13,
    cards: [
      { design: 'SPADE' as const, value: 1 },
      { design: 'HEART' as const, value: 11 },
    ],
    roundScore: 0,
    cumulativeScore: 0,
    trickCount: 0,
    capturedPoints: 0,
  },
  {
    id: 1,
    isHuman: false,
    cardCount: 13,
    cards: [],
    roundScore: 0,
    cumulativeScore: 0,
    trickCount: 0,
    capturedPoints: 0,
  },
  {
    id: 2,
    isHuman: false,
    cardCount: 13,
    cards: [],
    roundScore: 0,
    cumulativeScore: 0,
    trickCount: 0,
    capturedPoints: 0,
  },
  {
    id: 3,
    isHuman: false,
    cardCount: 13,
    cards: [],
    roundScore: 0,
    cumulativeScore: 0,
    trickCount: 0,
    capturedPoints: 0,
  },
];

/** Base Two Ten Jack state used as the default for {@link makeTwoTenJackState}. */
const baseTwoTenJackState: TwoTenJackResponse = {
  players: twoTenJackPlayers,
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  declarerIdx: 0,
  trumpSuit: 1,
  currentTrick: [],
  gameEndFlag: false,
  winnerTeam: -1,
  leadPlayerIdx: 0,
  validPlayIndices: [0, 1],
  message: '',
  config: { cpuDifficulty: 1, pointLimit: 50 },
};

/**
 * Creates a {@link TwoTenJackResponse} with sensible defaults for tests.
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial TwoTenJackResponse fields to override.
 * @returns A complete TwoTenJackResponse suitable for use in tests.
 */
export function makeTwoTenJackState(overrides?: Partial<TwoTenJackResponse>): TwoTenJackResponse {
  return { ...baseTwoTenJackState, ...overrides };
}

/** Base Tressette game state (play phase, human's turn) for tests. */
const baseTressetteState: TressetteResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        { design: 'SPADE' as const, value: 3 },
        { design: 'DIAMOND' as const, value: 13 },
      ],
      trickCount: 0,
      teamId: 0,
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], trickCount: 0, teamId: 1 },
    { id: 2, isHuman: false, cardCount: 10, cards: [], trickCount: 0, teamId: 0 },
    { id: 3, isHuman: false, cardCount: 10, cards: [], trickCount: 0, teamId: 1 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  currentTrick: [],
  currentTrickThirds: 0,
  lastTrick: [],
  lastTrickWinner: -1,
  leadPlayerIdx: 0,
  teamScores: [0, 0],
  teamRoundThirds: [0, 0],
  playableIndices: [0, 1],
  handCardThirds: [1, 1],
  gameEndFlag: false,
  winnerTeam: -1,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 21 },
};

/**
 * Creates a Tressette game state for testing with sensible defaults.
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial TressetteResponse fields to override.
 * @returns A complete TressetteResponse suitable for use in tests.
 */
export function makeTressetteState(overrides?: Partial<TressetteResponse>): TressetteResponse {
  return { ...baseTressetteState, ...overrides };
}

/** Base Trappola state: a human Play turn. **9 cards each — the deck is 36, not 40.** */
const baseTrappolaState: TrappolaResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 9,
      cards: [
        { design: 'SPADE' as const, value: 1, points: 11 },
        { design: 'DIAMOND' as const, value: 13, points: 4 },
      ],
      trickCount: 0,
      teamId: 0,
    },
    { id: 1, isHuman: false, cardCount: 9, cards: [], trickCount: 0, teamId: 1 },
    { id: 2, isHuman: false, cardCount: 9, cards: [], trickCount: 0, teamId: 0 },
    { id: 3, isHuman: false, cardCount: 9, cards: [], trickCount: 0, teamId: 1 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  currentTrick: [],
  currentTrickThirds: 0,
  lastTrick: [],
  lastTrickWinner: -1,
  lastTrickThirds: 0,
  leadPlayerIdx: 0,
  teamScores: [0, 0],
  teamRoundThirds: [0, 0],
  playableIndices: [0, 1],
  gameEndFlag: false,
  winnerTeam: -1,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 21 },
};

/**
 * Creates a {@link TrappolaResponse} with sensible defaults (a human Play turn).
 *
 * @param overrides - Partial TrappolaResponse fields to override.
 * @returns A complete TrappolaResponse suitable for use in tests.
 */
export function makeTrappolaState(overrides?: Partial<TrappolaResponse>): TrappolaResponse {
  return { ...baseTrappolaState, ...overrides };
}

/** Base Madrasso state: a human Play turn with spades as the dealt trump. */
const baseMadrassoState: MadrassoResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        { design: 'SPADE' as const, value: 1, points: 11 },
        { design: 'DIAMOND' as const, value: 13, points: 4 },
      ],
      trickCount: 0,
      teamId: 0,
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], trickCount: 0, teamId: 1 },
    { id: 2, isHuman: false, cardCount: 10, cards: [], trickCount: 0, teamId: 0 },
    { id: 3, isHuman: false, cardCount: 10, cards: [], trickCount: 0, teamId: 1 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  currentTrick: [],
  lastTrick: [],
  lastTrickWinner: -1,
  leadPlayerIdx: 0,
  teamScores: [0, 0],
  // **整数点。** クローン元 (トレセッテ) の 1/3 点ではない。
  teamRoundPoints: [0, 0],
  // 配りで決まる切り札。トレセッテには無い概念。
  trumpSuit: 1,
  playableIndices: [0, 1],
  gameEndFlag: false,
  winnerTeam: -1,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 21 },
};

/**
 * Creates a {@link MadrassoResponse} with sensible defaults (a human Play turn).
 *
 * @param overrides - Partial MadrassoResponse fields to override.
 * @returns A complete MadrassoResponse suitable for use in tests.
 */
export function makeMadrassoState(overrides?: Partial<MadrassoResponse>): MadrassoResponse {
  return { ...baseMadrassoState, ...overrides };
}

/** Base Coinche state used as the default for {@link makeCoincheState}. Defaults to the auction. */
const baseCoincheState: CoincheResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 8,
      cards: [
        { design: 'SPADE' as const, value: 11 },
        { design: 'HEART' as const, value: 10 },
      ],
      team: 0,
      trickCount: 0,
    },
    { id: 1, isHuman: false, cardCount: 8, cards: [], team: 1, trickCount: 0 },
    { id: 2, isHuman: false, cardCount: 8, cards: [], team: 0, trickCount: 0 },
    { id: 3, isHuman: false, cardCount: 8, cards: [], team: 1, trickCount: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 0,
  currentPlayerIdx: 0,
  validPlays: [],
  bidPlayerIdx: 0,
  dealerIdx: 3,
  trumpSuit: 0,
  contractPoints: 0,
  multiplier: 1,
  double: 0,
  biddablePoints: [80, 90, 100, 110, 120, 130, 140, 150, 160, 250],
  makerTeam: 0,
  makerPlayerIdx: -1,
  currentTrick: [],
  teamScores: [0, 0],
  roundPoints: [0, 0],
  roundBeloteBonus: [0, 0],
  gameEndFlag: false,
  winnerTeam: -1,
  leadPlayerIdx: 0,
  message: '',
  config: { cpuDifficulty: 1, targetScore: 1000, dixDeDer: 10, enableBeloteRebelote: true },
};

/**
 * Creates a {@link CoincheResponse} with sensible defaults (the human on the
 * opening bid turn). Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial CoincheResponse fields to override.
 * @returns A complete CoincheResponse suitable for use in tests.
 */
export function makeCoincheState(overrides?: Partial<CoincheResponse>): CoincheResponse {
  return { ...baseCoincheState, ...overrides };
}

/** Base Schafkopf state used as the default for {@link makeSchafkopfState}. Defaults to a human Play turn. */
const baseSchafkopfState: SchafkopfResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 8,
      cards: [
        { design: 'SPADE' as const, value: 1 },
        { design: 'DIAMOND' as const, value: 13 },
      ],
      trickCount: 0,
      chips: 100,
      chipDelta: 0,
    },
    { id: 1, isHuman: false, cardCount: 8, cards: [], trickCount: 0, chips: 100, chipDelta: 0 },
    { id: 2, isHuman: false, cardCount: 8, cards: [], trickCount: 0, chips: 100, chipDelta: 0 },
    { id: 3, isHuman: false, cardCount: 8, cards: [], trickCount: 0, chips: 100, chipDelta: 0 },
  ],
  phase: 2,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  currentTrick: [],
  pickerIdx: 0,
  contract: 0,
  soloSuit: 0,
  beatableContracts: [],
  partnerIdx: -1,
  calledSuit: 1,
  partnerRevealed: false,
  passCount: 0,
  callableSuits: [],
  playableIndices: [0, 1],
  roundPickerPoints: 0,
  roundPickerPointsTeamTotal: true,
  pickerTargetPoints: 61,
  roundMultiplier: 1,
  roundPickerWon: false,
  gameEndFlag: false,
  winnerIdx: -1,
  message: '',
  config: { cpuDifficulty: 1, baseChips: 1, startChips: 100, targetChips: 200 },
};

/**
 * Creates a {@link SchafkopfResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial SchafkopfResponse fields to override.
 * @returns A complete SchafkopfResponse suitable for use in tests.
 */
export function makeSchafkopfState(overrides?: Partial<SchafkopfResponse>): SchafkopfResponse {
  return { ...baseSchafkopfState, ...overrides };
}

/** Base Sheepshead state used as the default for {@link makeSheepsheadState}. Defaults to a human Play turn. */
const baseSheepsheadState: SheepsheadResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 6,
      cards: [
        { design: 'SPADE' as const, value: 1 },
        { design: 'DIAMOND' as const, value: 13 },
      ],
      trickCount: 0,
      chips: 100,
    },
    { id: 1, isHuman: false, cardCount: 6, cards: [], trickCount: 0, chips: 100 },
    { id: 2, isHuman: false, cardCount: 6, cards: [], trickCount: 0, chips: 100 },
    { id: 3, isHuman: false, cardCount: 6, cards: [], trickCount: 0, chips: 100 },
    { id: 4, isHuman: false, cardCount: 6, cards: [], trickCount: 0, chips: 100 },
  ],
  phase: 3,
  roundNumber: 1,
  trickNumber: 1,
  lastTrickWinner: -1,
  completedTrickCount: 0,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 4,
  currentTrick: [],
  blindCount: 0,
  buried: [],
  pickerIdx: 0,
  partnerIdx: -1,
  calledSuit: 1,
  partnerRevealed: false,
  passCount: 0,
  callableSuits: [],
  playableIndices: [0, 1],
  roundPickerPoints: 0,
  livePickerPoints: 0,
  liveDefenderPoints: 120,
  roundMultiplier: 1,
  roundPickerWon: false,
  gameEndFlag: false,
  winnerIdx: -1,
  message: '',
  config: { cpuDifficulty: 1, baseChips: 1, startChips: 100, targetChips: 200 },
};

/**
 * Creates a {@link SheepsheadResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial SheepsheadResponse fields to override.
 * @returns A complete SheepsheadResponse suitable for use in tests.
 */
export function makeSheepsheadState(overrides?: Partial<SheepsheadResponse>): SheepsheadResponse {
  return { ...baseSheepsheadState, ...overrides };
}

/** Base Mus state used as the default for {@link makeMusState}. Defaults to a human Grande bet turn. */
const baseMusState: MusResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 4,
      cards: [
        { design: 'SPADE' as const, value: 1 },
        { design: 'CLOVER' as const, value: 12 },
        { design: 'HEART' as const, value: 12 },
        { design: 'DIAMOND' as const, value: 7 },
      ],
      teamScore: 5,
    },
    { id: 1, isHuman: false, cardCount: 4, cards: [], teamScore: 3 },
    { id: 2, isHuman: false, cardCount: 4, cards: [], teamScore: 5 },
    { id: 3, isHuman: false, cardCount: 4, cards: [], teamScore: 3 },
  ],
  phase: 2,
  roundNumber: 1,
  manoIdx: 0,
  betTeam: -1,
  pendingStake: 0,
  lastBettorTeam: -1,
  musTurn: 0,
  discardTurn: 0,
  musCycle: 0,
  amarrakos: [5, 3],
  results: [
    { kind: 0, stake: 0, team: -1 },
    { kind: 1, stake: 0, team: -1 },
    { kind: 2, stake: 0, team: -1 },
    { kind: 3, stake: 0, team: -1 },
  ],
  gameEndFlag: false,
  winnerTeam: -1,
  humanTeam: 0,
  isHumanTurn: true,
  canPaso: true,
  canEnvido: true,
  canOrdago: true,
  canQuiero: false,
  canNoQuiero: false,
  message: '',
  config: { cpuDifficulty: 1, targetAmarrakos: 40 },
};

/**
 * Creates a {@link MusResponse} with sensible defaults (a human Grande bet turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial MusResponse fields to override.
 * @returns A complete MusResponse suitable for use in tests.
 */
export function makeMusState(overrides?: Partial<MusResponse>): MusResponse {
  return { ...baseMusState, ...overrides };
}

/** Base Doppelkopf state used as the default for {@link makeDoppelkopfState}. Defaults to a human Play turn. */
const baseDoppelkopfState: DoppelkopfResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 12,
      cards: [
        { design: 'HEART' as const, value: 10 },
        { design: 'DIAMOND' as const, value: 13 },
      ],
      trickCount: 0,
      chips: 20,
      isRe: false,
      teamKnown: true,
    },
    { id: 1, isHuman: false, cardCount: 12, cards: [], trickCount: 0, chips: 20, isRe: false, teamKnown: false },
    { id: 2, isHuman: false, cardCount: 12, cards: [], trickCount: 0, chips: 20, isRe: false, teamKnown: false },
    { id: 3, isHuman: false, cardCount: 12, cards: [], trickCount: 0, chips: 20, isRe: false, teamKnown: false },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  currentTrick: [],
  reTeam: [false, false, false, false],
  soloRe: false,
  teamsRevealed: false,
  reAnnounced: false,
  kontraAnnounced: false,
  canAnnounce: true,
  youAreRe: true,
  playableIndices: [0, 1],
  roundRePoints: 0,
  liveRePoints: 0,
  liveKontraPoints: 0,
  roundReWon: false,
  roundGamePoints: 0,
  roundScoreHistory: [],
  gameEndFlag: false,
  winnerIdx: -1,
  message: '',
  config: { cpuDifficulty: 1, baseChips: 2, startChips: 20, targetChips: 40 },
};

/**
 * Creates a {@link DoppelkopfResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial DoppelkopfResponse fields to override.
 * @returns A complete DoppelkopfResponse suitable for use in tests.
 */
export function makeDoppelkopfState(overrides?: Partial<DoppelkopfResponse>): DoppelkopfResponse {
  return { ...baseDoppelkopfState, ...overrides };
}

/** Base Tute state used as the default for {@link makeTuteState}. Defaults to a human Play turn. */
const baseTuteState: TuteResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      teamScore: 0,
      teamId: 0,
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], trickCount: 0, teamScore: 0, teamId: 1 },
    { id: 2, isHuman: false, cardCount: 10, cards: [], trickCount: 0, teamScore: 0, teamId: 0 },
    { id: 3, isHuman: false, cardCount: 10, cards: [], trickCount: 0, teamScore: 0, teamId: 1 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  trumpSuit: 4,
  currentTrick: [],
  declaredSuits: [false, false, false, false, false],
  teamScores: [0, 0],
  roundTeamPoints: [0, 0],
  lastTrickBonusTeam: -1,
  lastTrickBonusPoints: 10,
  canDeclareMarriage: false,
  canDeclareTute: false,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 121 },
};

/**
 * Creates a {@link TuteResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial TuteResponse fields to override.
 * @returns A complete TuteResponse suitable for use in tests.
 */
export function makeTuteState(overrides?: Partial<TuteResponse>): TuteResponse {
  return { ...baseTuteState, ...overrides };
}

/** Base Sueca state used as the default for {@link makeSuecaState}. Defaults to a human Play turn. */
const baseSuecaState: SuecaResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      team: 0,
      teamGamePoints: 0,
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], trickCount: 0, team: 1, teamGamePoints: 0 },
    { id: 2, isHuman: false, cardCount: 10, cards: [], trickCount: 0, team: 0, teamGamePoints: 0 },
    { id: 3, isHuman: false, cardCount: 10, cards: [], trickCount: 0, team: 1, teamGamePoints: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  trumpSuit: 4,
  currentTrick: [],
  teamGamePoints: [0, 0],
  roundCardPoints: [0, 0],
  roundWinnerTeam: -1,
  roundGamePoints: 0,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetGamePoints: 4 },
};

/**
 * Creates a {@link SuecaResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial SuecaResponse fields to override.
 * @returns A complete SuecaResponse suitable for use in tests.
 */
export function makeSuecaState(overrides?: Partial<SuecaResponse>): SuecaResponse {
  return { ...baseSuecaState, ...overrides };
}

/** Base Klaverjas state used as the default for {@link makeKlaverjasState}. Defaults to a human Play turn. */
const baseKlaverjasState: KlaverjasResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 8,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      teamScore: 0,
    },
    { id: 1, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0 },
    { id: 2, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0 },
    { id: 3, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  trumpSuit: 4,
  currentTrick: [],
  currentTrickPoints: 0,
  lastTrickTeam: -1,
  lastTrickPoints: 0,
  lastTrickBonus: 0,
  teamScores: [0, 0],
  roundCardPoints: [0, 0],
  roundRoem: [0, 0],
  roundPlayerRoem: [0, 0, 0, 0],
  playableIndices: [0, 1, 2],
  playRejectCodes: [],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 1501 },
};

/**
 * Creates a {@link KlaverjasResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial KlaverjasResponse fields to override.
 * @returns A complete KlaverjasResponse suitable for use in tests.
 */
export function makeKlaverjasState(overrides?: Partial<KlaverjasResponse>): KlaverjasResponse {
  return { ...baseKlaverjasState, ...overrides };
}

/** Base Manille state used as the default for {@link makeManilleState}. Defaults to a human Play turn. */
const baseManilleState: ManilleResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 8,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      teamScore: 0,
    },
    { id: 1, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0 },
    { id: 2, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0 },
    { id: 3, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  trumpSuit: 4,
  currentTrick: [],
  teamScores: [0, 0],
  trickCardPoints: 0,
  roundCardPoints: [0, 0],
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 101 },
};

/**
 * Creates a {@link ManilleResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial ManilleResponse fields to override.
 * @returns A complete ManilleResponse suitable for use in tests.
 */
export function makeManilleState(overrides?: Partial<ManilleResponse>): ManilleResponse {
  return { ...baseManilleState, ...overrides };
}

/** Base Sedma state used as the default for {@link makeSedmaState}. Defaults to a human Play turn. No trump suit. */
const baseSedmaState: SedmaResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 8,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      teamScore: 0,
    },
    { id: 1, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0 },
    { id: 2, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0 },
    { id: 3, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  currentTrick: [],
  teamScores: [0, 0],
  roundCardPoints: [0, 0],
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 101 },
};

/**
 * Creates a {@link SedmaResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial SedmaResponse fields to override.
 * @returns A complete SedmaResponse suitable for use in tests.
 */
export function makeSedmaState(overrides?: Partial<SedmaResponse>): SedmaResponse {
  return { ...baseSedmaState, ...overrides };
}

/** Base Mariáš state used as the default for {@link makeMariasState}. Defaults to a human Play turn. */
const baseMariasState: MariasResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isSoloist: true,
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], trickCount: 0, score: 0, isSoloist: false },
    { id: 2, isHuman: false, cardCount: 10, cards: [], trickCount: 0, score: 0, isSoloist: false },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 2,
  soloistIdx: 0,
  trumpSuit: 3,
  currentTrick: [],
  playerScores: [0, 0, 0],
  roundCardPoints: [0, 0, 0],
  roundMarriage: [0, 0, 0],
  roundMarriageSuits: [[], [], []],
  lastTrickWinner: -1,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 10 },
};

/**
 * Creates a {@link MariasResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial MariasResponse fields to override.
 * @returns A complete MariasResponse suitable for use in tests.
 */
export function makeMariasState(overrides?: Partial<MariasResponse>): MariasResponse {
  return { ...baseMariasState, ...overrides };
}

/** Base King state used as the default for {@link makeKingState}. Defaults to a human Play turn. */
const baseKingState: KingResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 13,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      totalScore: 0,
    },
    { id: 1, isHuman: false, cardCount: 13, cards: [], trickCount: 0, totalScore: 0 },
    { id: 2, isHuman: false, cardCount: 13, cards: [], trickCount: 0, totalScore: 0 },
    { id: 3, isHuman: false, cardCount: 13, cards: [], trickCount: 0, totalScore: 0 },
  ],
  phase: 'play',
  dealNumber: 0,
  totalDeals: 7,
  dealerIdx: 0,
  currentTurn: 0,
  currentContract: 0,
  trumpSuit: -1,
  trickNumber: 1,
  currentTrick: [],
  lastTrick: [],
  lastTrickWinner: -1,
  usedContracts: [false, false, false, false, false, false, false],
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  config: { cpuDifficulty: 1 },
  roundWinners: [],
  lastDealDetail: null,
  dealHistory: [],
  isHumanTurn: true,
  hint: null,
  message: '',
};

/**
 * Creates a {@link KingResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial KingResponse fields to override.
 * @returns A complete KingResponse suitable for use in tests.
 */
export function makeKingState(overrides?: Partial<KingResponse>): KingResponse {
  return { ...baseKingState, ...overrides };
}

/** Base Tysiąc state used as the default for {@link makeTysiacState}. Defaults to a human Play turn. */
const baseTysiacState: TysiacResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 7,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isDeclarer: true,
    },
    { id: 1, isHuman: false, cardCount: 7, cards: [], trickCount: 0, score: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 7, cards: [], trickCount: 0, score: 0, isDeclarer: false },
  ],
  phase: 2,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 2,
  forehandIdx: 0,
  declarerIdx: 0,
  talonRecipientIdx: 1,
  contract: 100,
  currentBid: 100,
  trumpSuit: 3,
  currentTrick: [],
  playerScores: [0, 0, 0],
  roundCardPoints: [0, 0, 0],
  roundMarriage: [0, 0, 0],
  lastTrickWinner: -1,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 1000 },
};

/**
 * Creates a {@link TysiacResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial TysiacResponse fields to override.
 * @returns A complete TysiacResponse suitable for use in tests.
 */
export function makeTysiacState(overrides?: Partial<TysiacResponse>): TysiacResponse {
  return { ...baseTysiacState, ...overrides };
}

/** Base Marjapussi state used as the default for {@link makeMarjapussiState}. Defaults to a human Play turn. */
const baseMarjapussiState: MarjapussiResponse = {
  players: [
    {
      id: 0,
      teamId: 0,
      isHuman: true,
      cardCount: 8,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
        { design: 'SPADE' as const, value: 10 },
        { design: 'CLOVER' as const, value: 11 },
        { design: 'CLOVER' as const, value: 9 },
        { design: 'DIAMOND' as const, value: 8 },
        { design: 'DIAMOND' as const, value: 7 },
      ],
      trickCount: 0,
      score: 0,
    },
    { id: 1, teamId: 1, isHuman: false, cardCount: 8, cards: [], trickCount: 0, score: 0 },
    { id: 2, teamId: 0, isHuman: false, cardCount: 8, cards: [], trickCount: 0, score: 0 },
    { id: 3, teamId: 1, isHuman: false, cardCount: 8, cards: [], trickCount: 0, score: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 0,
  trumpSuit: 0,
  currentTrick: [],
  teamScores: [0, 0],
  playerScores: [0, 0, 0, 0],
  roundCardPoints: [0, 0],
  roundMarriage: [0, 0],
  pussiCount: 4,
  pussiPoints: 0,
  pussiWinnerTeam: -1,
  lastTrickWinner: -1,
  playableIndices: [0, 1, 2, 3, 4, 5, 6, 7],
  gameEndFlag: false,
  winnerPlayer: -1,
  winnerTeam: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 500 },
};

/**
 * Creates a {@link MarjapussiResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial MarjapussiResponse fields to override.
 * @returns A complete MarjapussiResponse suitable for use in tests.
 */
export function makeMarjapussiState(overrides?: Partial<MarjapussiResponse>): MarjapussiResponse {
  return { ...baseMarjapussiState, ...overrides };
}

/** Base Calabresella state used as the default for {@link makeCalabresellaState}. Defaults to a human Play turn. */
const baseCalabresellaState: CalabresellaResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 12,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isSoloist: true,
      roundThirds: 0,
    },
    { id: 1, isHuman: false, cardCount: 12, cards: [], trickCount: 0, score: 0, isSoloist: false, roundThirds: 0 },
    { id: 2, isHuman: false, cardCount: 12, cards: [], trickCount: 0, score: 0, isSoloist: false, roundThirds: 0 },
  ],
  phase: 2,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  currentBidderIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 2,
  forehandIdx: 0,
  soloistIdx: 0,
  winningBid: 1,
  highestBid: 1,
  currentTrick: [],
  playerScores: [0, 0, 0],
  roundThirds: [0, 0, 0],
  roundScoreChanges: [0, 0, 0],
  soloistWon: false,
  lastTrickWinner: -1,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 21 },
};

/**
 * Creates a {@link CalabresellaResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial CalabresellaResponse fields to override.
 * @returns A complete CalabresellaResponse suitable for use in tests.
 */
export function makeCalabresellaState(overrides?: Partial<CalabresellaResponse>): CalabresellaResponse {
  return { ...baseCalabresellaState, ...overrides };
}

/** Base Ombre state used as the default for {@link makeOmbreState}. Defaults to a human Play turn (trump = ♠, human is Ombre). */
const baseOmbreState: OmbreResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 9,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isOmbre: true,
    },
    { id: 1, isHuman: false, cardCount: 9, cards: [], trickCount: 0, score: 0, isOmbre: false },
    { id: 2, isHuman: false, cardCount: 9, cards: [], trickCount: 0, score: 0, isOmbre: false },
  ],
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  currentBidderIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 2,
  forehandIdx: 0,
  ombreIdx: 0,
  winningBid: 1,
  highestBid: 1,
  bids: [1, 0, 0],
  bidActed: [true, false, false],
  bidTrump: [1, -1, -1],
  highestBidderIdx: 0,
  trumpSuit: 1,
  currentTrick: [],
  playerScores: [0, 0, 0],
  playerScoreDeltas: [0, 0, 0],
  lastTrickWinner: -1,
  outcome: 0,
  result: 0,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  isHumanBidTurn: false,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetRounds: 5 },
};

/**
 * Creates an {@link OmbreResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial OmbreResponse fields to override.
 * @returns A complete OmbreResponse suitable for use in tests.
 */
export function makeOmbreState(overrides?: Partial<OmbreResponse>): OmbreResponse {
  return { ...baseOmbreState, ...overrides };
}

/** Base Quadrille state: a human Play turn on a settled king call (trump = ♠, human is the Quadrille). */
const baseQuadrilleState: QuadrilleResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isQuadrille: true,
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], trickCount: 0, score: 0, isQuadrille: false },
    { id: 2, isHuman: false, cardCount: 10, cards: [], trickCount: 0, score: 0, isQuadrille: false },
    { id: 3, isHuman: false, cardCount: 10, cards: [], trickCount: 0, score: 0, isQuadrille: false },
  ],
  phase: 2, // QuadrillePhase.PLAY — one higher than Ombre's, because of KING_CALL
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  currentBidderIdx: 0,
  bids: [0, 0, 0, 0],
  bidActed: [false, false, false, false],
  bidTrump: [-1, -1, -1, -1],
  leadPlayerIdx: 0,
  dealerIdx: 3,
  forehandIdx: 0,
  quadrilleIdx: 0,
  winningBid: 1,
  trumpSuit: 1,
  currentTrick: [],
  playerScores: [0, 0, 0, 0],
  lastTrickWinner: -1,
  outcome: 0,
  result: 0,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  isHumanBidTurn: false,
  isHumanKingCallTurn: false,
  calledKingSuit: 3,
  callableKingSuits: [],
  // **相方は伏せたまま。** 呼ばれた王が場に出るまで -1。
  partnerIdx: -1,
  roiSeul: false,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetRounds: 5 },
};

/**
 * Creates a {@link QuadrilleResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial QuadrilleResponse fields to override.
 * @returns A complete QuadrilleResponse suitable for use in tests.
 */
export function makeQuadrilleState(overrides?: Partial<QuadrilleResponse>): QuadrilleResponse {
  return { ...baseQuadrilleState, ...overrides };
}

/** Base German Solo state used as the default for {@link makeGermanSoloState}. Defaults to a human Play turn (declarer, Solo contract, trump = ♠). */
const baseGermanSoloState: GermanSoloResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 8,
      cards: [
        { design: 'CLOVER' as const, value: 12 },
        { design: 'SPADE' as const, value: 7 },
        { design: 'HEART' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isDeclarer: true,
    },
    { id: 1, isHuman: false, cardCount: 8, cards: [], trickCount: 0, score: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 8, cards: [], trickCount: 0, score: 0, isDeclarer: false },
    { id: 3, isHuman: false, cardCount: 8, cards: [], trickCount: 0, score: 0, isDeclarer: false },
  ],
  phase: 2, // GermanSoloPhase.PLAY — one higher than Ombre's, because of ACE_CALL
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  currentBidderIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  forehandIdx: 0,
  declarerIdx: 0,
  winningBid: 3,
  highestBid: 3,
  biddableBids: [],
  requiredTricks: 5,
  declarerTricks: 0,
  defenderTricks: 0,
  trumpSuit: 1,
  currentTrick: [],
  playerScores: [0, 0, 0, 0],
  playerScoreDeltas: [0, 0, 0, 0],
  lastTrickWinner: -1,
  outcome: 0,
  result: 0,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  isHumanBidTurn: false,
  isHumanAceCallTurn: false,
  calledAceSuit: -1,
  callableAceSuits: [],
  // **相方は伏せたまま。** 呼ばれたエースが場に出るまで -1。
  partnerIdx: -1,
  playsAlone: true,
  hint: null,
  hintAceSuit: 0,
  message: '',
  config: { cpuDifficulty: 1, targetRounds: 5 },
};

/**
 * Creates a {@link GermanSoloResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial GermanSoloResponse fields to override.
 * @returns A complete GermanSoloResponse suitable for use in tests.
 */
export function makeGermanSoloState(overrides?: Partial<GermanSoloResponse>): GermanSoloResponse {
  return { ...baseGermanSoloState, ...overrides };
}

/** Base Gleek state used as the default for {@link makeGleekState}. Defaults to a human Play turn as the buyer, trump = ♥. */
const baseGleekState: GleekResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 12,
      cards: [
        { design: 'HEART' as const, value: 1 },
        { design: 'HEART' as const, value: 11 },
        { design: 'SPADE' as const, value: 13 },
      ],
      trickCount: 0,
      score: 0,
      isBuyer: true,
      bid: 14,
      passed: false,
      trickPoints: 0,
      ruff: 31,
      ruffSuit: 3,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 12,
      cards: [],
      trickCount: 0,
      score: 0,
      isBuyer: false,
      bid: 12,
      passed: true,
      trickPoints: 0,
      ruff: 24,
      ruffSuit: 1,
    },
    {
      id: 2,
      isHuman: false,
      cardCount: 12,
      cards: [],
      trickCount: 0,
      score: 0,
      isBuyer: false,
      bid: 0,
      passed: true,
      trickPoints: 0,
      ruff: 20,
      ruffSuit: 2,
    },
  ],
  phase: 2, // GleekPhase.PLAY
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  currentBidderIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 2,
  elderIdx: 0,
  buyerIdx: 0,
  winningBid: 14,
  highestBid: 14,
  nextBidAmount: 16,
  trumpSuit: 3,
  turnUp: { design: 'HEART' as const, value: 4 },
  currentTrick: [],
  playerScores: [0, 0, 0],
  roundDelta: [0, 0, 0],
  roundBreakdown: { bid: [0, 0, 0], ruff: [0, 0, 0], meld: [0, 0, 0], trick: [0, 0, 0] },
  discardCount: 7,
  ruffWinnerIdx: 0,
  melds: [],
  dealPoints: 0,
  par: 0,
  lastTrickWinner: -1,
  result: 0,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  isHumanBidTurn: false,
  isHumanDiscardTurn: false,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetRounds: 5 },
};

/**
 * Creates a {@link GleekResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial GleekResponse fields to override.
 * @returns A complete GleekResponse suitable for use in tests.
 */
export function makeGleekState(overrides?: Partial<GleekResponse>): GleekResponse {
  return { ...baseGleekState, ...overrides };
}

/** Base Ulti state used as the default for {@link makeUltiState}. Defaults to a human Play turn (declarer, Party contract, trump = ♠). */
const baseUltiState: UltiResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      cardPoints: 0,
      coins: 0,
      isDeclarer: true,
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], trickCount: 0, cardPoints: 0, coins: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 10, cards: [], trickCount: 0, cardPoints: 0, coins: 0, isDeclarer: false },
  ],
  phase: 2,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 2,
  declarerIdx: 0,
  contract: 1,
  contractRequirement: 61,
  trumpSuit: 1,
  talonCount: 0,
  talonTaken: true,
  discardCount: 2,
  currentTrick: [],
  playerCoins: [0, 0, 0],
  lastDealCoins: [0, 0, 0],
  lastTrickWinner: -1,
  outcome: 0,
  result: 0,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  isHumanBidTurn: false,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetRounds: 5 },
};

/**
 * Creates a {@link UltiResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial UltiResponse fields to override.
 * @returns A complete UltiResponse suitable for use in tests.
 */
export function makeUltiState(overrides?: Partial<UltiResponse>): UltiResponse {
  return { ...baseUltiState, ...overrides };
}

/** Base French Tarot state used as the default for {@link makeFrenchTarotState}. Defaults to a human Play turn (declarer, Petite contract). */
const baseFrenchTarotState: FrenchTarotResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 18,
      cards: [
        { design: 'HEART' as const, value: 13, glyph: '♥', label: 'D', color: 'red', deck: 'tarot' },
        { design: 'SPADE' as const, value: 14, glyph: '♠', label: 'R', color: 'black', deck: 'tarot' },
        { design: 'CLOVER' as const, value: 1, glyph: '♣', label: '1', color: 'black', deck: 'tarot' },
        { design: 'JOKER' as const, value: 21, glyph: '✦', label: '21', color: 'purple', deck: 'tarot' },
        { design: 'JOKER' as const, value: 0, glyph: '★', label: 'Excuse', color: 'gold', deck: 'tarot' },
      ],
      trickCount: 0,
      bouts: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: true,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 18,
      cards: [],
      trickCount: 0,
      bouts: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
    },
    {
      id: 2,
      isHuman: false,
      cardCount: 18,
      cards: [],
      trickCount: 0,
      bouts: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
    },
    {
      id: 3,
      isHuman: false,
      cardCount: 18,
      cards: [],
      trickCount: 0,
      bouts: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
    },
  ],
  phase: 2,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  bidPlayerIdx: 0,
  highestBid: 1,
  highestBidder: 0,
  declarerIdx: 0,
  contract: 1,
  chienCount: 6,
  chien: [],
  chienRevealed: false,
  stashOwner: 0,
  currentTrick: [],
  trickHalfPoints: 0,
  trickBouts: 0,
  playerScores: [0, 0, 0, 0],
  lastTrickWinner: -1,
  outcome: 0,
  declarerCaptured: 0,
  target: 56,
  petitAuBoutDelta: 0,
  result: 0,
  playableIndices: [0, 1, 2, 3, 4],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  isHumanBidTurn: false,
  isHumanDiscard: false,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetDeals: 5 },
};

/**
 * Creates a {@link FrenchTarotResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial FrenchTarotResponse fields to override.
 * @returns A complete FrenchTarotResponse suitable for use in tests.
 */
export function makeFrenchTarotState(overrides?: Partial<FrenchTarotResponse>): FrenchTarotResponse {
  return { ...baseFrenchTarotState, ...overrides };
}

/** Base Scarto state used as the default for {@link makeScartoState}. Defaults to a human Play turn. */
const baseScartoState: ScartoResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 25,
      cards: [
        { design: 'HEART' as const, value: 13, glyph: '♥', label: 'D', color: 'red', deck: 'tarot' },
        { design: 'SPADE' as const, value: 14, glyph: '♠', label: 'R', color: 'black', deck: 'tarot' },
        { design: 'CLOVER' as const, value: 4, glyph: '♣', label: '4', color: 'black', deck: 'tarot' },
        { design: 'JOKER' as const, value: 21, glyph: '✦', label: '21', color: 'purple', deck: 'tarot' },
        { design: 'JOKER' as const, value: 0, glyph: '★', label: 'Excuse', color: 'gold', deck: 'tarot' },
      ],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDealer: false,
    },
    { id: 1, isHuman: false, cardCount: 25, cards: [], trickCount: 0, cardPoints: 0, score: 0, isDealer: false },
    { id: 2, isHuman: false, cardCount: 25, cards: [], trickCount: 0, cardPoints: 0, score: 0, isDealer: true },
  ],
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 2,
  scartoCount: 3,
  currentTrick: [],
  playerScores: [0, 0, 0],
  dealScores: [0, 0, 0],
  lastTrickWinner: -1,
  outcome: 0,
  result: 0,
  playableIndices: [0, 1, 2, 3, 4],
  discardableIndices: [],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  isHumanScarto: false,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetDeals: 5 },
};

/**
 * Creates a {@link ScartoResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial ScartoResponse fields to override.
 * @returns A complete ScartoResponse suitable for use in tests.
 */
export function makeScartoState(overrides?: Partial<ScartoResponse>): ScartoResponse {
  return { ...baseScartoState, ...overrides };
}

/** Base Tarocco Piemontese state used as the default for {@link makePiedmonteseTarotState}. Defaults to a human Play turn at a four-handed table. */
const basePiedmonteseTarotState: PiedmonteseTarotResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 19,
      cards: [
        { design: 'HEART' as const, value: 13, glyph: '♥', label: 'D', color: 'red', deck: 'tarot' },
        { design: 'SPADE' as const, value: 14, glyph: '♠', label: 'R', color: 'black', deck: 'tarot' },
        { design: 'CLOVER' as const, value: 4, glyph: '♣', label: '4', color: 'black', deck: 'tarot' },
        { design: 'JOKER' as const, value: 21, glyph: '✦', label: '21', color: 'purple', deck: 'tarot' },
        { design: 'JOKER' as const, value: 0, glyph: '★', label: 'Matto', color: 'gold', deck: 'tarot' },
      ],
      trickCount: 0,
      cardThirds: 0,
      scartoThirds: 0,
      cardPoints: '0',
      score: 0,
      isDealer: false,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 19,
      cards: [],
      trickCount: 0,
      cardThirds: 0,
      scartoThirds: 0,
      cardPoints: '0',
      score: 0,
      isDealer: false,
    },
    {
      id: 2,
      isHuman: false,
      cardCount: 19,
      cards: [],
      trickCount: 0,
      cardThirds: 0,
      scartoThirds: 0,
      cardPoints: '0',
      score: 0,
      isDealer: false,
    },
    {
      id: 3,
      isHuman: false,
      cardCount: 19,
      cards: [],
      trickCount: 0,
      cardThirds: 0,
      scartoThirds: 0,
      cardPoints: '0',
      score: 0,
      isDealer: true,
    },
  ],
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  trickCount: 19,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  scartoCount: 2,
  scartoCards: [],
  talonSize: 2,
  currentTrick: [],
  completedTricks: [],
  playerScores: [0, 0, 0, 0],
  dealScores: [0, 0, 0, 0],
  dealScoreHistory: [],
  lastTrickWinner: -1,
  outcome: 0,
  result: 0,
  playableIndices: [0, 1, 2, 3, 4],
  discardableIndices: [],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  isHumanScarto: false,
  hint: null,
  message: '',
  config: { seats: 4, cpuDifficulty: 1, targetDeals: 4 },
};

/**
 * Creates a {@link PiedmonteseTarotResponse} with sensible defaults (a human
 * Play turn at a four-handed table). Any field can be overridden.
 *
 * @param overrides - Partial PiedmonteseTarotResponse fields to override.
 * @returns A complete PiedmonteseTarotResponse suitable for use in tests.
 */
export function makePiedmonteseTarotState(overrides?: Partial<PiedmonteseTarotResponse>): PiedmonteseTarotResponse {
  return { ...basePiedmonteseTarotState, ...overrides };
}

/** Base Königrufen state used as the default for {@link makeKoenigrufenState}. Defaults to a human Play turn (declarer, Rufer contract). */
const baseKoenigrufenState: KoenigrufenResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 12,
      cards: [
        { design: 'HEART' as const, value: 8, glyph: '♥', label: 'K', color: 'red', deck: 'tarot' },
        { design: 'SPADE' as const, value: 5, glyph: '♠', label: 'J', color: 'black', deck: 'tarot' },
        { design: 'CLOVER' as const, value: 3, glyph: '♣', label: '3', color: 'black', deck: 'tarot' },
        { design: 'JOKER' as const, value: 21, glyph: '✦', label: '21', color: 'purple', deck: 'tarot' },
        { design: 'JOKER' as const, value: 0, glyph: '★', label: 'Sküs', color: 'gold', deck: 'tarot' },
      ],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: true,
      isPartner: false,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 12,
      cards: [],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
      isPartner: false,
    },
    {
      id: 2,
      isHuman: false,
      cardCount: 12,
      cards: [],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
      isPartner: false,
    },
    {
      id: 3,
      isHuman: false,
      cardCount: 12,
      cards: [],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
      isPartner: false,
    },
  ],
  phase: 3,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  bidPlayerIdx: 0,
  highestBid: 1,
  highestBidder: 0,
  declarerIdx: 0,
  contract: 1,
  calledKing: 4,
  partnerIdx: -1,
  partnerRevealed: false,
  talonCount: 6,
  talon: [],
  stashOwner: 0,
  currentTrick: [],
  playerScores: [0, 0, 0, 0],
  lastTrickWinner: -1,
  outcome: 0,
  teamPoints: 0,
  result: 0,
  discardableIndices: [0, 1, 2, 3, 4, 5],
  playableIndices: [0, 1, 2, 3, 4],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  isHumanBidTurn: false,
  isHumanCall: false,
  isHumanDiscard: false,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetDeals: 5 },
};

/**
 * Creates a {@link KoenigrufenResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial KoenigrufenResponse fields to override.
 * @returns A complete KoenigrufenResponse suitable for use in tests.
 */
export function makeKoenigrufenState(overrides?: Partial<KoenigrufenResponse>): KoenigrufenResponse {
  return { ...baseKoenigrufenState, ...overrides };
}

/** Base Cego state used as the default for {@link makeCegoState}. Defaults to a human Play turn (declarer, Cego contract). */
const baseCegoState: CegoResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 11,
      cards: [
        { design: 'HEART' as const, value: 8, glyph: '♥', label: 'K', color: 'red', deck: 'tarot' },
        { design: 'SPADE' as const, value: 5, glyph: '♠', label: 'J', color: 'black', deck: 'tarot' },
        { design: 'CLOVER' as const, value: 3, glyph: '♣', label: '3', color: 'black', deck: 'tarot' },
        { design: 'JOKER' as const, value: 21, glyph: '✦', label: '21', color: 'purple', deck: 'tarot' },
        { design: 'JOKER' as const, value: 0, glyph: '★', label: 'Sküs', color: 'gold', deck: 'tarot' },
      ],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: true,
    },
    { id: 1, isHuman: false, cardCount: 11, cards: [], trickCount: 0, cardPoints: 0, score: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 11, cards: [], trickCount: 0, cardPoints: 0, score: 0, isDeclarer: false },
    { id: 3, isHuman: false, cardCount: 11, cards: [], trickCount: 0, cardPoints: 0, score: 0, isDeclarer: false },
  ],
  phase: 3,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  bidPlayerIdx: 0,
  highestBid: 1,
  highestBidder: 0,
  declarerIdx: 0,
  declarerTargetPoints: 54,
  totalCardPoints: 106,
  contract: 1,
  contractType: 1,
  blindCount: 10,
  blind: [],
  stashOwner: 0,
  currentTrick: [],
  playerScores: [0, 0, 0, 0],
  lastTrickWinner: -1,
  outcome: 0,
  result: 0,
  playableIndices: [0, 1, 2, 3, 4],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  isHumanBidTurn: false,
  isHumanContract: false,
  isHumanExchange: false,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetDeals: 5 },
};

/**
 * Creates a {@link CegoResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial CegoResponse fields to override.
 * @returns A complete CegoResponse suitable for use in tests.
 */
export function makeCegoState(overrides?: Partial<CegoResponse>): CegoResponse {
  return { ...baseCegoState, ...overrides };
}

/** Base Watten state used as the default for {@link makeWattenState}. Defaults to a human Play turn (Schlag = K, critical suit = ♥, human leads). */
const baseWattenState: WattenResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 5,
      cards: [
        { design: 'HEART' as const, value: 13 },
        { design: 'DIAMOND' as const, value: 7 },
        { design: 'SPADE' as const, value: 1 },
      ],
      team: 0,
      trickCount: 0,
    },
    { id: 1, isHuman: false, cardCount: 5, cards: [], team: 1, trickCount: 0 },
    { id: 2, isHuman: false, cardCount: 5, cards: [], team: 0, trickCount: 0 },
    { id: 3, isHuman: false, cardCount: 5, cards: [], team: 1, trickCount: 0 },
  ],
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  leadPlayerIdx: 0,
  schlagRank: 13,
  criticalSuit: 3,
  stake: 2,
  pendingStake: 0,
  raiseCount: 0,
  raiserTeam: -1,
  responderIdx: -1,
  canRaise: true,
  currentTrick: [],
  lastTrick: [],
  lastTrickWinner: -1,
  teamScores: [0, 0],
  teamTricks: [0, 0],
  dealWinnerTeam: -1,
  gameEndFlag: false,
  winnerTeam: -1,
  result: 0,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetScore: 15, maxRaises: 4 },
};

/**
 * Creates a {@link WattenResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial WattenResponse fields to override.
 * @returns A complete WattenResponse suitable for use in tests.
 */
export function makeWattenState(overrides?: Partial<WattenResponse>): WattenResponse {
  return { ...baseWattenState, ...overrides };
}

/** Base Cinch state used as the default for {@link makeCinchState}. Defaults to a human Play turn (trump = ♠). */
const baseCinchState: CinchResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 9,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      bid: 6,
      totalScore: 0,
      dealPoints: 0,
    },
    { id: 1, isHuman: false, cardCount: 9, cards: [], trickCount: 0, bid: 0, totalScore: 0, dealPoints: 0 },
    { id: 2, isHuman: false, cardCount: 9, cards: [], trickCount: 0, bid: 0, totalScore: 0, dealPoints: 0 },
    { id: 3, isHuman: false, cardCount: 9, cards: [], trickCount: 0, bid: 0, totalScore: 0, dealPoints: 0 },
  ],
  phase: 2,
  roundNumber: 1,
  trickNumber: 1,
  totalTricks: 9,
  dealerIdx: 3,
  currentTurn: 0,
  bidPlayerIdx: 0,
  currentBid: 6,
  bidWinnerIdx: 0,
  trumpSuit: 1,
  currentTrick: [],
  lastTrick: [],
  lastTrickWinner: -1,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerIdx: -1,
  roundWinners: [],
  lastDealDetail: null,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, pointLimit: 21 },
};

/**
 * Creates a {@link CinchResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial CinchResponse fields to override.
 * @returns A complete CinchResponse suitable for use in tests.
 */
export function makeCinchState(overrides?: Partial<CinchResponse>): CinchResponse {
  return { ...baseCinchState, ...overrides };
}

/** Base Loo state used as the default for {@link makeLooState}. Defaults to a human Play turn (trump = ♠). */
const baseLooState: LooResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 5,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      playing: true,
      chips: -3,
    },
    { id: 1, isHuman: false, cardCount: 5, cards: [], trickCount: 0, playing: true, chips: -3 },
    { id: 2, isHuman: false, cardCount: 5, cards: [], trickCount: 0, playing: true, chips: -3 },
    { id: 3, isHuman: false, cardCount: 5, cards: [], trickCount: 0, playing: false, chips: -3 },
  ],
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  totalTricks: 5,
  dealerIdx: 3,
  currentTurn: 0,
  decidePlayerIdx: 0,
  trumpSuit: 1,
  turnUp: { design: 'SPADE' as const, value: 7 },
  pot: 12,
  potStart: 12,
  currentTrick: [],
  lastTrick: [],
  lastTrickWinner: -1,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  lastDealDetail: null,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, ante: 3 },
};

/**
 * Creates a {@link LooResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial LooResponse fields to override.
 * @returns A complete LooResponse suitable for use in tests.
 */
export function makeLooState(overrides?: Partial<LooResponse>): LooResponse {
  return { ...baseLooState, ...overrides };
}

/** Base Basra state used as the default for {@link makeBasraState}. Defaults to a human Play turn. */
const baseBasraState: BasraResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 4,
      cards: [
        { design: 'HEART' as const, value: 5 },
        { design: 'SPADE' as const, value: 11 },
        { design: 'DIAMOND' as const, value: 7 },
        { design: 'CLOVER' as const, value: 3 },
      ],
      capturedCount: 0,
      capturedCards: [],
      basraCount: 0,
      score: 0,
    },
    { id: 1, isHuman: false, cardCount: 4, cards: [], capturedCount: 0, capturedCards: [], basraCount: 0, score: 0 },
    { id: 2, isHuman: false, cardCount: 4, cards: [], capturedCount: 0, capturedCards: [], basraCount: 0, score: 0 },
    { id: 3, isHuman: false, cardCount: 4, cards: [], capturedCount: 0, capturedCards: [], basraCount: 0, score: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  currentTurn: 0,
  tableCards: [
    { design: 'SPADE' as const, value: 5 },
    { design: 'HEART' as const, value: 9 },
  ],
  lastCaptureIdx: -1,
  remainingDeck: 32,
  playableIndices: [0, 1, 2, 3],
  captureOptions: { 0: [0] },
  winners: [],
  gameEndFlag: false,
  lastDealDetail: null,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1 },
};

/**
 * Creates a {@link BasraResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial BasraResponse fields to override.
 * @returns A complete BasraResponse suitable for use in tests.
 */
export function makeBasraState(overrides?: Partial<BasraResponse>): BasraResponse {
  return { ...baseBasraState, ...overrides };
}

/**
 * A sample hanafuda card face descriptor (renders procedurally via CardFace).
 * The `deck` flag — not `design` — drives the procedural render path, so `design`
 * is a placeholder valid CardDesign.
 */
const hanafudaCard = (glyph: string, label: string, color: string, kindOverride?: HanafudaKind) => {
  const monthNames = ['松', '梅', '桜', '藤', '菖', '牡', '萩', '芒', '菊', '紅', '柳', '桐'];
  const namedMonth = monthNames.findIndex((name) => label.includes(name)) + 1;
  const numericMonth = Number(label.match(/(\d+)月/)?.[1]);
  const month = namedMonth || (numericMonth >= 1 && numericMonth <= 12 ? numericMonth : undefined);
  const kind: HanafudaKind =
    kindOverride ??
    (label.includes('光')
      ? label.includes('열')
        ? 'yeol'
        : 'bright'
      : label.includes('タネ')
        ? 'animal'
        : label.includes('短')
          ? 'ribbon'
          : 'chaff');
  return {
    design: 'SPADE' as const,
    value: 0,
    glyph,
    label,
    color,
    deck: 'hanafuda',
    ...(month ? { month } : {}),
    kind,
  };
};

/** Base Koi-Koi state used as the default for {@link makeKoiKoiState}. Defaults to a human Play turn. */
const baseKoiKoiState: KoiKoiResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 8,
      cards: [
        hanafudaCard('🌸', '3月 タネ', 'purple'),
        hanafudaCard('🎋', '7月 カス', 'black'),
        hanafudaCard('🐦', '2月 タネ', 'purple'),
      ],
      captured: [],
      capturedCount: 0,
      score: 0,
      calledKoiKoi: false,
      yaku: [],
      yakuPoints: 0,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 8,
      cards: [],
      captured: [],
      capturedCount: 0,
      score: 0,
      calledKoiKoi: false,
      yaku: [],
      yakuPoints: 0,
    },
  ],
  phase: 0,
  roundNumber: 1,
  currentTurn: 0,
  fieldCards: [hanafudaCard('🌸', '3月 カス', 'black'), hanafudaCard('🌕', '8月 光', 'gold')],
  remainingDeck: 24,
  koikoiCount: 0,
  playableIndices: [0, 1, 2],
  captureOptions: { 0: [0] },
  pendingYaku: [],
  pendingPoints: 0,
  roundWinner: -1,
  winner: -1,
  gameEndFlag: false,
  isHumanTurn: true,
  lastRoundResult: null,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetScore: 50 },
};

/**
 * Creates a {@link KoiKoiResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial KoiKoiResponse fields to override.
 * @returns A complete KoiKoiResponse suitable for use in tests.
 */
export function makeKoiKoiState(overrides?: Partial<KoiKoiResponse>): KoiKoiResponse {
  return { ...baseKoiKoiState, ...overrides };
}

/** Base Hachi-Hachi state used as the default for {@link makeHachiHachiState}. Defaults to a human Play turn. */
const baseHachiHachiState: HachiHachiResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 7,
      cards: [
        hanafudaCard('🌸', '3月 タネ', 'purple'),
        hanafudaCard('🎋', '7月 カス', 'black'),
        hanafudaCard('🐦', '2月 タネ', 'purple'),
      ],
      captured: [],
      capturedCount: 0,
      score: 0,
      roundDelta: 0,
      rawScore: 0,
      yaku: [],
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 7,
      cards: [],
      captured: [],
      capturedCount: 0,
      score: 0,
      roundDelta: 0,
      rawScore: 0,
      yaku: [],
    },
    {
      id: 2,
      isHuman: false,
      cardCount: 7,
      cards: [],
      captured: [],
      capturedCount: 0,
      score: 0,
      roundDelta: 0,
      rawScore: 0,
      yaku: [],
    },
  ],
  phase: 0,
  roundNumber: 1,
  currentTurn: 0,
  fieldCards: [hanafudaCard('🌸', '3月 カス', 'black'), hanafudaCard('🌕', '8月 光', 'gold')],
  remainingDeck: 21,
  playableIndices: [0, 1, 2],
  captureOptions: { 0: [0] },
  winner: -1,
  result: 0,
  gameEndFlag: false,
  isHumanTurn: true,
  lastRoundResult: null,
  hint: null,
  messageCards: [],
  message: '',
  config: { cpuDifficulty: 1, targetRounds: 3 },
};

/**
 * Creates a {@link HachiHachiResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial HachiHachiResponse fields to override.
 * @returns A complete HachiHachiResponse suitable for use in tests.
 */
export function makeHachiHachiState(overrides?: Partial<HachiHachiResponse>): HachiHachiResponse {
  return { ...baseHachiHachiState, ...overrides };
}

/** Base Go-Stop scoring breakdown with everything zeroed. */
const zeroGoStopBreakdown: GoStopBreakdown = {
  gwang: 0,
  godori: 0,
  tti: 0,
  yeol: 0,
  pi: 0,
  base: 0,
  goCount: 0,
  goMult: 1,
  goScore: 0,
  brightCount: 0,
  ribbonCount: 0,
  animalCount: 0,
  piCount: 0,
};

/** Base Go-Stop state used as the default for {@link makeGoStopState}. Defaults to a human Play turn. */
const baseGoStopState: GoStopResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        hanafudaCard('🌸', '3月 カス', 'purple', 'pi'),
        hanafudaCard('🎋', '7月 カス', 'black', 'pi'),
        hanafudaCard('🐦', '2月 カス', 'purple', 'pi'),
      ],
      captured: [],
      capturedCount: 0,
      score: 0,
      goCount: 0,
      breakdown: { ...zeroGoStopBreakdown },
      points: 0,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 10,
      cards: [],
      captured: [],
      capturedCount: 0,
      score: 0,
      goCount: 0,
      breakdown: { ...zeroGoStopBreakdown },
      points: 0,
    },
  ],
  phase: 0,
  roundNumber: 1,
  currentTurn: 0,
  fieldCards: [hanafudaCard('🌸', '3月 カス', 'black', 'pi'), hanafudaCard('🌕', '8月 光', 'gold', 'gwang')],
  remainingDeck: 20,
  playableIndices: [0, 1, 2],
  captureOptions: { 0: [0] },
  pendingBreakdown: null,
  pendingPoints: 0,
  roundWinner: -1,
  winner: -1,
  result: 0,
  gameEndFlag: false,
  isHumanTurn: true,
  lastRoundResult: null,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetScore: 7 },
};

/**
 * Creates a {@link GoStopResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial GoStopResponse fields to override.
 * @returns A complete GoStopResponse suitable for use in tests.
 */
export function makeGoStopState(overrides?: Partial<GoStopResponse>): GoStopResponse {
  return { ...baseGoStopState, ...overrides };
}

/** Base Tablanet state used as the default for {@link makeTablanetState}. Defaults to a human Play turn. */
const baseTablanetState: TablanetResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 4,
      cards: [
        { design: 'HEART' as const, value: 5 },
        { design: 'SPADE' as const, value: 11 },
        { design: 'DIAMOND' as const, value: 7 },
        { design: 'CLOVER' as const, value: 3 },
      ],
      capturedCount: 0,
      capturedCards: [],
      tablaCount: 0,
      score: 0,
    },
    { id: 1, isHuman: false, cardCount: 4, cards: [], capturedCount: 0, capturedCards: [], tablaCount: 0, score: 0 },
    { id: 2, isHuman: false, cardCount: 4, cards: [], capturedCount: 0, capturedCards: [], tablaCount: 0, score: 0 },
    { id: 3, isHuman: false, cardCount: 4, cards: [], capturedCount: 0, capturedCards: [], tablaCount: 0, score: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  currentTurn: 0,
  tableCards: [
    { design: 'SPADE' as const, value: 5 },
    { design: 'HEART' as const, value: 9 },
  ],
  lastCaptureIdx: -1,
  remainingDeck: 32,
  playableIndices: [0, 1, 2, 3],
  captureOptions: { 0: [0] },
  winners: [],
  gameEndFlag: false,
  lastDealDetail: null,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1 },
};

/**
 * Creates a {@link TablanetResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial TablanetResponse fields to override.
 * @returns A complete TablanetResponse suitable for use in tests.
 */
export function makeTablanetState(overrides?: Partial<TablanetResponse>): TablanetResponse {
  return { ...baseTablanetState, ...overrides };
}

/** Base Trente et Quarante state used as the default for {@link makeTrenteEtQuaranteState}. Defaults to the bet phase. */
const baseTrenteEtQuaranteState: TrenteEtQuaranteResponse = {
  phase: 0, // TrenteEtQuarantePhase.BET
  roundNumber: 0,
  chips: 1000,
  session: { startingChips: 1000, net: 0, wins: 0, losses: 0, draws: 0, refaits: 0 },
  currentBet: 0, // Noir
  stake: 0,
  noirRow: [],
  rougeRow: [],
  noirTotal: 0,
  rougeTotal: 0,
  winningRow: -1,
  firstCardRed: false,
  refait: false,
  result: 0,
  payout: 0,
  remainingDeck: 312,
  gameEndFlag: false,
  config: { defaultBet: 0 },
  message: '',
};

/**
 * Creates a {@link TrenteEtQuaranteResponse} with sensible defaults (the bet phase).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial TrenteEtQuaranteResponse fields to override.
 * @returns A complete TrenteEtQuaranteResponse suitable for use in tests.
 */
export function makeTrenteEtQuaranteState(overrides?: Partial<TrenteEtQuaranteResponse>): TrenteEtQuaranteResponse {
  return { ...baseTrenteEtQuaranteState, ...overrides };
}

/** Base Knockout Whist state used as the default for {@link makeKnockoutWhistState}. Defaults to a human Play turn (round 1, 7-card hand). */
const baseKnockoutWhistState: KnockoutWhistResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 7,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      eliminated: false,
      dogbones: 1,
      roundTricks: 0,
    },
    { id: 1, isHuman: false, cardCount: 7, cards: [], trickCount: 0, eliminated: false, dogbones: 1, roundTricks: 0 },
    { id: 2, isHuman: false, cardCount: 7, cards: [], trickCount: 0, eliminated: false, dogbones: 1, roundTricks: 0 },
    { id: 3, isHuman: false, cardCount: 7, cards: [], trickCount: 0, eliminated: false, dogbones: 1, roundTricks: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  handSize: 7,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  trumpSuit: 3,
  roundWinnerIdx: -1,
  roundSurvived: [],
  roundEliminated: [],
  currentTrick: [],
  activeCount: 4,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1 },
};

/**
 * Creates a {@link KnockoutWhistResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial KnockoutWhistResponse fields to override.
 * @returns A complete KnockoutWhistResponse suitable for use in tests.
 */
export function makeKnockoutWhistState(overrides?: Partial<KnockoutWhistResponse>): KnockoutWhistResponse {
  return { ...baseKnockoutWhistState, ...overrides };
}

/** Base Spoil Five state used as the default for {@link makeSpoilFiveState}. Defaults to a human Play turn (round 1, 5-card hand, 5 players). */
const baseSpoilFiveState: SpoilFiveResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 5,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      roundTricks: 0,
    },
    { id: 1, isHuman: false, cardCount: 5, cards: [], trickCount: 0, score: 0, roundTricks: 0 },
    { id: 2, isHuman: false, cardCount: 5, cards: [], trickCount: 0, score: 0, roundTricks: 0 },
    { id: 3, isHuman: false, cardCount: 5, cards: [], trickCount: 0, score: 0, roundTricks: 0 },
    { id: 4, isHuman: false, cardCount: 5, cards: [], trickCount: 0, score: 0, roundTricks: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 4,
  trumpSuit: 3,
  pot: 5,
  roundWinnerIdx: -1,
  currentTrick: [],
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 30 },
};

/**
 * Creates a {@link SpoilFiveResponse} with sensible defaults (a human Play turn,
 * 5 players, a 5-card hand, and a pot). Any field can be overridden via the
 * `overrides` parameter.
 *
 * @param overrides - Partial SpoilFiveResponse fields to override.
 * @returns A complete SpoilFiveResponse suitable for use in tests.
 */
export function makeSpoilFiveState(overrides?: Partial<SpoilFiveResponse>): SpoilFiveResponse {
  return { ...baseSpoilFiveState, ...overrides };
}

/** Base Solo Whist state used as the default for {@link makeSoloWhistState}. Defaults to a human Bid turn. */
const baseSoloWhistState: SoloWhistResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 13,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isDeclarer: false,
    },
    { id: 1, isHuman: false, cardCount: 13, cards: [], trickCount: 0, score: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 13, cards: [], trickCount: 0, score: 0, isDeclarer: false },
    { id: 3, isHuman: false, cardCount: 13, cards: [], trickCount: 0, score: 0, isDeclarer: false },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  declarerIdx: -1,
  contract: 0,
  trumpSuit: 0,
  bids: [0, 0, 0, 0],
  bidDone: [false, false, false, false],
  currentTrick: [],
  playerScores: [0, 0, 0, 0],
  roundTricks: [0, 0, 0, 0],
  playableIndices: [],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: false,
  isHumanBidTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 21 },
};

/**
 * Creates a {@link SoloWhistResponse} with sensible defaults (a human Bid turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial SoloWhistResponse fields to override.
 * @returns A complete SoloWhistResponse suitable for use in tests.
 */
export function makeSoloWhistState(overrides?: Partial<SoloWhistResponse>): SoloWhistResponse {
  return { ...baseSoloWhistState, ...overrides };
}

/** Base Auction Forty-Fives state used as the default for {@link makeFortyFivesState}. A 4-player 2-team bidding trick-taker; defaults to a human Bid turn. */
const baseFortyFivesState: FortyFivesResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 5,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      teamScore: 0,
      isDeclarer: false,
    },
    { id: 1, isHuman: false, cardCount: 5, cards: [], trickCount: 0, teamScore: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 5, cards: [], trickCount: 0, teamScore: 0, isDeclarer: false },
    { id: 3, isHuman: false, cardCount: 5, cards: [], trickCount: 0, teamScore: 0, isDeclarer: false },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  declarerIdx: -1,
  contract: 0,
  trumpSuit: 0,
  bids: [0, 0, 0, 0],
  bidDone: [false, false, false, false],
  currentTrick: [],
  teamScores: [0, 0],
  roundTeamPoints: [0, 0],
  playableIndices: [],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: false,
  isHumanBidTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 45 },
};

/**
 * Creates a {@link FortyFivesResponse} with sensible defaults (a human Bid turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial FortyFivesResponse fields to override.
 * @returns A complete FortyFivesResponse suitable for use in tests.
 */
export function makeFortyFivesState(overrides?: Partial<FortyFivesResponse>): FortyFivesResponse {
  return { ...baseFortyFivesState, ...overrides };
}

/** Base Five Hundred state used as the default for {@link makeFiveHundredState}. */
const baseFiveHundredState: FiveHundredResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 3,
      cards: [
        { design: 'SPADE' as const, value: 5 },
        { design: 'HEART' as const, value: 6 },
        { design: 'DIAMOND' as const, value: 7 },
      ],
      team: 0,
      trickCount: 0,
      passed: false,
      isDeclarer: false,
    },
    { id: 1, isHuman: false, cardCount: 0, cards: [], team: 1, trickCount: 0, passed: false, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 0, cards: [], team: 0, trickCount: 0, passed: false, isDeclarer: false },
    { id: 3, isHuman: false, cardCount: 0, cards: [], team: 1, trickCount: 0, passed: false, isDeclarer: false },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 0,
  currentPlayerIdx: 0,
  bidPlayerIdx: 0,
  dealerIdx: 3,
  leadPlayerIdx: 0,
  trumpSuit: -1,
  contractKind: 0,
  contractTricks: 0,
  contractValue: 0,
  declarerIdx: -1,
  highestBid: null,
  highestBidder: -1,
  jokerLeadSuit: -1,
  kittyCount: 3,
  currentTrick: [],
  validPlayIndices: [],
  teamScores: [0, 0],
  gameEndFlag: false,
  winnerTeam: -1,
  config: { cpuDifficulty: 1, targetScore: 500 },
  message: '',
};

/** Creates a Five Hundred state with sensible defaults (the human on the bid turn). */
export function makeFiveHundredState(overrides?: Partial<FiveHundredResponse>): FiveHundredResponse {
  return { ...baseFiveHundredState, ...overrides };
}

/** Base Twenty-Nine (29) state used as the default for {@link makeTwentyNineState}. A 4-player 2-team hidden-trump bidding trick-taker; defaults to a human Bid turn. */
const baseTwentyNineState: TwentyNineResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 8,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      teamScore: 0,
      isDeclarer: false,
    },
    { id: 1, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0, isDeclarer: false },
    { id: 3, isHuman: false, cardCount: 8, cards: [], trickCount: 0, teamScore: 0, isDeclarer: false },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  declarerIdx: -1,
  contract: 0,
  trumpSuit: 0,
  trumpRevealed: false,
  bids: [0, 0, 0, 0],
  currentTrick: [],
  currentTrickPoints: [],
  isLastTrick: false,
  teamScores: [0, 0],
  roundTeamPoints: [0, 0],
  playableIndices: [],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: false,
  isHumanBidTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 6 },
};

/**
 * Creates a {@link TwentyNineResponse} with sensible defaults (a human Bid turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial TwentyNineResponse fields to override.
 * @returns A complete TwentyNineResponse suitable for use in tests.
 */
export function makeTwentyNineState(overrides?: Partial<TwentyNineResponse>): TwentyNineResponse {
  return { ...baseTwentyNineState, ...overrides };
}

/** Base Court Piece (Rang) state used as the default for {@link makeCourtPieceState}. A 4-player 2-team called-trump trick-taker; defaults to a human TrumpDeclaration turn (the human is the caller). */
const baseCourtPieceState: CourtPieceResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      team: 0,
      cardCount: 13,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      roundScore: 0,
      cumulativeScore: 0,
      trickCount: 0,
    },
    { id: 1, isHuman: false, team: 1, cardCount: 13, cards: [], roundScore: 0, cumulativeScore: 0, trickCount: 0 },
    { id: 2, isHuman: false, team: 0, cardCount: 13, cards: [], roundScore: 0, cumulativeScore: 0, trickCount: 0 },
    { id: 3, isHuman: false, team: 1, cardCount: 13, cards: [], roundScore: 0, cumulativeScore: 0, trickCount: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  callerIdx: 0,
  trumpSuit: 0,
  currentTrick: [],
  teamScores: [0, 0],
  scoreBreakdown: [
    { sar: 0, courtBonus: 0 },
    { sar: 0, courtBonus: 0 },
  ],
  consecutiveWins: 0,
  lastWinnerTeam: -1,
  lastRoundCourt: false,
  gameEndFlag: false,
  winnerTeam: -1,
  leadPlayerIdx: 0,
  playableIndices: [0, 1],
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, pointLimit: 7 },
};

/**
 * Creates a {@link CourtPieceResponse} with sensible defaults (a human
 * TrumpDeclaration turn). Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial CourtPieceResponse fields to override.
 * @returns A complete CourtPieceResponse suitable for use in tests.
 */
export function makeCourtPieceState(overrides?: Partial<CourtPieceResponse>): CourtPieceResponse {
  return { ...baseCourtPieceState, ...overrides };
}

/** Base Bezique state used as the default for {@link makeBeziqueState}. A 2-player melding trick-taker; defaults to a human Play turn with stock remaining (phase 1). */
const baseBeziqueState: BeziqueResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 9,
      cards: [
        { design: 'SPADE' as const, value: 12 },
        { design: 'DIAMOND' as const, value: 11 },
        { design: 'HEART' as const, value: 1 },
      ],
      roundScore: 0,
      cumulativeScore: 0,
      trickCount: 0,
    },
    { id: 1, isHuman: false, cardCount: 9, cards: [], roundScore: 0, cumulativeScore: 0, trickCount: 0 },
  ],
  dealPoints: [0, 0],
  dealMeldPoints: [0, 0],
  lastTrickBonus: [0, 0],
  matchScore: [0, 0],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  validPlays: [],
  leadPlayerIdx: 0,
  dealerIdx: 1,
  trumpSuit: 3,
  trumpCard: { design: 'HEART' as const, value: 7 },
  currentTrick: [],
  stockRemaining: 30,
  isEndgame: false,
  availableMelds: [],
  gameEndFlag: false,
  winnerIdx: -1,
  hint: null,
  message: '',
  config: { targetScore: 1000 },
};

/**
 * Creates a {@link BeziqueResponse} with sensible defaults (a human Play turn,
 * phase 1, stock remaining). Any field can be overridden via the `overrides`
 * parameter.
 *
 * @param overrides - Partial BeziqueResponse fields to override.
 * @returns A complete BeziqueResponse suitable for use in tests.
 */
export function makeBeziqueState(overrides?: Partial<BeziqueResponse>): BeziqueResponse {
  return { ...baseBeziqueState, ...overrides };
}

/** Base Écarté state used as the default for {@link makeEcarteState}. A 2-player French trick game; defaults to a human Exchange turn at the ElderDecide sub-step (phase 0). */
const baseEcarteState: EcarteResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 5,
      cards: [
        { design: 'SPADE' as const, value: 13 },
        { design: 'DIAMOND' as const, value: 11 },
        { design: 'HEART' as const, value: 1 },
      ],
      roundScore: 0,
      cumulativeScore: 0,
      trickCount: 0,
    },
    { id: 1, isHuman: false, cardCount: 5, cards: [], roundScore: 0, cumulativeScore: 0, trickCount: 0 },
  ],
  dealPoints: [0, 0],
  dealTrickPoints: [0, 0],
  dealKingBonus: [0, 0],
  matchScore: [0, 0],
  phase: 0,
  negStep: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  dealerIdx: 1,
  elderIdx: 0,
  leadPlayerIdx: 0,
  trumpSuit: 3,
  trumpCard: { design: 'HEART' as const, value: 13 },
  currentTrick: [],
  stockRemaining: 22,
  refusalByDealer: false,
  validPlays: [],
  gameEndFlag: false,
  winnerIdx: -1,
  hint: null,
  message: '',
  config: { targetScore: 5 },
};

/**
 * Creates an {@link EcarteResponse} with sensible defaults (a human Exchange
 * turn at the ElderDecide sub-step, phase 0). Any field can be overridden via
 * the `overrides` parameter.
 *
 * @param overrides - Partial EcarteResponse fields to override.
 * @returns A complete EcarteResponse suitable for use in tests.
 */
export function makeEcarteState(overrides?: Partial<EcarteResponse>): EcarteResponse {
  return { ...baseEcarteState, ...overrides };
}

/** Base Three Card Brag state used as the default for {@link makeThreeCardBragState}. A 4-player British vying game; defaults to a human Betting turn (phase 0). */
const baseThreeCardBragState: ThreeCardBragResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      chips: 100,
      seen: false,
      folded: false,
      out: false,
      roundBet: 1,
      cardCount: 3,
      cards: [
        { design: 'SPADE' as const, value: 13 },
        { design: 'SPADE' as const, value: 12 },
        { design: 'SPADE' as const, value: 11 },
      ],
    },
    { id: 1, isHuman: false, chips: 100, seen: false, folded: false, out: false, roundBet: 1, cardCount: 3, cards: [] },
    { id: 2, isHuman: false, chips: 100, seen: false, folded: false, out: false, roundBet: 1, cardCount: 3, cards: [] },
    { id: 3, isHuman: false, chips: 100, seen: false, folded: false, out: false, roundBet: 1, cardCount: 3, cards: [] },
  ],
  pot: 4,
  stake: 1,
  phase: 0,
  roundNumber: 1,
  dealerIdx: 3,
  currentPlayerIdx: 0,
  roundWinnerIdx: -1,
  roundPayouts: [0, 0, 0, 0],
  matchWinnerIdx: -1,
  isShowdown: false,
  canShow: false,
  gameEndFlag: false,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { ante: 1, startingChips: 100 },
};

/**
 * Creates a {@link ThreeCardBragResponse} with sensible defaults (a human
 * Betting turn, phase 0). Any field can be overridden via the `overrides`
 * parameter.
 *
 * @param overrides - Partial ThreeCardBragResponse fields to override.
 * @returns A complete ThreeCardBragResponse suitable for use in tests.
 */
export function makeThreeCardBragState(overrides?: Partial<ThreeCardBragResponse>): ThreeCardBragResponse {
  return { ...baseThreeCardBragState, ...overrides };
}

/** Base Teen Patti state used as the default for {@link makeTeenPattiState}. The Indian variant of Three Card Brag; a 4-player vying game that defaults to a human Betting turn (phase 0). */
const baseTeenPattiState: TeenPattiResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      chips: 100,
      seen: false,
      folded: false,
      out: false,
      roundBet: 1,
      cardCount: 3,
      cards: [
        { design: 'SPADE' as const, value: 13 },
        { design: 'SPADE' as const, value: 12 },
        { design: 'SPADE' as const, value: 11 },
      ],
    },
    { id: 1, isHuman: false, chips: 100, seen: false, folded: false, out: false, roundBet: 1, cardCount: 3, cards: [] },
    { id: 2, isHuman: false, chips: 100, seen: false, folded: false, out: false, roundBet: 1, cardCount: 3, cards: [] },
    { id: 3, isHuman: false, chips: 100, seen: false, folded: false, out: false, roundBet: 1, cardCount: 3, cards: [] },
  ],
  pot: 4,
  stake: 1,
  humanCallCost: 1,
  phase: 0,
  roundNumber: 1,
  dealerIdx: 3,
  currentPlayerIdx: 0,
  roundWinnerIdx: -1,
  matchWinnerIdx: -1,
  isShowdown: false,
  canShow: false,
  canRequestSideShow: false,
  sideShowRequester: -1,
  sideShowTarget: -1,
  minRaise: 2,
  maxRaise: 30,
  canRaise: true,
  gameEndFlag: false,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { ante: 1, startingChips: 100 },
};

/**
 * Creates a {@link TeenPattiResponse} with sensible defaults (a human Betting
 * turn, phase 0). Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial TeenPattiResponse fields to override.
 * @returns A complete TeenPattiResponse suitable for use in tests.
 */
export function makeTeenPattiState(overrides?: Partial<TeenPattiResponse>): TeenPattiResponse {
  return { ...baseTeenPattiState, ...overrides };
}

/**
 * Base Aluette state used as the default for {@link makeAluetteState}.
 *
 * A 4-player Breton 2v2 trick-taker on a 48-card Spanish-suited deck. There is
 * no trump suit and no follow obligation, so `playableIndices` is the whole
 * hand on a human turn. The `luettes` table is what the backend sends on every
 * response — the six named cards, strongest first.
 */
const baseAluetteState: AluetteResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 5,
      cards: [
        // 金貨の3 = Monsieur。同じ 3 でも剣の3 はただの札で、そこが眼目。
        { design: 'DIAMOND' as const, value: 3 },
        { design: 'SPADE' as const, value: 3 },
        { design: 'HEART' as const, value: 9 },
        { design: 'CLOVER' as const, value: 7 },
        { design: 'SPADE' as const, value: 12 },
      ],
      trickCount: 0,
      team: 0,
      isDealer: true,
    },
    { id: 1, isHuman: false, cardCount: 5, cards: [], trickCount: 0, team: 1, isDealer: false },
    { id: 2, isHuman: false, cardCount: 5, cards: [], trickCount: 0, team: 0, isDealer: false },
    { id: 3, isHuman: false, cardCount: 5, cards: [], trickCount: 0, team: 1, isDealer: false },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 1,
  dealerIdx: 0,
  currentTrick: [],
  teamScores: [0, 0],
  roundTricks: [0, 0, 0, 0],
  lastTrickWinner: -1,
  playableIndices: [0, 1, 2, 3, 4],
  luettes: [
    { design: 'DIAMOND', value: 3, name: 'Monsieur' },
    { design: 'HEART', value: 3, name: 'Madame' },
    { design: 'HEART', value: 2, name: 'Borgne' },
    { design: 'DIAMOND', value: 2, name: 'Vache' },
    { design: 'HEART', value: 9, name: 'GrandNeuf' },
    { design: 'DIAMOND', value: 9, name: 'PetitNeuf' },
  ],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 5 },
};

/** Builds an Aluette state for tests, overriding fields of the default human play turn. */
export function makeAluetteState(overrides?: Partial<AluetteResponse>): AluetteResponse {
  return { ...baseAluetteState, ...overrides };
}

/**
 * Base Minchiate state used as the default for {@link makeMinchiateState}.
 * A 4-player Florentine 2v2 tarot trick-taker on a 97-card deck; defaults to a
 * human play turn with the dealer's scarto already done.
 */
const baseMinchiateState: MinchiateResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 21,
      cards: [
        { design: 'SPADE' as const, value: 14, glyph: '\u2660', label: 'Re', color: 'black', deck: 'tarot' },
        // 切札は番号ではなく呼び名。40 枚あるので番号だけでは何の札か分からない。
        { design: 'JOKER' as const, value: 39, glyph: '\u2726', label: 'Angelo', color: 'purple', deck: 'tarot' },
        { design: 'JOKER' as const, value: 12, glyph: '\u2726', label: 'Eremita', color: 'purple', deck: 'tarot' },
      ],
      trickCount: 0,
      team: 0,
      isDealer: true,
    },
    { id: 1, isHuman: false, cardCount: 21, cards: [], trickCount: 0, team: 1, isDealer: false },
    { id: 2, isHuman: false, cardCount: 21, cards: [], trickCount: 0, team: 0, isDealer: false },
    { id: 3, isHuman: false, cardCount: 21, cards: [], trickCount: 0, team: 1, isDealer: false },
  ],
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 1,
  dealerIdx: 0,
  scartoCount: 13,
  playedTrumps: [],
  remainingTrumps: 40,
  currentTrick: [],
  teamScores: [0, 0],
  roundTricks: [0, 0, 0, 0],
  roundBreakdown: [
    { tricks: 0, lastTrickBonus: 0, scartoBonus: 0, total: 0 },
    { tricks: 0, lastTrickBonus: 0, scartoBonus: 0, total: 0 },
  ],
  lastTrickWinner: -1,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: true,
  isHumanScarto: false,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetRounds: 4 },
};

/** Builds a Minchiate state for tests, overriding fields of the default human play turn. */
export function makeMinchiateState(overrides?: Partial<MinchiateResponse>): MinchiateResponse {
  return { ...baseMinchiateState, ...overrides };
}

/**
 * Base Tarocchini state used as the default for {@link makeTarocchiniState}.
 * A 4-player Bolognese 2v2 tarot trick-taker; defaults to a human play turn
 * with the dealer's scarto already done.
 */
const baseTarocchiniState: TarocchiniResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 15,
      cards: [
        // 62 枚デッキには専用アートが無く、全札が手続き記述子で届く。
        { design: 'SPADE' as const, value: 14, glyph: '\u2660', label: 'Re', color: 'black', deck: 'tarot' },
        { design: 'JOKER' as const, value: 20, glyph: '\u2726', label: '20', color: 'purple', deck: 'tarot' },
        // パパは番号ではなく Papa。色も通常の切札と変える。
        { design: 'JOKER' as const, value: 2, glyph: '\u2726', label: 'Papa', color: 'green', deck: 'tarot' },
      ],
      trickCount: 0,
      team: 0,
      isDealer: true,
    },
    { id: 1, isHuman: false, cardCount: 15, cards: [], trickCount: 0, team: 1, isDealer: false },
    { id: 2, isHuman: false, cardCount: 15, cards: [], trickCount: 0, team: 0, isDealer: false },
    { id: 3, isHuman: false, cardCount: 15, cards: [], trickCount: 0, team: 1, isDealer: false },
  ],
  phase: 1,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 1,
  dealerIdx: 0,
  scartoCount: 2,
  currentTrick: [],
  teamScores: [0, 0],
  roundTricks: [0, 0, 0, 0],
  roundBreakdown: [
    { tricks: 0, lastTrickBonus: 0, scartoBonus: 0, total: 0 },
    { tricks: 0, lastTrickBonus: 0, scartoBonus: 0, total: 0 },
  ],
  lastTrickWinner: -1,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: true,
  isHumanScarto: false,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetRounds: 4 },
};

/** Builds a Tarocchini state for tests, overriding fields of the default human play turn. */
export function makeTarocchiniState(overrides?: Partial<TarocchiniResponse>): TarocchiniResponse {
  return { ...baseTarocchiniState, ...overrides };
}

/**
 * Base Ganjifa state used as the default for {@link makeGanjifaState}. A 3-player
 * Mughal-era trick-taker on a 96-card 8-suit deck; defaults to a human play turn
 * with a strong-group trump (design 1).
 */
const baseGanjifaState: GanjifaResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 32,
      cards: [
        // The Go side maps designs 1-4 onto the standard suit names and everything
        // above onto 'JOKER'; only `deck`/`glyph` actually drive the rendering.
        { design: 'SPADE' as const, value: 12, glyph: '\u265b', label: '12', color: 'black', deck: 'ganjifa' },
        { design: 'JOKER' as const, value: 1, glyph: '\u266a', label: '1', color: 'blue', deck: 'ganjifa' },
        { design: 'CLOVER' as const, value: 7, glyph: '\u2020', label: '7', color: 'black', deck: 'ganjifa' },
      ],
      trickCount: 0,
      score: 0,
    },
    { id: 1, isHuman: false, cardCount: 32, cards: [], trickCount: 0, score: 0 },
    { id: 2, isHuman: false, cardCount: 32, cards: [], trickCount: 0, score: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 2,
  trumpSuit: 1,
  currentTrick: [],
  playerScores: [0, 0, 0],
  roundTricks: [0, 0, 0],
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetRounds: 3 },
};

/** Builds a Ganjifa state for tests, overriding fields of the default human play turn. */
export function makeGanjifaState(overrides?: Partial<GanjifaResponse>): GanjifaResponse {
  return { ...baseGanjifaState, ...overrides };
}

/** Base Préférence state used as the default for {@link makePreferenceState}. A 3-player Russian bidding trick-taker; defaults to a human Bid turn. */
const basePreferenceState: PreferenceResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isDeclarer: false,
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], trickCount: 0, score: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 10, cards: [], trickCount: 0, score: 0, isDeclarer: false },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 2,
  declarerIdx: -1,
  contract: 0,
  trumpSuit: 0,
  bids: [0, 0, 0],
  bidDone: [false, false, false],
  currentTrick: [],
  playerScores: [0, 0, 0],
  scoreBreakdown: [
    { declarerContract: 0, defendingContract: 0 },
    { declarerContract: 0, defendingContract: 0 },
    { declarerContract: 0, defendingContract: 0 },
  ],
  scoreHistory: [],
  roundTricks: [0, 0, 0],
  playableIndices: [],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: false,
  isHumanBidTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 30 },
};

/**
 * Creates a {@link PreferenceResponse} with sensible defaults (a human Bid turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial PreferenceResponse fields to override.
 * @returns A complete PreferenceResponse suitable for use in tests.
 */
export function makePreferenceState(overrides?: Partial<PreferenceResponse>): PreferenceResponse {
  return { ...basePreferenceState, ...overrides };
}

/** Base Vira state used as the default for {@link makeViraState}. A 3-player Swedish bidding trick-taker settled through a carried-forward pot; defaults to a human Bid turn. */
/** Base Vira state used as the default for {@link makeViraState}. A 3-player Swedish bidding trick-taker settled through a carried-forward pot; defaults to a human Bid turn. */
const baseViraState: ViraResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 13,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isDeclarer: false,
    },
    { id: 1, isHuman: false, cardCount: 13, cards: [], trickCount: 0, score: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 13, cards: [], trickCount: 0, score: 0, isDeclarer: false },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 2,
  declarerIdx: -1,
  contract: 0,
  trumpSuit: 0,
  bids: [0, 0, 0],
  bidDone: [false, false, false],
  pot: 3,
  lastRoundDelta: [0, 0, 0],
  lastRoundMade: false,
  lastRoundPotWon: 0,
  currentTrick: [],
  playerScores: [0, 0, 0],
  roundTricks: [0, 0, 0],
  playableIndices: [],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: false,
  isHumanBidTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetRounds: 6 },
};

/**
 * Creates a {@link ViraResponse} with sensible defaults (a human Bid turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial ViraResponse fields to override.
 * @returns A complete ViraResponse suitable for use in tests.
 */
export function makeViraState(overrides?: Partial<ViraResponse>): ViraResponse {
  return { ...baseViraState, ...overrides };
}

/** Base Nap (Napoleon) state used as the default for {@link makeNapState}. Defaults to a human Bid turn. */
const baseNapState: NapResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 5,
      cards: [
        { design: 'HEART' as const, value: 12 },
        { design: 'HEART' as const, value: 13 },
        { design: 'SPADE' as const, value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isDeclarer: false,
    },
    { id: 1, isHuman: false, cardCount: 5, cards: [], trickCount: 0, score: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 5, cards: [], trickCount: 0, score: 0, isDeclarer: false },
    { id: 3, isHuman: false, cardCount: 5, cards: [], trickCount: 0, score: 0, isDeclarer: false },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  declarerIdx: -1,
  contract: 0,
  trumpSuit: 0,
  bids: [0, 0, 0, 0],
  bidDone: [false, false, false, false],
  currentTrick: [],
  playerScores: [0, 0, 0, 0],
  roundTricks: [0, 0, 0, 0],
  playableIndices: [],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: false,
  isHumanBidTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetPoints: 20 },
};

/**
 * Creates a {@link NapResponse} with sensible defaults (a human Bid turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial NapResponse fields to override.
 * @returns A complete NapResponse suitable for use in tests.
 */
export function makeNapState(overrides?: Partial<NapResponse>): NapResponse {
  return { ...baseNapState, ...overrides };
}

/** Base Scopone state used as the default for {@link makeScoponeState}. Defaults to a human play turn. */
const baseScoponeState: ScoponeResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      team: 0,
      handCount: 3,
      cards: [
        { design: 'SPADE' as const, value: 3 },
        { design: 'HEART' as const, value: 5 },
        { design: 'DIAMOND' as const, value: 7 },
      ],
      capturedCount: 0,
      capturedCards: [],
      scopaCount: 0,
    },
    { id: 1, isHuman: false, team: 1, handCount: 3, cards: [], capturedCount: 0, capturedCards: [], scopaCount: 0 },
    { id: 2, isHuman: false, team: 0, handCount: 3, cards: [], capturedCount: 0, capturedCards: [], scopaCount: 0 },
    { id: 3, isHuman: false, team: 1, handCount: 3, cards: [], capturedCount: 0, capturedCards: [], scopaCount: 0 },
  ],
  tableCards: [
    { design: 'SPADE' as const, value: 2 },
    { design: 'HEART' as const, value: 5 },
  ],
  phase: 'playerTurn',
  roundNumber: 1,
  currentTurn: 0,
  dealerIdx: 3,
  teamScores: [0, 0],
  lastCaptureIdx: -1,
  winnerTeam: -1,
  gameEndFlag: false,
  isHumanTurn: true,
  handCaptures: [[[1]], [], []],
  lastRoundDetail: null,
  config: { targetScore: 11 },
  message: '',
};

/**
 * Creates a {@link ScoponeResponse} with sensible defaults (a human play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial ScoponeResponse fields to override.
 * @returns A complete ScoponeResponse suitable for use in tests.
 */
export function makeScoponeState(overrides?: Partial<ScoponeResponse>): ScoponeResponse {
  return { ...baseScoponeState, ...overrides };
}

/** Base Escoba state used as the default for {@link makeEscobaState}. Defaults to a human play turn. */
const baseEscobaState: EscobaResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      handCount: 3,
      cards: [
        { design: 'SPADE' as const, value: 7 },
        { design: 'HEART' as const, value: 5 },
        { design: 'DIAMOND' as const, value: 11 },
      ],
      capturedCount: 0,
      capturedCards: [],
      escobaCount: 0,
      score: 0,
    },
    { id: 1, isHuman: false, handCount: 3, cards: [], capturedCount: 0, capturedCards: [], escobaCount: 0, score: 0 },
    { id: 2, isHuman: false, handCount: 3, cards: [], capturedCount: 0, capturedCards: [], escobaCount: 0, score: 0 },
    { id: 3, isHuman: false, handCount: 3, cards: [], capturedCount: 0, capturedCards: [], escobaCount: 0, score: 0 },
  ],
  tableCards: [
    { design: 'SPADE' as const, value: 4 },
    { design: 'HEART' as const, value: 4 },
  ],
  phase: 'playerTurn',
  roundNumber: 1,
  currentTurn: 0,
  dealerIdx: 3,
  stockRemaining: 28,
  lastCaptureIdx: -1,
  winnerIdx: -1,
  gameEndFlag: false,
  isHumanTurn: true,
  handCaptures: [[[0, 1]], [], []],
  lastRoundDetail: null,
  config: { targetScore: 10 },
  message: '',
};

/**
 * Creates an {@link EscobaResponse} with sensible defaults (a human play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial EscobaResponse fields to override.
 * @returns A complete EscobaResponse suitable for use in tests.
 */
export function makeEscobaState(overrides?: Partial<EscobaResponse>): EscobaResponse {
  return { ...baseEscobaState, ...overrides };
}

/** Base Guts state used as the default for {@link makeGutsState}. A 4-player pot-vying gambling game; defaults to the human Declare phase (phase 0). */
const baseGutsState: GutsResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      chips: 200,
      in: false,
      out: false,
      roundBet: 10,
      cardCount: 2,
      cards: [
        { design: 'SPADE' as const, value: 13 },
        { design: 'HEART' as const, value: 11 },
      ],
      isWinner: false,
      isMatcher: false,
    },
    {
      id: 1,
      isHuman: false,
      chips: 200,
      in: false,
      out: false,
      roundBet: 10,
      cardCount: 2,
      cards: [],
      isWinner: false,
      isMatcher: false,
    },
    {
      id: 2,
      isHuman: false,
      chips: 200,
      in: false,
      out: false,
      roundBet: 10,
      cardCount: 2,
      cards: [],
      isWinner: false,
      isMatcher: false,
    },
    {
      id: 3,
      isHuman: false,
      chips: 200,
      in: false,
      out: false,
      roundBet: 10,
      cardCount: 2,
      cards: [],
      isWinner: false,
      isMatcher: false,
    },
  ],
  phase: 0,
  roundNumber: 1,
  pot: 40,
  carryPot: 0,
  carryCount: 0,
  ante: 10,
  chips: 200,
  winnerIdx: -1,
  matchWinnerIdx: -1,
  result: 0,
  matchers: [],
  gameEndFlag: false,
  hint: null,
  config: { playerCount: 4, ante: 10, startingChips: 200, targetRounds: 10 },
  message: '',
};

/**
 * Creates a {@link GutsResponse} with sensible defaults (the human Declare
 * phase, phase 0). Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial GutsResponse fields to override.
 * @returns A complete GutsResponse suitable for use in tests.
 */
export function makeGutsState(overrides?: Partial<GutsResponse>): GutsResponse {
  return { ...baseGutsState, ...overrides };
}

/** Base Anaconda state used as the default for {@link makeAnacondaState}. A 4-player Pass-the-Trash poker pot game; defaults to the human Pass phase (phase 0, passCount 3). */
const baseAnacondaState: AnacondaResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      chips: 190,
      folded: false,
      out: false,
      roundBet: 10,
      streetBet: 0,
      cardCount: 7,
      cards: [
        { design: 'SPADE' as const, value: 14 },
        { design: 'SPADE' as const, value: 13 },
        { design: 'HEART' as const, value: 11 },
        { design: 'CLOVER' as const, value: 9 },
        { design: 'DIAMOND' as const, value: 6 },
        { design: 'CLOVER' as const, value: 4 },
        { design: 'DIAMOND' as const, value: 2 },
      ],
      isWinner: false,
    },
    {
      id: 1,
      isHuman: false,
      chips: 190,
      folded: false,
      out: false,
      roundBet: 10,
      streetBet: 0,
      cardCount: 7,
      cards: [],
      isWinner: false,
    },
    {
      id: 2,
      isHuman: false,
      chips: 190,
      folded: false,
      out: false,
      roundBet: 10,
      streetBet: 0,
      cardCount: 7,
      cards: [],
      isWinner: false,
    },
    {
      id: 3,
      isHuman: false,
      chips: 190,
      folded: false,
      out: false,
      roundBet: 10,
      streetBet: 0,
      cardCount: 7,
      cards: [],
      isWinner: false,
    },
  ],
  phase: 0,
  roundNumber: 1,
  dealerIdx: 0,
  currentPlayer: 0,
  passCount: 3,
  rollIndex: 0,
  pot: 40,
  lastPayout: 0,
  currentBet: 0,
  raiseCount: 0,
  maxRaises: 3,
  ante: 10,
  chips: 190,
  winnerIdx: -1,
  matchWinnerIdx: -1,
  result: 0,
  gameEndFlag: false,
  isHumanTurn: true,
  canRaise: false,
  hint: null,
  config: { playerCount: 4, ante: 10, startingChips: 200, targetRounds: 10 },
  message: '',
};

/**
 * Creates an {@link AnacondaResponse} with sensible defaults (the human Pass
 * phase, phase 0). Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial AnacondaResponse fields to override.
 * @returns A complete AnacondaResponse suitable for use in tests.
 */
export function makeAnacondaState(overrides?: Partial<AnacondaResponse>): AnacondaResponse {
  return { ...baseAnacondaState, ...overrides };
}

/** Base Bouillotte state used as the default for {@link makeBouillotteState}. A 4-player 3-card pot-vying game; defaults to the human Betting phase (phase 0). */
const baseBouillotteState: BouillotteResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      chips: 190,
      roundBet: 10,
      roundPayout: 0,
      netChange: -10,
      folded: false,
      out: false,
      cardCount: 3,
      cards: [
        { design: 'SPADE' as const, value: 13 },
        { design: 'HEART' as const, value: 11 },
        { design: 'CLOVER' as const, value: 4 },
      ],
      handName: 'highcard',
      isWinner: false,
    },
    {
      id: 1,
      isHuman: false,
      chips: 190,
      roundBet: 10,
      roundPayout: 0,
      netChange: -10,
      folded: false,
      out: false,
      cardCount: 3,
      cards: [],
      isWinner: false,
    },
    {
      id: 2,
      isHuman: false,
      chips: 190,
      roundBet: 10,
      roundPayout: 0,
      netChange: -10,
      folded: false,
      out: false,
      cardCount: 3,
      cards: [],
      isWinner: false,
    },
    {
      id: 3,
      isHuman: false,
      chips: 190,
      roundBet: 10,
      roundPayout: 0,
      netChange: -10,
      folded: false,
      out: false,
      cardCount: 3,
      cards: [],
      isWinner: false,
    },
  ],
  phase: 0,
  roundNumber: 1,
  pot: 40,
  ante: 10,
  chips: 190,
  currentBet: 10,
  raiseCount: 0,
  maxRaises: 4,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  retourne: { design: 'CLOVER' as const, value: 13 },
  isHumanTurn: true,
  canRaise: true,
  winnerIdx: -1,
  matchWinnerIdx: -1,
  result: 0,
  gameEndFlag: false,
  hint: null,
  config: { playerCount: 4, ante: 10, startingChips: 200, targetRounds: 10 },
  message: '',
  // ルトゥルヌ K♣ に対して手札 [K♠, J♥, 4♣] の一致 ―― インデックス 0 のみ、役なし。
  retourneMatch: { matchingIndices: [0], noteKey: '' },
};

/**
 * Creates a {@link BouillotteResponse} with sensible defaults (the human
 * Betting phase, phase 0). Any field can be overridden via the `overrides`
 * parameter.
 *
 * @param overrides - Partial BouillotteResponse fields to override.
 * @returns A complete BouillotteResponse suitable for use in tests.
 */
export function makeBouillotteState(overrides?: Partial<BouillotteResponse>): BouillotteResponse {
  return { ...baseBouillotteState, ...overrides };
}

/** Base Michigan state used as the default for {@link makeMichiganState}. A 4-player "stops" chip-betting game; defaults to the human Bet phase (phase 0). */
const baseMichiganState: MichiganResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      chips: 192,
      roundBet: 8,
      cardCount: 5,
      cards: [
        { design: 'HEART' as const, value: 3 },
        { design: 'HEART' as const, value: 4 },
        { design: 'CLOVER' as const, value: 7 },
        { design: 'DIAMOND' as const, value: 10 },
        { design: 'SPADE' as const, value: 2 },
      ],
      isCurrent: true,
      isWinner: false,
    },
    { id: 1, isHuman: false, chips: 192, roundBet: 8, cardCount: 5, cards: [], isCurrent: false, isWinner: false },
    { id: 2, isHuman: false, chips: 192, roundBet: 8, cardCount: 5, cards: [], isCurrent: false, isWinner: false },
    { id: 3, isHuman: false, chips: 192, roundBet: 8, cardCount: 5, cards: [], isCurrent: false, isWinner: false },
  ],
  boodles: [
    { card: { design: 'HEART' as const, value: 1 }, chips: 2, claimedBy: -1 },
    { card: { design: 'CLOVER' as const, value: 13 }, chips: 2, claimedBy: -1 },
    { card: { design: 'DIAMOND' as const, value: 12 }, chips: 2, claimedBy: -1 },
    { card: { design: 'SPADE' as const, value: 11 }, chips: 2, claimedBy: -1 },
  ],
  roundBoodleWins: [],
  phase: 0,
  roundNumber: 1,
  ante: 8,
  chips: 192,
  betBudget: 8,
  humanBetPlaced: false,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  leadPlayerIdx: 0,
  seqSuit: 0,
  seqSuitName: '',
  seqHighValue: 0,
  needNewSequence: true,
  deadHandCount: 3,
  isHumanTurn: true,
  playableIndices: [0, 1, 2, 3, 4],
  winnerIdx: -1,
  matchWinnerIdx: -1,
  result: 0,
  gameEndFlag: false,
  hint: null,
  config: { playerCount: 4, ante: 8, startingChips: 200, targetRounds: 10 },
  message: '',
};

/**
 * Creates a {@link MichiganResponse} with sensible defaults (the human Bet
 * phase, phase 0). Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial MichiganResponse fields to override.
 * @returns A complete MichiganResponse suitable for use in tests.
 */
export function makeMichiganState(overrides?: Partial<MichiganResponse>): MichiganResponse {
  return { ...baseMichiganState, ...overrides };
}

/** Base Primero state used as the default for {@link makePrimeroState}. A 4-player 4-card pot-vying game; defaults to the human Betting phase (phase 0). */
const basePrimeroState: PrimeroResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      chips: 190,
      roundBet: 10,
      roundPayout: 0,
      netChange: -10,
      folded: false,
      out: false,
      cardCount: 4,
      cards: [
        { design: 'SPADE' as const, value: 13 },
        { design: 'HEART' as const, value: 11 },
        { design: 'CLOVER' as const, value: 7 },
        { design: 'DIAMOND' as const, value: 4 },
      ],
      handName: 'primero',
      isWinner: false,
    },
    {
      id: 1,
      isHuman: false,
      chips: 190,
      roundBet: 10,
      roundPayout: 0,
      netChange: -10,
      folded: false,
      out: false,
      cardCount: 4,
      cards: [],
      isWinner: false,
    },
    {
      id: 2,
      isHuman: false,
      chips: 190,
      roundBet: 10,
      roundPayout: 0,
      netChange: -10,
      folded: false,
      out: false,
      cardCount: 4,
      cards: [],
      isWinner: false,
    },
    {
      id: 3,
      isHuman: false,
      chips: 190,
      roundBet: 10,
      roundPayout: 0,
      netChange: -10,
      folded: false,
      out: false,
      cardCount: 4,
      cards: [],
      isWinner: false,
    },
  ],
  phase: 0,
  roundNumber: 1,
  pot: 40,
  ante: 10,
  chips: 190,
  currentBet: 10,
  raiseCount: 0,
  maxRaises: 4,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  isHumanTurn: true,
  canRaise: true,
  winnerIdx: -1,
  matchWinnerIdx: -1,
  result: 0,
  gameEndFlag: false,
  hint: null,
  config: { playerCount: 4, ante: 10, startingChips: 200, targetRounds: 10 },
  message: '',
};

/**
 * Creates a {@link PrimeroResponse} with sensible defaults (the human Betting
 * phase, phase 0). Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial PrimeroResponse fields to override.
 * @returns A complete PrimeroResponse suitable for use in tests.
 */
export function makePrimeroState(overrides?: Partial<PrimeroResponse>): PrimeroResponse {
  return { ...basePrimeroState, ...overrides };
}

/** Base Bolivia players (seat 0 human on team 0; seats 1-3 hidden CPUs). */
const baseBoliviaPlayers: BoliviaPlayerData[] = [
  {
    id: 0,
    team: 0,
    isHuman: true,
    cardCount: 13,
    cards: [
      { design: 'SPADE', value: 7 },
      { design: 'CLOVER', value: 7 },
      { design: 'HEART', value: 7 },
      { design: 'SPADE', value: 10 },
      { design: 'CLOVER', value: 10 },
    ],
    melds: [],
    red3Count: 0,
    red3s: [],
    roundScore: 0,
    scoreBreakdown: {
      cardPoints: 0,
      naturalCanastaBonus: 0,
      mixedCanastaBonus: 0,
      escaleraBonus: 0,
      boliviaBonus: 0,
      red3Bonus: 0,
      red3Penalty: 0,
      goOutBonus: 0,
      handPenalty: 0,
    },
    cumulativeScore: 0,
    hasCanasta: false,
    hasEscalera: false,
    hasBolivia: false,
    hasInitMeld: false,
  },
  {
    id: 1,
    team: 1,
    isHuman: false,
    cardCount: 13,
    cards: [],
    melds: [],
    red3Count: 0,
    red3s: [],
    roundScore: 0,
    scoreBreakdown: {
      cardPoints: 0,
      naturalCanastaBonus: 0,
      mixedCanastaBonus: 0,
      escaleraBonus: 0,
      boliviaBonus: 0,
      red3Bonus: 0,
      red3Penalty: 0,
      goOutBonus: 0,
      handPenalty: 0,
    },
    cumulativeScore: 0,
    hasCanasta: false,
    hasEscalera: false,
    hasBolivia: false,
    hasInitMeld: false,
  },
  {
    id: 2,
    team: 0,
    isHuman: false,
    cardCount: 13,
    cards: [],
    melds: [],
    red3Count: 0,
    red3s: [],
    roundScore: 0,
    scoreBreakdown: {
      cardPoints: 0,
      naturalCanastaBonus: 0,
      mixedCanastaBonus: 0,
      escaleraBonus: 0,
      boliviaBonus: 0,
      red3Bonus: 0,
      red3Penalty: 0,
      goOutBonus: 0,
      handPenalty: 0,
    },
    cumulativeScore: 0,
    hasCanasta: false,
    hasEscalera: false,
    hasBolivia: false,
    hasInitMeld: false,
  },
  {
    id: 3,
    team: 1,
    isHuman: false,
    cardCount: 13,
    cards: [],
    melds: [],
    red3Count: 0,
    red3s: [],
    roundScore: 0,
    scoreBreakdown: {
      cardPoints: 0,
      naturalCanastaBonus: 0,
      mixedCanastaBonus: 0,
      escaleraBonus: 0,
      boliviaBonus: 0,
      red3Bonus: 0,
      red3Penalty: 0,
      goOutBonus: 0,
      handPenalty: 0,
    },
    cumulativeScore: 0,
    hasCanasta: false,
    hasEscalera: false,
    hasBolivia: false,
    hasInitMeld: false,
  },
];

/** Base Bolivia state used as the default for {@link makeBoliviaState}. A 4-player 2-team Canasta variant with three decks; defaults to the human Draw phase (phase 0). */
const baseBoliviaState: BoliviaResponse = {
  minMeld: 50,
  players: baseBoliviaPlayers,
  teamScores: [0, 0],
  phase: 0,
  roundNumber: 1,
  currentPlayerIdx: 0,
  discardTop: { design: 'SPADE', value: 5 },
  drawPileCount: 90,
  discardPileCount: 1,
  isFrozen: false,
  gameEndFlag: false,
  winnerIdx: -1,
  canGoOut: false,
  message: '',
  messageCode: 'bolivia.drawPhase',
  config: { cpuDifficulty: 1, pointLimit: 10000 },
};

/**
 * Creates a {@link BoliviaResponse} with sensible defaults (the human Draw
 * phase, phase 0). Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial BoliviaResponse fields to override.
 * @returns A complete BoliviaResponse suitable for use in tests.
 */
export function makeBoliviaState(overrides?: Partial<BoliviaResponse>): BoliviaResponse {
  return { ...baseBoliviaState, ...overrides };
}

/** Base Samba players (seat 0 human on team 0; seats 1-3 hidden CPUs). */
const baseSambaPlayers: SambaPlayerData[] = [
  {
    id: 0,
    team: 0,
    isHuman: true,
    cardCount: 13,
    cards: [
      { design: 'SPADE', value: 7 },
      { design: 'CLOVER', value: 7 },
      { design: 'HEART', value: 7 },
      { design: 'SPADE', value: 10 },
      { design: 'CLOVER', value: 10 },
    ],
    melds: [],
    red3Count: 0,
    red3s: [],
    roundScore: 0,
    cumulativeScore: 0,
    hasCanasta: false,
    hasSamba: false,
    hasInitMeld: false,
  },
  {
    id: 1,
    team: 1,
    isHuman: false,
    cardCount: 13,
    cards: [],
    melds: [],
    red3Count: 0,
    red3s: [],
    roundScore: 0,
    cumulativeScore: 0,
    hasCanasta: false,
    hasSamba: false,
    hasInitMeld: false,
  },
  {
    id: 2,
    team: 0,
    isHuman: false,
    cardCount: 13,
    cards: [],
    melds: [],
    red3Count: 0,
    red3s: [],
    roundScore: 0,
    cumulativeScore: 0,
    hasCanasta: false,
    hasSamba: false,
    hasInitMeld: false,
  },
  {
    id: 3,
    team: 1,
    isHuman: false,
    cardCount: 13,
    cards: [],
    melds: [],
    red3Count: 0,
    red3s: [],
    roundScore: 0,
    cumulativeScore: 0,
    hasCanasta: false,
    hasSamba: false,
    hasInitMeld: false,
  },
];

/** Base Samba state used as the default for {@link makeSambaState}. A 4-player 2-team Canasta variant with three decks; defaults to the human Draw phase (phase 0). */
const baseSambaState: SambaResponse = {
  minMeld: 50,
  players: baseSambaPlayers,
  teamScores: [0, 0],
  phase: 0,
  roundNumber: 1,
  currentPlayerIdx: 0,
  discardTop: { design: 'SPADE', value: 5 },
  drawPileCount: 90,
  discardPileCount: 1,
  isFrozen: false,
  gameEndFlag: false,
  winnerIdx: -1,
  message: '',
  messageCode: 'samba.drawPhase',
  config: { cpuDifficulty: 1, pointLimit: 10000, goOutRequiredMelds: 2 },
  completedMelds: [0, 0],
};

/**
 * Creates a {@link SambaResponse} with sensible defaults (the human Draw
 * phase, phase 0). Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial SambaResponse fields to override.
 * @returns A complete SambaResponse suitable for use in tests.
 */
export function makeSambaState(overrides?: Partial<SambaResponse>): SambaResponse {
  return { ...baseSambaState, ...overrides };
}

/** Base Sakura state used as the default for {@link makeSakuraState}. Defaults to a human Play turn. */
const baseSakuraState: SakuraResponse = {
  players: [
    {
      id: 0,
      name: 'YOU',
      isHuman: true,
      cardCount: 3,
      cards: [
        hanafudaCard('🌸', '桜·光', 'gold'),
        hanafudaCard('🎋', '柳·カス', 'black'),
        hanafudaCard('🐦', '梅·タネ', 'purple'),
      ],
      taken: [],
      takenCount: 0,
      cardPoints: 0,
      bonuses: [],
      bonusPoints: 0,
      totalPoints: 0,
      score: 0,
      roundScore: 0,
      roundWins: 0,
    },
    {
      id: 1,
      name: 'CPU1',
      isHuman: false,
      cardCount: 3,
      cards: [],
      taken: [],
      takenCount: 0,
      cardPoints: 0,
      bonuses: [],
      bonusPoints: 0,
      totalPoints: 0,
      score: 0,
      roundScore: 0,
      roundWins: 0,
    },
    {
      id: 2,
      name: 'CPU2',
      isHuman: false,
      cardCount: 3,
      cards: [],
      taken: [],
      takenCount: 0,
      cardPoints: 0,
      bonuses: [],
      bonusPoints: 0,
      totalPoints: 0,
      score: 0,
      roundScore: 0,
      roundWins: 0,
    },
  ],
  phase: 0,
  round: 1,
  totalRounds: 3,
  currentTurn: 0,
  dealer: 0,
  fieldCards: [hanafudaCard('🌸', '桜·カス', 'black'), hanafudaCard('🌕', '芒·光', 'gold')],
  stockCount: 21,
  captureOptions: { 0: [0] },
  choiceOptions: {},
  winner: -1,
  gameEndFlag: false,
  isHumanTurn: true,
  lastResult: null,
  hint: null,
  message: '',
  config: { seats: 3, rounds: 3 },
};

/**
 * Creates a {@link SakuraResponse} with sensible defaults (a human Play turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial SakuraResponse fields to override.
 * @returns A complete SakuraResponse suitable for use in tests.
 */
export function makeSakuraState(overrides?: Partial<SakuraResponse>): SakuraResponse {
  return { ...baseSakuraState, ...overrides };
}

/** Base Zwanzigerrufen state used as the default for {@link makeZwanzigerrufenState}. Defaults to a human bid turn. */
const baseZwanzigerrufenState: ZwanzigerrufenResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 3,
      cards: [
        { design: 'SPADE', value: 8, glyph: '♠', label: 'K', color: 'black', deck: 'tarot' },
        { design: 'HEART', value: 3, glyph: '♥', label: '3', color: 'red', deck: 'tarot' },
        { design: 'SPADE', value: 1, glyph: '✦', label: '20', color: 'purple', deck: 'tarot' },
      ],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
      isPartner: false,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 3,
      cards: [],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
      isPartner: false,
    },
    {
      id: 2,
      isHuman: false,
      cardCount: 3,
      cards: [],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
      isPartner: false,
    },
    {
      id: 3,
      isHuman: false,
      cardCount: 3,
      cards: [],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
      isPartner: false,
    },
  ],
  phase: 0,
  roundNumber: 1,
  totalRounds: 4,
  trickNumber: 0,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  bidPlayerIdx: 0,
  highestBid: 0,
  declarerIdx: -1,
  contract: 0,
  contractName: 'pass',
  calledTrump: -1,
  partnerIdx: -1,
  partnerRevealed: false,
  talonCount: 6,
  currentTrick: [],
  lastTrickWinner: -1,
  lastTrickCards: [],
  outcome: 0,
  breakdown: null,
  playableIndices: [0, 1, 2],
  discardableIndices: [],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetDeals: 4 },
};

/**
 * Creates a {@link ZwanzigerrufenResponse} with sensible defaults (a human bid turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial ZwanzigerrufenResponse fields to override.
 * @returns A complete ZwanzigerrufenResponse suitable for use in tests.
 */
export function makeZwanzigerrufenState(overrides?: Partial<ZwanzigerrufenResponse>): ZwanzigerrufenResponse {
  return { ...baseZwanzigerrufenState, ...overrides };
}

/** Base Tapp Tarock state used as the default for {@link makeTappTarockState}. */
const baseTappTarockState: TappTarockResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 16,
      cards: [
        { design: 'SPADE', value: 8, glyph: '♠', label: 'K', color: 'black', deck: 'tarot' },
        { design: 'HEART', value: 3, glyph: '♥', label: '3', color: 'red', deck: 'tarot' },
      ],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
    },
    { id: 1, isHuman: false, cardCount: 16, cards: [], trickCount: 0, cardPoints: 0, score: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 16, cards: [], trickCount: 0, cardPoints: 0, score: 0, isDeclarer: false },
  ],
  phase: 0,
  roundNumber: 1,
  totalRounds: 4,
  trickNumber: 0,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  bidPlayerIdx: 0,
  highestBid: 0,
  declarerIdx: -1,
  contract: 0,
  contractName: 'pass',
  talonCount: 6,
  currentTrick: [],
  lastTrickWinner: -1,
  lastTrickCards: [],
  outcome: 0,
  breakdown: null,
  playableIndices: [0, 1],
  discardableIndices: [],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetDeals: 4 },
};

/** Creates a complete Tapp Tarock response suitable for page and hint tests. */
export function makeTappTarockState(overrides?: Partial<TappTarockResponse>): TappTarockResponse {
  return { ...baseTappTarockState, ...overrides };
}

/** Base Troggu state used as the default for {@link makeTrogguState}. Defaults to a human bid turn. */
const baseTrogguState: TrogguResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 3,
      cards: [
        { design: 'SPADE', value: 14, glyph: '♠', label: 'K', color: 'black', deck: 'tarot' },
        { design: 'HEART', value: 3, glyph: '♥', label: '3', color: 'red', deck: 'tarot' },
        { design: 'SPADE', value: 21, glyph: '✦', label: '21', color: 'purple', deck: 'tarot' },
      ],
      trickCount: 0,
      cardPoints: 0,
      score: 0,
      isDeclarer: false,
    },
    { id: 1, isHuman: false, cardCount: 3, cards: [], trickCount: 0, cardPoints: 0, score: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 3, cards: [], trickCount: 0, cardPoints: 0, score: 0, isDeclarer: false },
    { id: 3, isHuman: false, cardCount: 3, cards: [], trickCount: 0, cardPoints: 0, score: 0, isDeclarer: false },
  ],
  phase: 0,
  roundNumber: 1,
  totalRounds: 4,
  trickNumber: 0,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  bidPlayerIdx: 0,
  highestBid: 0,
  highestBidder: -1,
  declarerIdx: -1,
  contract: 0,
  contractName: 'pass',
  soloTarget: 92,
  talonCount: 6,
  currentTrick: [],
  lastTrickWinner: -1,
  lastTrickCards: [],
  outcome: 0,
  breakdown: null,
  playableIndices: [0, 1, 2],
  gameEndFlag: false,
  winnerPlayer: -1,
  isHumanTurn: true,
  hint: null,
  message: '',
  config: { cpuDifficulty: 1, targetDeals: 4 },
};

/**
 * Creates a {@link TrogguResponse} with sensible defaults (a human bid turn).
 * Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial TrogguResponse fields to override.
 * @returns A complete TrogguResponse suitable for use in tests.
 */
export function makeTrogguState(overrides?: Partial<TrogguResponse>): TrogguResponse {
  return { ...baseTrogguState, ...overrides };
}

/** Base H.O.R.S.E. state used as the default for {@link makeHorseState}. Defaults to the human's turn in hold'em. */
const baseHorseState: HorseResponse = {
  seats: [
    {
      id: 0,
      name: 'YOU',
      isHuman: true,
      chips: 1000,
      folded: false,
      allIn: false,
      handName: '',
      cards: [
        { design: 'SPADE', value: 14, glyph: '\u2660', label: 'A', color: 'black', deck: 'standard' },
        { design: 'HEART', value: 13, glyph: '\u2665', label: 'K', color: 'red', deck: 'standard' },
      ],
    },
    { id: 1, name: 'CPU1', isHuman: false, chips: 1000, folded: false, allIn: false, cards: [] },
    { id: 2, name: 'CPU2', isHuman: false, chips: 1000, folded: false, allIn: false, cards: [] },
    { id: 3, name: 'CPU3', isHuman: false, chips: 1000, folded: false, allIn: false, cards: [] },
  ],
  phase: 0,
  discipline: 0,
  disciplineLetter: 'H',
  disciplineName: 'holdem',
  disciplinePosition: 1,
  disciplineTotal: 5,
  handInDiscipline: 1,
  handNumber: 1,
  currentTurn: 0,
  humanSeat: 0,
  isHumanTurn: true,
  communityCards: [],
  pot: 30,
  toCall: 20,
  minRaise: 20,
  maxBetAmount: 0,
  smallBlind: 5,
  bigBlind: 10,
  ante: 0,
  bringIn: 0,
  tablePhase: 0,
  gameEndFlag: false,
  winnerSeat: -1,
  variant: 0,
  rotation: [0, 1, 2, 3, 4],
  isDrawPhase: false,
  drawIndex: 0,
  message: '',
  config: { seats: 4, initialChips: 1000, handsPerDiscipline: 2 },
};

/**
 * Creates a {@link HorseResponse} with sensible defaults (the human to act in
 * the hold'em leg). Any field can be overridden via the `overrides` parameter.
 *
 * @param overrides - Partial HorseResponse fields to override.
 * @returns A complete HorseResponse suitable for use in tests.
 */
export function makeHorseState(overrides?: Partial<HorseResponse>): HorseResponse {
  return { ...baseHorseState, ...overrides };
}

/** One Unsun Karuta card face, procedurally rendered (ADR-0033). */
const unsunCard = (
  design: 'SPADE' | 'CLOVER' | 'HEART' | 'DIAMOND' | 'JOKER',
  value: number,
  glyph: string,
  label: string,
) => ({
  design,
  value,
  glyph,
  label,
  // 丸物 (コツ・オウル・クル) は赤、長物 (パオ・イス) は黒。
  color: design === 'SPADE' || design === 'CLOVER' ? 'black' : 'red',
  deck: 'unsun',
  unsunSuit: ({ SPADE: 'pao', CLOVER: 'isu', HEART: 'kotsu', DIAMOND: 'oru', JOKER: 'kuru' } as const)[design],
  ...(['sota', 'uma', 'kiri', 'un', 'sun', 'robai'][value - 10]
    ? {
        kind: ['sota', 'uma', 'kiri', 'un', 'sun', 'robai'][value - 10] as
          | 'sota'
          | 'uma'
          | 'kiri'
          | 'un'
          | 'sun'
          | 'robai',
      }
    : {}),
});

/** A CPU seat at the eight-handed table; cards are hidden. */
const unsunCpuSeat = (id: number, isDealer = false) => ({
  id,
  isHuman: false,
  team: id % 2,
  cardCount: 9,
  cards: [],
  trickCount: 0,
  isDealer,
});

/**
 * Base Unsun Karuta state used as the default for {@link makeUnsunKarutaState}.
 * Defaults to the human on lead, first trick of the first deal, kotsu trump.
 */
const baseUnsunKarutaState: UnsunKarutaResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      team: 0,
      cardCount: 4,
      cards: [
        unsunCard('SPADE', 9, '棒', '9'),
        unsunCard('HEART', 1, '杯', '1'),
        unsunCard('HEART', 13, '杯', 'ウン'),
        unsunCard('JOKER', 5, '巴', '5'),
      ],
      trickCount: 0,
      isDealer: false,
    },
    unsunCpuSeat(1),
    unsunCpuSeat(2),
    unsunCpuSeat(3),
    unsunCpuSeat(4),
    unsunCpuSeat(5),
    unsunCpuSeat(6),
    unsunCpuSeat(7, true),
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 1,
  trickCount: 9,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 7,
  humanTeam: 0,
  trumpSuit: 3,
  trumpSuitName: 'kotsu',
  trumpCard: unsunCard('HEART', 12, '杯', 'キリ'),
  mustFollow: false,
  declarationKind: 0,
  declared: false,
  canDeclare: true,
  currentTrick: [],
  teamTricks: [0, 0],
  teamScores: [0, 0],
  teamCapturedTricks: [[], []],
  lastTrickWinner: -1,
  result: 0,
  playableIndices: [0, 1, 2, 3],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: true,
  hint: null,
  config: { cpuDifficulty: 1, targetDeals: 4 },
  message: '',
  messageCode: '',
};

/**
 * Creates a {@link UnsunKarutaResponse} with sensible defaults (the human on
 * lead in the first trick of a four-deal match).
 *
 * @param overrides - Partial UnsunKarutaResponse fields to override.
 * @returns A complete UnsunKarutaResponse suitable for use in tests.
 */
export function makeUnsunKarutaState(overrides?: Partial<UnsunKarutaResponse>): UnsunKarutaResponse {
  return { ...baseUnsunKarutaState, ...overrides };
}

/** One 32-card Quodlibet card. */
const quodCard = (design: 'SPADE' | 'CLOVER' | 'HEART' | 'DIAMOND', value: number) => ({
  design,
  value,
  color: design === 'HEART' || design === 'DIAMOND' ? 'red' : 'black',
});

/** A CPU seat; cards are hidden except in the third wheel. */
const quodCpuSeat = (id: number, isDealer = false) => ({
  id,
  isHuman: false,
  cardCount: 8,
  cards: [],
  trickCount: 0,
  penalty: 0,
  dealPoints: 0,
  outRank: 0,
  isDealer,
});

/**
 * Base Quodlibet state used as the default for {@link makeQuodlibetState}.
 * Defaults to the human dealing the first deal, so the contract choice is open.
 */
const baseQuodlibetState: QuodlibetResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 4,
      cards: [quodCard('SPADE', 1), quodCard('SPADE', 9), quodCard('HEART', 13), quodCard('DIAMOND', 12)],
      trickCount: 0,
      penalty: 0,
      dealPoints: 0,
      outRank: 0,
      isDealer: true,
    },
    quodCpuSeat(1),
    quodCpuSeat(2),
    quodCpuSeat(3),
  ],
  phase: 'selectContract',
  dealNumber: 0,
  totalDeals: 12,
  roundNumber: 1,
  dealerIdx: 0,
  currentContract: -1,
  currentContractName: 'unknown',
  availableContracts: [0, 1, 2, 3],
  availableContractNames: ['plus', 'minus', 'badNeighbour', 'alarich'],
  isShedding: false,
  trickNumber: 1,
  trickCount: 8,
  currentPlayerIdx: 1,
  leadPlayerIdx: 1,
  currentTrick: [],
  lastTrick: [],
  lastTrickWinner: -1,
  playableIndices: [],
  canPass: false,
  tablePlaced: [[], [], [], []],
  stack: [],
  lastDeal: null,
  dealHistory: [],
  winners: [0, 1, 2, 3],
  gameEndFlag: false,
  isHumanTurn: true,
  isContractPhase: true,
  hint: null,
  hintContract: -1,
  config: { cpuDifficulty: 1, autoSelectContract: false },
  message: '',
  messageCode: '',
};

/**
 * Creates a {@link QuodlibetResponse} with sensible defaults (the human dealing
 * the first deal, so the contract choice is open).
 *
 * @param overrides - Partial QuodlibetResponse fields to override.
 * @returns A complete QuodlibetResponse suitable for use in tests.
 */
export function makeQuodlibetState(overrides?: Partial<QuodlibetResponse>): QuodlibetResponse {
  return { ...baseQuodlibetState, ...overrides };
}

/** One 52-card Dehla Pakad card. */
const dpCard = (design: 'SPADE' | 'CLOVER' | 'HEART' | 'DIAMOND', value: number) => ({
  design,
  value,
  color: design === 'HEART' || design === 'DIAMOND' ? 'red' : 'black',
});

/** A CPU seat; cards are hidden. */
const dpCpuSeat = (id: number, isDealer = false, isTrumpChooser = false) => ({
  id,
  isHuman: false,
  team: id % 2,
  cardCount: 5,
  cards: [],
  gatheredCount: 0,
  gatheredCards: [],
  isDealer,
  isTrumpChooser,
});

/**
 * Base Dehla Pakad state used as the default for {@link makeDehlaPakadState}.
 * Defaults to the human calling the trump from the first five cards, which is
 * where a fresh game opens (seat 3 deals, so seat 0 calls).
 */
const baseDehlaPakadState: DehlaPakadResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      team: 0,
      cardCount: 5,
      cards: [dpCard('SPADE', 1), dpCard('SPADE', 10), dpCard('HEART', 13), dpCard('CLOVER', 4), dpCard('DIAMOND', 7)],
      gatheredCount: 0,
      gatheredCards: [],
      isDealer: false,
      isTrumpChooser: true,
    },
    dpCpuSeat(1),
    dpCpuSeat(2),
    dpCpuSeat(3, true),
  ],
  phase: 'selectTrump',
  handNumber: 1,
  dealerIdx: 3,
  trumpChooserIdx: 0,
  trumpSuit: -1,
  trumpSuitName: 'unknown',
  trickNumber: 1,
  trickCount: 13,
  currentPlayerIdx: 0,
  leadPlayerIdx: 0,
  currentTrick: [],
  lastTrick: [],
  lastTrickWinner: -1,
  prevTrickWinner: -1,
  centrePileCount: 0,
  centrePileTens: 0,
  playableIndices: [],
  teamTens: [0, 0],
  teamKots: [0, 0],
  humanTeam: 0,
  streakTeam: -1,
  streakCount: 0,
  lastHand: null,
  handHistory: [],
  gameEndFlag: false,
  winnerTeam: -1,
  isHumanTurn: true,
  isTrumpPhase: true,
  hint: null,
  hintTrumpSuit: -1,
  config: { cpuDifficulty: 1, targetKots: 2 },
  message: '',
  messageCode: '',
};

/**
 * Creates a {@link DehlaPakadResponse} with sensible defaults (the human
 * calling the trump on the first hand).
 *
 * @param overrides - Partial DehlaPakadResponse fields to override.
 * @returns A complete DehlaPakadResponse suitable for use in tests.
 */
export function makeDehlaPakadState(overrides?: Partial<DehlaPakadResponse>): DehlaPakadResponse {
  return { ...baseDehlaPakadState, ...overrides };
}

/**
 * One Sutda card.
 *
 * **The month does not survive in `design`.** The Go presenter runs every card
 * through the shared 52-card design mapping, so months 1-4 come back as
 * SPADE/CLOVER/HEART/DIAMOND and 5-10 all collapse to JOKER — the month lives
 * in the procedural face's `label`, which is what the page reads. This factory
 * reproduces that mapping rather than inventing a cleaner one.
 */
const sutdaCard = (month: number, copyIdx: number) => {
  const designs = ['JOKER', 'SPADE', 'CLOVER', 'HEART', 'DIAMOND'] as const;
  const gwang = copyIdx === 1 && [1, 3, 8].includes(month);
  return {
    design: (month <= 4 ? designs[month] : 'JOKER') as (typeof designs)[number],
    value: copyIdx,
    glyph: '🎴',
    label: gwang ? `${month}光` : String(month),
    color: gwang ? 'gold' : 'black',
    deck: 'hanafuda',
  };
};

/** A CPU seat; cards are hidden until the showdown. */
const sutdaCpuSeat = (id: number, isDealer = false) => ({
  id,
  isHuman: false,
  cardCount: 2,
  cards: [],
  chips: 990,
  bet: 10,
  folded: false,
  revealed: false,
  handName: '',
  handRank: 0,
  isDealer,
});

/**
 * Base Sutda state used as the default for {@link makeSutdaState}. Defaults to
 * the human on turn in the betting round with nothing yet to call.
 */
const baseSutdaState: SutdaResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 2,
      cards: [sutdaCard(3, 1), sutdaCard(8, 1)],
      chips: 990,
      bet: 10,
      folded: false,
      revealed: false,
      handName: 'gwang38',
      handRank: 903,
      isDealer: false,
    },
    sutdaCpuSeat(1),
    sutdaCpuSeat(2, true),
  ],
  phase: 'bet',
  handNumber: 1,
  dealerIdx: 2,
  currentPlayerIdx: 0,
  pot: 30,
  currentBet: 10,
  callAmount: 0,
  canRaise: true,
  raiseCount: 0,
  maxRaises: 3,
  betUnit: 20,
  humanHandName: 'gwang38',
  lastResult: null,
  gameEndFlag: false,
  winnerIdx: -1,
  isHumanTurn: true,
  isShowdown: false,
  hintAction: '',
  hintReason: '',
  config: { cpuDifficulty: 1, seats: 3, startChips: 1000 },
  message: '',
  messageCode: '',
};

/**
 * Creates a {@link SutdaResponse} with sensible defaults (the human on turn in
 * the betting round holding the top hand).
 *
 * @param overrides - Partial SutdaResponse fields to override.
 * @returns A complete SutdaResponse suitable for use in tests.
 */
export function makeSutdaState(overrides?: Partial<SutdaResponse>): SutdaResponse {
  return { ...baseSutdaState, ...overrides };
}

/** One 40-card Italian card for Cirulla. */
const cirCard = (design: 'SPADE' | 'CLOVER' | 'HEART' | 'DIAMOND', value: number) => ({
  design,
  value,
  color: design === 'HEART' || design === 'DIAMOND' ? 'red' : 'black',
});

/**
 * Base Cirulla state used as the default for {@link makeCirullaState}.
 * Defaults to the human on turn with four cards on the table.
 */
const baseCirullaState: CirullaResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cards: [cirCard('SPADE', 3), cirCard('HEART', 5), cirCard('DIAMOND', 1)],
      cardCount: 3,
      capturedCount: 0,
      denariCount: 0,
      hasSetteBello: false,
      scope: 0,
      bonusPoints: 0,
      score: 0,
      isDealer: false,
      lastBonus: '',
    },
    {
      id: 1,
      isHuman: false,
      cards: [],
      cardCount: 3,
      capturedCount: 0,
      denariCount: 0,
      hasSetteBello: false,
      scope: 0,
      bonusPoints: 0,
      score: 0,
      isDealer: true,
      lastBonus: '',
    },
  ],
  phase: 'play',
  roundNumber: 1,
  dealerIdx: 1,
  currentPlayerIdx: 0,
  table: [cirCard('CLOVER', 7), cirCard('DIAMOND', 12), cirCard('SPADE', 2), cirCard('HEART', 6)],
  deckRemaining: 30,
  lastCapturer: -1,
  // 手札 0 (♠3) は場の [2] を取れる。手札 2 (♦A) は場を総取りできる。
  captureOptions: [[[2]], [], [[0, 1, 2, 3]]],
  lastResult: null,
  gameEndFlag: false,
  winnerIdx: -1,
  isHumanTurn: true,
  hintHandIdx: -1,
  hintCaptureIdxs: [],
  hintReason: '',
  config: { cpuDifficulty: 1, targetScore: 51 },
  message: '',
  messageCode: '',
};

/**
 * Creates a {@link CirullaResponse} with sensible defaults (the human on turn
 * with four cards on the table).
 *
 * @param overrides - Partial CirullaResponse fields to override.
 * @returns A complete CirullaResponse suitable for use in tests.
 */
export function makeCirullaState(overrides?: Partial<CirullaResponse>): CirullaResponse {
  return { ...baseCirullaState, ...overrides };
}

/**
 * Base Diloti state used as the default for {@link makeDilotiState}.
 * Defaults to the human on turn with four cards and one declaration on the table.
 */
const baseDilotiState: DilotiResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cards: [cirCard('SPADE', 3), cirCard('HEART', 5), cirCard('CLOVER', 11)],
      cardCount: 3,
      capturedCount: 0,
      xeri: 0,
      score: 0,
      isDealer: false,
    },
    {
      id: 1,
      isHuman: false,
      cards: [],
      cardCount: 3,
      capturedCount: 0,
      xeri: 0,
      score: 0,
      isDealer: true,
    },
  ],
  phase: 'play',
  roundNumber: 1,
  dealerIdx: 1,
  currentPlayerIdx: 0,
  table: [cirCard('CLOVER', 3), cirCard('DIAMOND', 11), cirCard('SPADE', 2), cirCard('HEART', 1)],
  declarations: [{ ownerIdx: 1, value: 5, groups: [[cirCard('SPADE', 5)]], isGroup: false }],
  deckRemaining: 36,
  lastCapturer: -1,
  // 手札 0 (♠3) は場の [0] を取るか、[2]+[3] (2+1=3) を取れる。
  // 手札 1 (♥5) は宣言 5 を取れる。手札 2 (♣J) は場の [1] (♦J) を取れる。
  takeOptions: [
    [
      { tableIdxs: [0], declIdxs: [] },
      { tableIdxs: [2, 3], declIdxs: [] },
    ],
    [{ tableIdxs: [], declIdxs: [0] }],
    [{ tableIdxs: [1], declIdxs: [] }],
  ],
  declareOptions: [[], [{ value: 8, tableIdxs: [0] }], []],
  canTrail: [true, true, false],
  lastResult: null,
  gameEndFlag: false,
  winnerIdx: -1,
  isHumanTurn: true,
  hintHandIdx: -1,
  hintAction: '',
  hintTableIdxs: [],
  hintDeclIdxs: [],
  hintDeclValue: 0,
  hintReason: '',
  config: { cpuDifficulty: 1, targetScore: 61 },
  message: '',
  messageCode: '',
};

/**
 * Creates a {@link DilotiResponse} with sensible defaults (the human on turn
 * with four cards and one declaration on the table).
 *
 * @param overrides - Partial DilotiResponse fields to override.
 * @returns A complete DilotiResponse suitable for use in tests.
 */
export function makeDilotiState(overrides?: Partial<DilotiResponse>): DilotiResponse {
  return { ...baseDilotiState, ...overrides };
}

/**
 * Base Comet state used as the default for {@link makeCometState}.
 * Defaults to the human leading a fresh sequence at a four-seat table.
 */
const baseCometState: CometResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      // 手札 2 は 9♦ = コメット。どのランクの代わりにもなる。
      cards: [cirCard('SPADE', 5), cirCard('HEART', 12), cirCard('DIAMOND', 9)],
      cardCount: 3,
      score: 0,
      isDealer: false,
    },
    { id: 1, isHuman: false, cards: [], cardCount: 3, score: 0, isDealer: false },
    { id: 2, isHuman: false, cards: [], cardCount: 3, score: 0, isDealer: false },
    { id: 3, isHuman: false, cards: [], cardCount: 3, score: 0, isDealer: true },
  ],
  phase: 'play',
  roundNumber: 1,
  dealerIdx: 3,
  currentPlayerIdx: 0,
  pile: [],
  need: 0,
  deadCount: 3,
  lastPlayerIdx: -1,
  // 先頭なので 3 枚とも出せる。
  playableIdxs: [0, 1, 2],
  lastResult: null,
  gameEndFlag: false,
  winnerIdx: -1,
  isHumanTurn: true,
  hintHandIdx: -1,
  hintReason: '',
  config: { cpuDifficulty: 1, players: 4, targetScore: 100 },
  message: '',
  messageCode: '',
};

/**
 * Creates a {@link CometResponse} with sensible defaults (the human leading a
 * fresh sequence at a four-seat table).
 *
 * @param overrides - Partial CometResponse fields to override.
 * @returns A complete CometResponse suitable for use in tests.
 */
export function makeCometState(overrides?: Partial<CometResponse>): CometResponse {
  return { ...baseCometState, ...overrides };
}

const baseCribbageState: CribbageResponse = {
  players: [
    { id: 0, isHuman: true, cardCount: 0, cards: [], roundScore: 0, cumulativeScore: 0 },
    { id: 1, isHuman: false, cardCount: 0, cards: [], roundScore: 0, cumulativeScore: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  crib: [],
  starter: null,
  pegCount: 0,
  pegPlayedCards: [],
  pegPlayedBy: [],
  pegScoreEvents: [],
  showPhaseStep: 0,
  handScoreDetails: [null, null, null],
  gameEndFlag: false,
  winnerIdx: -1,
  message: '',
  config: { cpuDifficulty: 1, pointLimit: 121 },
};

/** Creates a Cribbage API state with neutral defaults for page tests. */
export function makeCribbageState(overrides?: Partial<CribbageResponse>): CribbageResponse {
  return { ...baseCribbageState, ...overrides };
}

/** Face-up card helper for the Baccarat Banque factories. **Baccarat deals nothing hidden.** */
const bbqCard = (design: 'SPADE' | 'CLOVER' | 'HEART' | 'DIAMOND', value: number) => ({
  design,
  value,
});

/**
 * Base Baccarat Banque state used as the default for {@link makeBaccaratBanqueState}.
 *
 * Defaults to the banker's decision on coup 2 — deliberately not coup 1, so a
 * test that asserts on `bankHeld` cannot pass by reading a hardcoded 1.
 * The right tableau has already been forced to draw at 3; the left stands at 7.
 */
const baseBaccaratBanqueState: BaccaratBanqueResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      role: 'banker',
      cards: [bbqCard('SPADE', 3), bbqCard('HEART', 3)],
      total: 6,
      chips: 1000,
      bet: 0,
      drawn: false,
    },
    {
      id: 1,
      isHuman: false,
      role: 'right',
      cards: [bbqCard('CLOVER', 1), bbqCard('DIAMOND', 2), bbqCard('SPADE', 10)],
      total: 3,
      chips: 1000,
      bet: 50,
      drawn: true,
    },
    {
      id: 2,
      isHuman: false,
      role: 'left',
      cards: [bbqCard('HEART', 3), bbqCard('CLOVER', 4)],
      total: 7,
      chips: 1000,
      bet: 50,
      drawn: false,
    },
  ],
  phase: 'banker',
  coupNumber: 2,
  bankHeld: 2,
  shoeRemaining: 141,
  shoeComposition: [40, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 8, 8],
  drawWinPercent: [68, 31],
  drawTiePercent: [0, 0],
  drawLosePercent: [32, 69],
  retired: false,
  gameEndFlag: false,
  winnerIdx: -1,
  isHumanTurn: true,
  hintDraw: true,
  hintReason: 'behind_both',
  config: { cpuDifficulty: 1, startChips: 1000, betAmount: 50 },
  message: '',
  messageCode: 'baccaratbanque.bankerPhase',
};

/**
 * Creates a {@link BaccaratBanqueResponse} with sensible defaults (the banker's
 * decision on the second coup of a bank that has already survived one).
 *
 * @param overrides - Partial BaccaratBanqueResponse fields to override.
 * @returns A complete BaccaratBanqueResponse suitable for use in tests.
 */
export function makeBaccaratBanqueState(overrides?: Partial<BaccaratBanqueResponse>): BaccaratBanqueResponse {
  return { ...baseBaccaratBanqueState, ...overrides };
}

/** Card helper for the Continental Rummy factories. */
const contCard = (design: 'SPADE' | 'CLOVER' | 'HEART' | 'DIAMOND' | 'JOKER', value: number) => ({
  design,
  value,
});

/** Three consecutive cards of one suit — one legal sequence. */
const contRun = (design: 'SPADE' | 'CLOVER' | 'HEART' | 'DIAMOND', from: number) => [
  contCard(design, from),
  contCard(design, from + 1),
  contCard(design, from + 2),
];

/**
 * Base Continental Rummy state used as the default for {@link makeContinentalRummyState}.
 *
 * Defaults to the human on the **discard** step of round 2 with sixteen cards
 * — deliberately not round 1, so a test that asserts on the round cannot pass
 * by reading a hardcoded 1. The hand is five clean sequences plus one loose
 * card, so `goOutIdx` points at index 15.
 */
const baseContinentalRummyState: ContinentalRummyResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cards: [
        ...contRun('SPADE', 2),
        ...contRun('SPADE', 7),
        ...contRun('HEART', 4),
        ...contRun('CLOVER', 9),
        ...contRun('DIAMOND', 5),
        contCard('DIAMOND', 13),
      ],
      cardCount: 16,
      melds: [],
      score: 0,
      isDealer: true,
    },
    { id: 1, isHuman: false, cards: [], cardCount: 15, melds: [], score: 0, isDealer: false },
    { id: 2, isHuman: false, cards: [], cardCount: 15, melds: [], score: 0, isDealer: false },
    { id: 3, isHuman: false, cards: [], cardCount: 15, melds: [], score: 0, isDealer: false },
  ],
  phase: 'discard',
  roundNumber: 2,
  totalRounds: 3,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  stockCount: 30,
  discardTop: contCard('CLOVER', 4),
  // **5+5+5 は入らない。** 合計 15 でも上がりにならないので、ここに足さないこと。
  layouts: [
    [3, 3, 3, 3, 3],
    [4, 4, 4, 3],
    [5, 4, 3, 3],
  ],
  gameEndFlag: false,
  winnerIdx: -1,
  isHumanTurn: true,
  goOutIdx: 15,
  goOutGroups: [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [9, 10, 11],
    [12, 13, 14],
  ],
  canGoOutOnDeal: false,
  roundScoreHistory: [],
  hintDiscardIdx: 15,
  hintReason: 'go_out',
  config: { cpuDifficulty: 1, totalRounds: 3 },
  message: '',
  messageCode: 'continentalrummy.discardPhase.canGoOut',
};

/**
 * Creates a {@link ContinentalRummyResponse} with sensible defaults (the human
 * holding a completed hand on the discard step of round 2).
 *
 * @param overrides - Partial ContinentalRummyResponse fields to override.
 * @returns A complete ContinentalRummyResponse suitable for use in tests.
 */
export function makeContinentalRummyState(overrides?: Partial<ContinentalRummyResponse>): ContinentalRummyResponse {
  return { ...baseContinentalRummyState, ...overrides };
}

/**
 * Base Costly Colours state used as the default for {@link makeCostlyColoursState}.
 * Defaults to the exchange offer at the head of the first deal.
 */
const baseCostlyColoursState: CostlyColoursResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      // 手札 2 は ♥2 ── 持っているだけで点になる札。
      cards: [cirCard('CLOVER', 9), cirCard('SPADE', 6), cirCard('HEART', 2)],
      cardCount: 3,
      played: [],
      score: 0,
      isDealer: false,
      moggedIn: false,
    },
    { id: 1, isHuman: false, cards: [], cardCount: 3, played: [], score: 0, isDealer: true, moggedIn: false },
  ],
  phase: 'mog',
  dealNumber: 1,
  dealerIdx: 1,
  currentPlayerIdx: 0,
  turnUp: cirCard('CLOVER', 10),
  pile: [],
  total: 0,
  recentPlays: [],
  wentOut: -1,
  // 交換フェーズでは出せる札を渡さない。
  playableIdxs: [],
  lastResult: null,
  gameEndFlag: false,
  winnerIdx: -1,
  isHumanTurn: true,
  hintHandIdx: -1,
  hintAcceptMog: true,
  hintReason: '',
  config: { cpuDifficulty: 1, targetScore: 61 },
  message: '',
  messageCode: '',
};

/**
 * Creates a {@link CostlyColoursResponse} with sensible defaults (the exchange
 * offer at the head of the first deal).
 *
 * @param overrides - Partial CostlyColoursResponse fields to override.
 * @returns A complete CostlyColoursResponse suitable for use in tests.
 */
export function makeCostlyColoursState(overrides?: Partial<CostlyColoursResponse>): CostlyColoursResponse {
  return { ...baseCostlyColoursState, ...overrides };
}

/** Base Binokel state used as default for {@link makeBinokelState}. */
const baseBinokelState: BinokelResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 15,
      cards: [],
      score: 0,
      trickCount: 0,
      bid: 0,
      hasPassed: false,
      meldScore: 0,
      trickPoints: 0,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 15,
      cards: [],
      score: 0,
      trickCount: 0,
      bid: 0,
      hasPassed: false,
      meldScore: 0,
      trickPoints: 0,
    },
    {
      id: 2,
      isHuman: false,
      cardCount: 15,
      cards: [],
      score: 0,
      trickCount: 0,
      bid: 0,
      hasPassed: false,
      meldScore: 0,
      trickPoints: 0,
    },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 0,
  currentPlayerIdx: 0,
  bidPlayerIdx: 0,
  dealerIdx: 2,
  trumpSuit: 0,
  highestBid: 0,
  highestBidder: -1,
  currentTrick: [],
  scores: [0, 0, 0],
  gameEndFlag: false,
  winnerPlayer: -1,
  leadPlayerIdx: -1,
  playerMelds: [[], [], []],
  dabb: [],
  dabbDiscarded: [],
  validPlayIndices: [],
  meldTable: [
    { type: 0, points: 10 },
    { type: 1, points: 20 },
    { type: 2, points: 40 },
    { type: 17, points: 1500 },
  ],
  message: '',
  config: { cpuDifficulty: 1, pointLimit: 1500 },
};

/**
 * Creates a {@link BinokelResponse} with sensible defaults.
 *
 * @param overrides - Partial BinokelResponse fields to override.
 * @returns A complete BinokelResponse suitable for use in tests.
 */
export function makeBinokelState(overrides?: Partial<BinokelResponse>): BinokelResponse {
  return { ...baseBinokelState, ...overrides };
}

const baseShelemState: ShelemResponse = {
  players: [],
  phase: 0,
  roundNumber: 1,
  trickNumber: 0,
  trumpSuit: 0,
  declarerIdx: -1,
  contract: 0,
  shelemBid: false,
  minBid: 55,
  widowSize: 4,
  discardCount: 4,
  scores: [0, 0],
  roundPoints: [0, 0],
  lastTrickWinner: -1,
  lastTrickPoints: 0,
  teamTricks: [0, 0],
  currentPlayerIdx: 0,
  bidPlayerIdx: 0,
  leadPlayerIdx: 0,
  dealerIdx: 3,
  currentTrick: [],
  validPlays: [],
  gameEndFlag: false,
  winnerTeam: -1,
  config: { target: 500 },
  message: '',
};

/** Creates a Shelem response with sensible defaults. */
export function makeShelemState(overrides?: Partial<ShelemResponse>): ShelemResponse {
  return { ...baseShelemState, ...overrides };
}

/** Creates a Russian Bank state with an empty board and legal empty-pile targets. */
export function makeRussianBankState(overrides?: Partial<RussianBankResponse>): RussianBankResponse {
  return {
    phase: 1,
    currentPlayerIdx: 0,
    gameEndFlag: false,
    winnerIdx: -1,
    isHumanTurn: true,
    canCallStop: false,
    canUndo: false,
    moveCount: 0,
    tableau: [[], [], [], []],
    foundations: [[], [], [], [], [], [], [], []],
    foundationNext: Array.from({ length: 8 }, () => ({ design: '', value: 1 })),
    tableauNext: Array.from({ length: 4 }, () => ({ any: true, black: false, value: 0 })),
    players: [
      {
        id: 0,
        isHuman: true,
        reserveCount: 13,
        reserveTop: { design: 'DIAMOND', value: 7 },
        handCount: 39,
        wasteCount: 0,
        stopPoints: 0,
      },
      {
        id: 1,
        isHuman: false,
        reserveCount: 13,
        reserveTop: { design: 'HEART', value: 8 },
        handCount: 39,
        wasteCount: 0,
        stopPoints: 0,
      },
    ],
    config: { cpuDifficulty: 1 },
    message: '',
    ...overrides,
  };
}

/** Creates a Pig pass state with the human's next active recipient. */
export function makePigState(overrides?: Partial<PigResponse>): PigResponse {
  const hand: PigResponse['players'][number]['cards'] = [
    { design: 'SPADE', value: 13 },
    { design: 'HEART', value: 13 },
    { design: 'CLOVER', value: 1 },
    { design: 'DIAMOND', value: 12 },
  ];
  const players: PigResponse['players'] = Array.from({ length: 4 }, (_, id) => ({
    id,
    isHuman: id === 0,
    cardCount: 4,
    cards: id === 0 ? hand : [],
    letters: 0,
    letterWord: '',
    eliminated: false,
    hasSignalled: false,
    noticedOrder: 0,
    hasChosenPass: false,
  }));
  return {
    players,
    phase: 0,
    validPlays: [0, 1, 2, 3],
    signallerIdx: -1,
    noticedCnt: 0,
    roundLoserIdx: -1,
    letterTarget: 'PIG',
    roundNumber: 2,
    passCount: 3,
    passTargetIdx: 1,
    deckSize: 16,
    currentPlayerIdx: 0,
    gameEndFlag: false,
    winnerIdx: -1,
    message: '',
    config: { playerCnt: 4, cpuDifficulty: 1 },
    ...overrides,
  };
}

/** Creates a default Pig's Tail response. */
export function makePigsTailState(overrides?: Partial<PigsTailResponse>): PigsTailResponse {
  return {
    players: Array.from({ length: 4 }, (_, id) => ({ id, isHuman: id === 0, cardCount: 0, cards: [] })),
    circleCount: 52,
    centerTop: null,
    centerHistory: [],
    centerCount: 0,
    currentTurn: 0,
    gameEndFlag: false,
    loserIdx: -1,
    lastDrawCard: null,
    lastPenalty: false,
    cpuActions: [],
    humanAction: null,
    message: '',
    ...overrides,
  };
}

/** Creates a Mississippi Stud ante phase state. */
export function makeMississippiStudState(overrides?: Partial<MississippiStudResponse>): MississippiStudResponse {
  return {
    playerHand: [],
    communityCards: [],
    communityRevealed: [false, false, false],
    phase: 1,
    chips: 1000,
    anteAmount: 0,
    streetMultipliers: [0, 0, 0],
    folded: false,
    totalBet: 0,
    result: 0,
    handRank: 0,
    payoutMultiplier: 0,
    antePayout: 0,
    streetPayouts: [0, 0, 0],
    totalPayout: 0,
    netChange: 0,
    message: '',
    ...overrides,
  };
}

/** Creates a Rummy 500 state with sensible defaults. */
export function makeRummy500State(overrides?: Partial<Rummy500Response>): Rummy500Response {
  return {
    players: [
      { id: 0, isHuman: true, cardCount: 0, cards: [], roundScore: 0, cumulativeScore: 0, laidMelds: [] },
      { id: 1, isHuman: false, cardCount: 0, cards: [], roundScore: 0, cumulativeScore: 0, laidMelds: [] },
    ],
    layoffTargets: [],
    phase: 0,
    roundNumber: 1,
    currentPlayerIdx: 0,
    discardPile: [],
    drawPileCount: 0,
    gameEndFlag: false,
    winnerIdx: -1,
    roundEnderIdx: -1,
    message: '',
    config: { cpuDifficulty: 1, pointLimit: 500 },
    ...overrides,
  };
}

/** Creates a default Casino Hold'em state. */
export function makeCasinoHoldemState(overrides?: Partial<CasinoHoldemResponse>): CasinoHoldemResponse {
  return {
    playerHand: [],
    dealerHand: [],
    community: [],
    phase: 1,
    chips: 1000,
    anteBet: 0,
    bonusBet: 0,
    callBet: 0,
    result: 0,
    dealerQualify: false,
    antePayout: 0,
    callPayout: 0,
    bonusPayout: 0,
    totalPayout: 0,
    netChange: 0,
    playerHandRank: 0,
    dealerHandRank: 0,
    message: '',
    ...overrides,
  };
}

/** Creates a default Colour Whist state. */
export function makeColourWhistState(overrides?: Partial<ColourWhistResponse>): ColourWhistResponse {
  return {
    players: Array.from({ length: 4 }, (_, id) => ({
      id,
      isHuman: id === 0,
      cardCount: 0,
      cards: [],
      trickCount: 0,
      score: 0,
      roundScores: [],
      isDeclarerSide: false,
      hasPassed: false,
    })),
    phase: 0,
    validPlays: [],
    dealerIdx: 0,
    contract: 0,
    declarerIdx: -1,
    partnerIdx: -1,
    calledCard: null,
    trumpSuit: -1,
    troelForced: false,
    currentTurn: 0,
    isHumanTurn: true,
    currentTrick: [],
    lastTrick: [],
    lastTrickWinner: -1,
    trickCount: 0,
    declarerTricks: 0,
    roundNumber: 1,
    gameEndFlag: false,
    winnerIdx: -1,
    config: { rounds: 8 },
    message: '',
    ...overrides,
  };
}

/** Creates a default Laugh and Lie Down state with running scores for every seat. */
export function makeLaughAndLieDownState(overrides?: Partial<LaughAndLieDownResponse>): LaughAndLieDownResponse {
  const player = (id: number, isHuman: boolean) => ({
    id,
    isHuman,
    cardCount: 0,
    cards: [],
    wonCount: 8,
    laidDown: false,
    score: 0,
    runningScore: 0,
    hidden: !isHuman,
  });
  return {
    players: [player(0, true), player(1, false), player(2, false), player(3, false), player(4, false)],
    layout: [],
    phase: 0,
    currentPlayerIdx: 0,
    validIndices: [],
    threeTakeIndices: [],
    dealerIdx: 0,
    lastInIdx: -1,
    lastInBonus: 5,
    pot: 11,
    gameEndFlag: false,
    humanWon: false,
    message: '',
    ...overrides,
  };
}

/** Creates a default Minibridge state. */
export function makeMinibridgeState(overrides?: Partial<MinibridgeResponse>): MinibridgeResponse {
  return {
    players: Array.from({ length: 4 }, (_, id) => ({
      id,
      isHuman: id === 0,
      cardCount: 0,
      cards: [],
      hcp: 10,
      team: id % 2,
      trickCount: 0,
    })),
    phase: 0,
    roundNumber: 1,
    trickNumber: 0,
    contractLevel: 0,
    contractSuit: 0,
    requiredTricks: 0,
    declarerIdx: 0,
    dummyIdx: 2,
    dummyHand: [],
    lastMade: false,
    lastTricks: 0,
    teamScores: [0, 0],
    roundDelta: [0, 0],
    currentPlayerIdx: 0,
    leadPlayerIdx: 0,
    dealerIdx: 0,
    currentTrick: [],
    lastTrick: [],
    lastTrickWinner: -1,
    trickPaused: false,
    validPlays: [],
    gameEndFlag: false,
    winnerTeam: -1,
    declarerByDealerTie: false,
    config: { rounds: 4 },
    message: '',
    ...overrides,
  };
}
