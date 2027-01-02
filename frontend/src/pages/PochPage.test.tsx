import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pochApi } from '../api/gameApi';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CardDesign, PochPlayer, PochResponse } from '../types/card';
import { PochPhase } from '../types/phases';
import { PochPage } from './PochPage';

const mobileState = vi.hoisted(() => ({ isMobile: true }));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useIsMobile: () => mobileState.isMobile,
    useCardDimensions: () => ({ ...actual.useCardDimensions(), isMobile: mobileState.isMobile }),
  };
});

vi.mock('../api/gameApi', () => ({
  pochApi: { exec: vi.fn() },
  actionLogApi: { poch: vi.fn() },
}));

const mockExec = vi.mocked(pochApi.exec);

const card = (design: CardDesign, value: number) => ({ design, value });

const POOLS = ['ace', 'king', 'queen', 'jack', 'ten', 'marriage', 'sequence', 'pocher', 'centre'];

function seat(id: number, isHuman: boolean, overrides?: Partial<PochPlayer>): PochPlayer {
  return {
    id,
    isHuman,
    cardCount: 3,
    cards: isHuman ? [card('SPADE', 7), card('HEART', 9), card('CLOVER', 13)] : [],
    chips: -5,
    bet: 0,
    folded: false,
    hidden: !isHuman,
    ...overrides,
  };
}

function makeState(overrides?: Partial<PochResponse>): PochResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: PochPhase.POCHEN,
    validPlays: [],
    currentPlayerIdx: 0,
    pools: POOLS.map((name, i) => ({ name, chips: i === 5 ? 12 : 4 })),
    paySuit: 1,
    turnUp: card('SPADE', 9),
    stakingAwards: [{ pool: 'marriage', player: 1, chips: 12 }],
    betTarget: 1,
    yourBestComboSize: 0,
    yourBestComboRank: 0,
    pochenWinner: -1,
    pochenPot: 0,
    playedPile: [],
    stopsSuit: -1,
    stopsRank: 0,
    dealNo: 0,
    targetDeals: 5,
    dealWinner: -1,
    gameEndFlag: false,
    winnerIdx: -1,
    message: '',
    ...overrides,
  };
}

/** Click the hand card at the given index. */
function pickHand(i: number) {
  const hand = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
  fireEvent.click(hand[i]);
}

describe('PochPage', () => {
  it('keeps the hand non-sticky and CPU reference details collapsed on desktop', async () => {
    mobileState.isMobile = false;
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');
    const hand = document.querySelector('[data-tutorial="pc-hand"]');
    expect(hand).not.toHaveClass('lg:sticky');
    expect(screen.getByTestId('cpu-accordion')).not.toHaveAttribute('open');
  });

  beforeEach(() => {
    mobileState.isMobile = true;
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('resets on mount', async () => {
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<PochPage />);
    expect(await screen.findByText('賭ける', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('phase.pochen', { selector: 'strong' })).not.toBeInTheDocument();
  });

  it('renders the landscape banner before the live region', async () => {
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');

    const bannerMessage = screen.getByText(i18n.t('landscapeBanner', { ns: 'poch' }));
    const banner = bannerMessage.closest('div');
    const liveRegion = screen.getByTestId('poch-pool-live');
    expect(banner).not.toBeNull();
    const position = banner ? banner.compareDocumentPosition(liveRegion) : 0;
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sends a changed difficulty in the reset request', async () => {
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');
    mockExec.mockClear();

    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 2 }));
  });

  it('sends the changed difficulty when manually resetting', async () => {
    mockExec.mockResolvedValue(makeState({ config: { cpuDifficulty: 1, targetDeals: 5 } }));
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');

    mockExec.mockResolvedValue(makeState({ config: { cpuDifficulty: 2, targetDeals: 5 } }));
    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 2 }));
    await waitFor(() => expect(screen.getByLabelText('CPU難易度')).toHaveValue('2'));

    mockExec.mockClear();
    fireEvent.click(document.querySelector('[data-tutorial="pc-reset-button"]') as HTMLButtonElement);
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 2 }));
  });

  it('keeps the rules collapsed on mobile and opens them on desktop', async () => {
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const rules = screen.getByTestId('poch-rules');
    expect(rules).not.toHaveAttribute('open');
    expect(screen.getByText(/めくり札と同じスート/)).not.toBeVisible();

    cleanup();
    mobileState.isMobile = false;
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');
    expect(screen.getByTestId('poch-rules')).toHaveAttribute('open');
    expect(screen.getByText(/宣言ではなく同ランクの組の比べ合い/)).toBeVisible();
  });

  it('collapses CPU seats on mobile and desktop', async () => {
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');
    expect(screen.getByTestId('cpu-accordion')).not.toHaveAttribute('open');

    cleanup();
    mobileState.isMobile = false;
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');
    expect(screen.getByTestId('cpu-accordion')).not.toHaveAttribute('open');
  });

  it('reveals CPU cards with alt text after the game ends', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: PochPhase.GAME_END,
        gameEndFlag: true,
        players: [seat(0, true), seat(1, false, { cards: [card('HEART', 8)] }), seat(2, false), seat(3, false)],
      }),
    );
    renderWithProviders(<PochPage />);

    const cpuLabel = await screen.findByText(/CPU1/);
    const cpuSeat = cpuLabel.parentElement;
    expect(cpuSeat?.querySelector('img[alt="♥ 8"]')).toBeInTheDocument();
    expect(cpuSeat?.querySelector('img[alt="カード裏面"]')).not.toBeInTheDocument();
  });

  it('shows no CPU cards after the game ends when the revealed hand is empty', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: PochPhase.GAME_END,
        gameEndFlag: true,
        players: [seat(0, true), seat(1, false, { cards: [], cardCount: 3 }), seat(2, false), seat(3, false)],
      }),
    );
    renderWithProviders(<PochPage />);

    const cpuLabel = await screen.findByText(/CPU1/);
    const cpuSeat = cpuLabel.parentElement;
    expect(cpuSeat?.querySelectorAll('[data-testid="animated-card"]')).toHaveLength(0);
    expect(cpuSeat?.querySelectorAll('img[alt="カード裏面"]')).toHaveLength(0);
  });

  it('labels the turn-up suit as the pay suit visually and accessibly', async () => {
    renderWithProviders(<PochPage />);
    const paySuit = await screen.findByRole('group', { name: '支払い対象スート: スペード' });
    expect(paySuit).toHaveTextContent('支払い対象スート: スペード');
  });

  it('localizes the pay suit label and suit name in English', async () => {
    await i18n.changeLanguage('en');
    try {
      renderWithProviders(<PochPage />);
      const paySuit = await screen.findByRole('group', { name: 'Pay suit: Spades' });
      expect(paySuit).toHaveTextContent('Pay suit: Spades');
    } finally {
      await i18n.changeLanguage('ja');
    }
  });

  // **9 区画すべてが出ていないと、持ち越しがどこに乗っているか読めない。**
  it('shows all nine pools with their chips', async () => {
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(screen.getAllByTestId('poch-pool')).toHaveLength(9));
    const marriage = screen.getAllByTestId('poch-pool').find((el) => el.textContent?.includes('マリッジ'));
    expect(marriage).toHaveTextContent('12');
  });

  it('announces only pools whose chip totals changed', async () => {
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');
    expect(screen.getByTestId('poch-pool-live')).toBeEmptyDOMElement();

    mockExec.mockResolvedValueOnce(
      makeState({
        pools: POOLS.map((name, i) => ({ name, chips: i === 5 ? 15 : i === 8 ? 7 : 4 })),
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '賭ける' }));

    await waitFor(() => expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('マリッジ'));
    expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('15');
    expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('センター');
    expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('7');
    expect(screen.getByTestId('poch-pool-live').textContent?.match(/マリッジ/g)).toHaveLength(1);
    expect(screen.getByTestId('poch-pool-live').textContent?.match(/センター/g)).toHaveLength(1);
    expect(screen.getByTestId('poch-pool-live')).not.toHaveTextContent('エース');
  });

  it('uses the reset response as a quiet pool baseline', async () => {
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');

    mockExec.mockResolvedValueOnce(makeState({ pools: POOLS.map((name) => ({ name, chips: 6 })) }));
    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 2 }));
    await waitFor(() => expect(screen.getAllByTestId('poch-pool')[0]).toHaveTextContent('6'));
    expect(screen.getByTestId('poch-pool-live')).toBeEmptyDOMElement();
  });

  it('announces staking awards after the initial baseline in Japanese and English', async () => {
    mockExec.mockResolvedValueOnce(makeState({ stakingAwards: [] }));
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');
    expect(screen.getByTestId('poch-pool-live')).toBeEmptyDOMElement();

    mockExec.mockResolvedValueOnce(makeState({ stakingAwards: [{ pool: 'marriage', player: 1, chips: 12 }] }));
    fireEvent.click(screen.getByRole('button', { name: '賭ける' }));
    await waitFor(() => expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('席1'));
    expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('マリッジ');
    expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('12');

    mockExec.mockResolvedValueOnce(makeState({ stakingAwards: [] }));
    fireEvent.click(screen.getByRole('button', { name: '賭ける' }));
    await waitFor(() => expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('あなたの番です'));
    mockExec.mockResolvedValueOnce(makeState({ stakingAwards: [{ pool: 'marriage', player: 0, chips: 10 }] }));
    fireEvent.click(screen.getByRole('button', { name: '賭ける' }));
    await waitFor(() => expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('あなたが'));
    expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('10');

    await i18n.changeLanguage('en');
    try {
      mockExec.mockResolvedValueOnce(makeState({ stakingAwards: [] }));
      fireEvent.click(screen.getByRole('button', { name: 'Bet' }));
      await waitFor(() => expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('Your turn'));
      mockExec.mockResolvedValueOnce(makeState({ stakingAwards: [{ pool: 'marriage', player: 2, chips: 9 }] }));
      fireEvent.click(screen.getByRole('button', { name: 'Bet' }));
      await waitFor(() => expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('Seat 2'));
      expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('Marriage');
      expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('9');
    } finally {
      await i18n.changeLanguage('ja');
    }
  });

  it('does not announce the human turn when an action rejects and a reset succeeds', async () => {
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');

    mockExec.mockRejectedValueOnce(new Error('request failed'));
    fireEvent.click(screen.getByRole('button', { name: '賭ける' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());

    mockExec.mockResolvedValueOnce(makeState({ currentPlayerIdx: 0 }));
    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 2 }));
    await waitFor(() => expect(screen.getAllByTestId('poch-pool')[0]).toBeInTheDocument());
    expect(screen.getByTestId('poch-pool-live').textContent).not.toContain('あなたの番です');
  });

  it('announces the human turn after human actions, clears repeats while pending, and skips game end', async () => {
    mockExec.mockResolvedValueOnce(makeState());
    renderWithProviders(<PochPage />);
    await screen.findAllByTestId('poch-pool');
    expect(screen.getByTestId('poch-pool-live')).toBeEmptyDOMElement();

    mockExec.mockResolvedValueOnce(makeState({ currentPlayerIdx: 0 }));
    fireEvent.click(screen.getByRole('button', { name: '賭ける' }));
    await waitFor(() => expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('あなたの番です'));

    let resolveAction!: (state: PochResponse) => void;
    mockExec.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveAction = resolve;
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '賭ける' }));
    expect(screen.getByTestId('poch-pool-live').textContent).not.toContain('あなたの番です');
    resolveAction(makeState({ currentPlayerIdx: 0 }));
    await waitFor(() => expect(screen.getByTestId('poch-pool-live')).toHaveTextContent('あなたの番です'));

    mockExec.mockResolvedValueOnce(makeState({ phase: PochPhase.GAME_END, gameEndFlag: true }));
    fireEvent.click(screen.getByRole('button', { name: '賭ける' }));
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('終了'));
    expect(screen.getByTestId('poch-pool-live').textContent).not.toContain('あなたの番です');
  });

  // 第 1 段階は自動で解決するので、結果を出さないと何が起きたのか読めない。
  it('reports what stage one paid out', async () => {
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(screen.getByTestId('poch-staking')).toHaveTextContent('マリッジ'));
    expect(screen.getByTestId('poch-staking')).toHaveTextContent('12');
  });

  it('bets and folds during the pochen', async () => {
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '賭ける' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet'));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '降りる' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('fold'));
  });

  it('offers no play control during the pochen', async () => {
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
  });

  it('plays exactly one card during the stops', async () => {
    mockExec.mockResolvedValue(makeState({ phase: PochPhase.STOPS }));
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    pickHand(1);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 1));
  });

  // 止まっているかどうかで出せる札がまるで違うので、案内も変わる。
  it('tells a stopped run apart from one in progress', async () => {
    mockExec.mockResolvedValue(makeState({ phase: PochPhase.STOPS, stopsSuit: -1 }));
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(screen.getByText(/好きな札から始められます/)).toBeInTheDocument());
  });

  it('asks for the next higher card while a run is live', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: PochPhase.STOPS, stopsSuit: 1, stopsRank: 7, playedPile: [card('SPADE', 7)] }),
    );
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(screen.getByText(/同じスートの次に高い札/)).toBeInTheDocument());
  });

  it('advances to the next deal', async () => {
    mockExec.mockResolvedValue(makeState({ phase: PochPhase.DEAL_END, dealWinner: 2 }));
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(screen.getByTestId('poch-deal-result')).toHaveTextContent('席2'));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のディールへ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('reports each outcome', async () => {
    for (const [winner, code, text] of [
      [0, 'poch.win', '最も多く稼ぎました'],
      [2, 'poch.lose', '及びませんでした'],
    ] as const) {
      mockExec.mockResolvedValue(
        makeState({ phase: PochPhase.GAME_END, gameEndFlag: true, winnerIdx: winner, messageCode: code }),
      );
      renderWithProviders(<PochPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // **並びに従う義務がある。**出せない札を押せてしまうと、サーバに弾かれて
  // 初めて分かる (#4933)。
  describe('playable-card restriction', () => {
    it('disables and dims the cards that cannot legally be played', async () => {
      mockExec.mockResolvedValue(makeState({ phase: PochPhase.STOPS, validPlays: [0] }));
      renderWithProviders(<PochPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      const buttons = screen.getAllByRole('button').filter((b) => b.hasAttribute('data-hint-action'));
      expect(buttons.length).toBeGreaterThan(1);
      expect(buttons[0]).not.toBeDisabled();
      expect(buttons[0]).not.toHaveAttribute('data-unplayable');
      expect(buttons[1]).toBeDisabled();
      expect(buttons[1]).toHaveAttribute('data-unplayable', 'true');
    });

    // **空リストは「一枚も出せない」ではなく「情報が無い」。**空で全部塞ぐと
    // 盤面が操作不能になる。
    it('does not restrict anything when the server sent no list', async () => {
      mockExec.mockResolvedValue(makeState({ phase: PochPhase.STOPS, validPlays: [] }));
      renderWithProviders(<PochPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      for (const b of screen.getAllByRole('button').filter((x) => x.hasAttribute('data-hint-action'))) {
        expect(b).not.toBeDisabled();
      }
    });
  });

  // #5722: pochen は組の比べ合いなので、賭ける前に自分の組が分かる必要がある。
  it('shows your own strongest set while betting', async () => {
    mockExec.mockResolvedValue(makeState({ yourBestComboSize: 2, yourBestComboRank: 9 }));
    renderWithProviders(<PochPage />);

    const combo = await screen.findByTestId('poch-your-combo');

    expect(combo).toHaveTextContent('9');
    expect(combo).toHaveTextContent('2枚');
  });

  it('says so when you hold no set', async () => {
    mockExec.mockResolvedValue(makeState({ yourBestComboSize: 0, yourBestComboRank: 0 }));
    renderWithProviders(<PochPage />);

    const combo = await screen.findByTestId('poch-your-combo');

    expect(combo).toHaveTextContent('なし');
  });
  // **同じ画面で呼び方を変えない。**手札セクションは「あなたの手札」「あなたのチップ」と
  // 呼ぶのに、結果通知 3 種だけが「席0が」と出ていた (#6519)。
  describe('naming the human in the result notices', () => {
    it('says "you" for the staking award, the pochen and going out', async () => {
      mockExec.mockResolvedValue(
        makeState({
          phase: PochPhase.STOPS,
          stakingAwards: [{ pool: 'marriage', player: 0, chips: 12 }],
          pochenWinner: 0,
          pochenPot: 30,
        }),
      );
      renderWithProviders(<PochPage />);

      const staking = await screen.findByTestId('poch-staking');
      expect(staking).toHaveTextContent('あなたが');
      expect(staking).not.toHaveTextContent('席0');
      const pochen = screen.getByTestId('poch-pochen-result');
      expect(pochen).toHaveTextContent('あなたが');
      expect(pochen).not.toHaveTextContent('席0');

      mockExec.mockResolvedValue(makeState({ phase: PochPhase.DEAL_END, dealWinner: 0 }));
      fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
      fireEvent.click(screen.getByRole('button', { name: '確認' }));
      await waitFor(() => expect(screen.getByTestId('poch-deal-result')).toHaveTextContent('あなたが'));
      expect(screen.getByTestId('poch-deal-result')).not.toHaveTextContent('席0');
    });

    // 負のコントロール: CPU は既存の「席{{n}}」のまま。
    it('keeps the seat wording for a CPU', async () => {
      mockExec.mockResolvedValue(
        makeState({
          phase: PochPhase.STOPS,
          stakingAwards: [{ pool: 'marriage', player: 2, chips: 12 }],
          pochenWinner: 3,
          pochenPot: 30,
        }),
      );
      renderWithProviders(<PochPage />);
      expect(await screen.findByTestId('poch-staking')).toHaveTextContent('席2');
      expect(screen.getByTestId('poch-pochen-result')).toHaveTextContent('席3');
      expect(screen.getByTestId('poch-staking')).not.toHaveTextContent('あなたが');
    });
  });
});

describe('PochPage opponent card backs by viewport', () => {
  beforeEach(() => {
    mobileState.isMobile = true;
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('renders a fan with each opponent hand count on desktop', async () => {
    mobileState.isMobile = false;
    renderWithProviders(<PochPage />);
    const fans = await screen.findAllByTestId('card-back-fan');
    expect(fans).toHaveLength(3);
    for (const fan of fans) expect(fan.querySelectorAll('img')).toHaveLength(3);
  });

  it('keeps the full-size individual backs on mobile', async () => {
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('card-back-fan')).not.toBeInTheDocument();
    expect(screen.getAllByAltText('カード裏面')).toHaveLength(9);
  });
});

describe('PochPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: PochPhase.GAME_END, gameEndFlag: true, winnerIdx: 0 }));
    renderWithProviders(<PochPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('uses isHuman to find the human seat', async () => {
    const state = makeState({ phase: PochPhase.GAME_END, gameEndFlag: true, winnerIdx: 0 });
    mockExec.mockResolvedValue({
      ...state,
      winnerIdx: 1,
      players: state.players.map((player, index) => ({ ...player, isHuman: index === 1 })),
    });
    renderWithProviders(<PochPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    const state = makeState({ phase: PochPhase.GAME_END, gameEndFlag: true, winnerIdx: 0 });
    mockExec.mockResolvedValue({ ...state, winnerIdx: 1 });
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate a draw', async () => {
    const state = makeState({ phase: PochPhase.GAME_END, gameEndFlag: true, winnerIdx: 0 });
    mockExec.mockResolvedValue({ ...state, winnerIdx: -1 });
    renderWithProviders(<PochPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});
