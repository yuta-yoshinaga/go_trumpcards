import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseballpokerApi } from '../api/gameApi';
import { useCliMode } from '../hooks/useCliMode';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { BaseballPokerResponse, Card } from '../types/card';
import { BaseballPhase } from '../types/phases';
import { BaseballPokerPage } from './BaseballPokerPage';

vi.mock('../api/gameApi', () => ({
  baseballpokerApi: { exec: vi.fn() },
  actionLogApi: { baseballpoker: vi.fn() },
}));

vi.mock('../hooks/useCliMode', () => ({
  useCliMode: vi.fn(() => ({
    cliEnabled: false,
    toggleCli: vi.fn(),
    logEntries: [],
    addInput: vi.fn(),
    addOutput: vi.fn(),
    addError: vi.fn(),
    clearLog: vi.fn(),
  })),
}));

const mockApi = vi.mocked(baseballpokerApi.exec);
const mockUseCliMode = vi.mocked(useCliMode);

const card = (value: number): Card => ({ design: 'SPADE', value });

const seat = (over: Partial<BaseballPokerResponse['seats'][number]> = {}) =>
  ({
    name: 'YOU',
    isHuman: true,
    chips: 1000,
    bet: 0,
    cards: [card(1), card(2), card(5)],
    faceUp: [false, false, true],
    bonusCards: 0,
    folded: false,
    allIn: false,
    isTurn: true,
    isBuying: false,
    handRank: 0,
    usedWild: false,
    bestHand: [],
    wonAmount: 0,
    netChange: 0,
    ...over,
  }) as BaseballPokerResponse['seats'][number];

// CPU 席: 伏せ 2 枚は null で届き、表札だけが実物で届く。
const cpuSeat = (over: Partial<BaseballPokerResponse['seats'][number]> = {}) =>
  seat({
    name: 'CPU1',
    isHuman: false,
    isTurn: false,
    cards: [null, null, card(7)],
    faceUp: [false, false, true],
    ...over,
  });

const base: BaseballPokerResponse = {
  phase: BaseballPhase.BETTING,
  seats: [seat(), cpuSeat()],
  street: 1,
  streetTotal: 4,
  wildValues: [3, 9],
  bonusValue: 4,
  buyInValue: 3,
  pot: 40,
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
  remainingCards: 30,
  winnerSeat: 0,
  gameEndFlag: false,
  message: '',
};

const withState = (over: Partial<BaseballPokerResponse>): BaseballPokerResponse => ({ ...base, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  mockUseCliMode.mockReturnValue({
    cliEnabled: false,
    toggleCli: vi.fn(),
    logEntries: [],
    addInput: vi.fn(),
    addOutput: vi.fn(),
    addError: vi.fn(),
    clearLog: vi.fn(),
  } as unknown as ReturnType<typeof useCliMode>);
});

afterEach(() => localStorage.removeItem('cli-mode-baseballpoker'));

describe('BaseballPokerPage', () => {
  it('設定した卓の値を reset に渡す', async () => {
    mockApi.mockResolvedValue({ ...base, gameEndFlag: true });
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('reset'));
    fireEvent.click(screen.getByText('設定'));
    fireEvent.change(screen.getByLabelText('席数'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('初期チップ'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('アンティ'), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() =>
      expect(mockApi).toHaveBeenLastCalledWith('reset', { config: { seats: 3, initialChips: 500, ante: 15 } }),
    );
  });

  it('CLI の reset は GUI で選んだ卓の設定を保つ', async () => {
    const actualCliMode = await vi.importActual<typeof import('../hooks/useCliMode')>('../hooks/useCliMode');
    mockUseCliMode.mockImplementation(actualCliMode.useCliMode);
    localStorage.removeItem('cli-mode-baseballpoker');
    mockApi.mockResolvedValue(base);
    renderWithProviders(<BaseballPokerPage />);
    await screen.findByTestId('bb-hand');
    fireEvent.click(screen.getByText('設定'));
    fireEvent.change(screen.getByLabelText('席数'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'reset' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(mockApi).toHaveBeenLastCalledWith('reset', { config: { seats: 3, initialChips: 1000, ante: 10 } }),
    );
  });

  it('マウント時に reset を呼ぶ', async () => {
    mockApi.mockResolvedValue(base);
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('reset'));
  });

  it('自分の手札を出す', async () => {
    mockApi.mockResolvedValue(base);
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-hand')).toBeInTheDocument());
    expect(screen.getByTestId('bb-hand').children).toHaveLength(3);
  });

  // **表札は相手のぶんも出す。それがスタッドの読み合いの材料。**
  it('CPU の表札を出し、伏せ札だけを裏向きにする', async () => {
    mockApi.mockResolvedValue(base);
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-seat-cards-1')).toBeInTheDocument());
    // 3 枚ぶんの枠があり、そのうち 2 枚が裏向き。
    expect(screen.getByTestId('bb-seat-cards-1').children).toHaveLength(3);
    expect(screen.getByTestId('bb-seat-cards-1-hidden-0')).toBeInTheDocument();
    expect(screen.getByTestId('bb-seat-cards-1-hidden-1')).toBeInTheDocument();
    expect(screen.queryByTestId('bb-seat-cards-1-hidden-2')).not.toBeInTheDocument();
  });

  // **ショーダウンでは届いた札を全部出す。** 一方向だけの検査は壊れても通る。
  it('ショーダウンで届いた伏せ札を開く', async () => {
    mockApi.mockResolvedValue(
      withState({
        phase: BaseballPhase.SHOWDOWN,
        isHumanTurn: false,
        seats: [seat({ isTurn: false }), cpuSeat({ cards: [card(11), card(12), card(7)] })],
      }),
    );
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-seat-cards-1')).toBeInTheDocument());
    expect(screen.queryByTestId('bb-seat-cards-1-hidden-0')).not.toBeInTheDocument();
    expect(screen.getByTestId('bb-seat-cards-1').children).toHaveLength(3);
  });

  // **説明文も同じ値から作る** (#5782)。印だけ動いて文言が固定だと、規則が
  // 変わったとき片方だけ嘘になる。
  it('ワイルドの説明文もサーバの値から作る', async () => {
    mockApi.mockResolvedValue(withState({ wildValues: [2, 7], bonusValue: 5, buyInValue: 6 }));
    renderWithProviders(<BaseballPokerPage />);

    const notice = await screen.findByTestId('bb-wild-notice');
    expect(notice).toHaveTextContent('2 / 7');
    expect(notice).toHaveTextContent('5');
    expect(notice).toHaveTextContent('6');
    expect(notice.textContent).not.toContain('3 と 9');
  });

  // **ワイルドの印はサーバが送った値から出す。** ページが 3 と 9 を持たない。
  it('サーバが送ったワイルドの値に印を付ける', async () => {
    mockApi.mockResolvedValue(
      withState({ seats: [seat({ cards: [card(3), card(2), card(9)], faceUp: [false, false, true] }), cpuSeat()] }),
    );
    const { unmount } = renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-hand-wild-0')).toBeInTheDocument());
    expect(screen.getByTestId('bb-hand-wild-0')).toHaveClass('whitespace-nowrap');
    expect(screen.queryByTestId('bb-hand-wild-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('bb-hand-wild-2')).toBeInTheDocument();
    unmount();

    // ワイルドの値が変われば印の位置も変わる ── 画面が値を持っていない証拠。
    mockApi.mockResolvedValue(
      withState({
        wildValues: [2],
        seats: [seat({ cards: [card(3), card(2), card(9)], faceUp: [false, false, true] }), cpuSeat()],
      }),
    );
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-hand-wild-1')).toBeInTheDocument());
    expect(screen.queryByTestId('bb-hand-wild-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bb-hand-wild-2')).not.toBeInTheDocument();
  });

  it('ストリートと総数を出す', async () => {
    mockApi.mockResolvedValue(withState({ street: 3 }));
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-street')).toHaveTextContent('3'));
    expect(screen.getByTestId('bb-street')).toHaveTextContent('4');
  });

  it('追加札の枚数を出す', async () => {
    mockApi.mockResolvedValue(withState({ seats: [seat({ bonusCards: 2 }), cpuSeat()] }));
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-bonus-0')).toHaveTextContent('2'));
  });

  it('サーバのベット助言を日本語ツールチップに出す', async () => {
    localStorage.setItem('hint_enabled_baseballpoker', 'true');
    mockApi.mockResolvedValue(withState({ serverHint: { action: 'bet', reason: 'strongEnoughToBet' } }));
    renderWithProviders(<BaseballPokerPage />);
    expect(await screen.findByTestId('hint-tooltip')).toHaveTextContent('スリーカード以上あるので、賭けて構いません');
  });

  // **買い増しの返事はベットの手と分ける。** 同じ列だと打ち間違いで払ってしまう。
  it('買い増しの場面でだけ支払いのボタンを出す', async () => {
    mockApi.mockResolvedValue(base);
    const { unmount } = renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-check')).toBeInTheDocument());
    expect(screen.queryByTestId('bb-pay')).not.toBeInTheDocument();
    unmount();

    mockApi.mockResolvedValue(
      withState({
        phase: BaseballPhase.BUY_IN,
        isBuying: true,
        isHumanTurn: false,
        buyerSeat: 0,
        buyCost: 80,
        seats: [seat({ isTurn: false, isBuying: true }), cpuSeat()],
      }),
    );
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-pay')).toBeInTheDocument());
    expect(screen.getByTestId('bb-buyfold')).toBeInTheDocument();
    // 払う額を出す。
    expect(screen.getByTestId('bb-buy-guide')).toHaveTextContent('80');
    expect(screen.getByTestId('bb-buy-summary')).toBeInTheDocument();
    expect(screen.getByTestId('bb-buy-cost')).toHaveTextContent('80');
    expect(screen.getByTestId('bb-buy-remaining')).toHaveTextContent('920');
    // ベットの手は出さない。
    expect(screen.queryByTestId('bb-check')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bb-fold')).not.toBeInTheDocument();
  });

  it('買い増し額が所持チップを超える場合は支払額を上限化して残り0を表示する', async () => {
    mockApi.mockResolvedValue(
      withState({
        phase: BaseballPhase.BUY_IN,
        isBuying: true,
        isHumanTurn: false,
        buyerSeat: 0,
        buyCost: 80,
        seats: [seat({ chips: 50, isTurn: false, isBuying: true }), cpuSeat()],
      }),
    );
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-pay')).toBeInTheDocument());

    expect(screen.getByTestId('bb-buy-cost')).toHaveTextContent('50');
    expect(screen.getByTestId('bb-buy-remaining')).toHaveTextContent('0');
    expect(screen.getByTestId('bb-buy-guide')).toHaveTextContent('50');
  });

  it('人間席が応答にない場合は買い増し額とチップを0として表示する', async () => {
    mockApi.mockResolvedValue(withState({ phase: BaseballPhase.BUY_IN, isBuying: true, humanSeat: 9, buyCost: 80 }));
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-pay')).toBeInTheDocument());
    expect(screen.getByTestId('bb-chips')).toHaveTextContent('0');
    expect(screen.getByTestId('bb-buy-cost')).toHaveTextContent('0');
    expect(screen.getByTestId('bb-buy-remaining')).toHaveTextContent('0');
  });

  // **降りるつもりが支払いに化けない。** 両方の返事を別々に送る。
  it('買い増しの返事をそのまま送る', async () => {
    mockApi.mockResolvedValue(
      withState({ phase: BaseballPhase.BUY_IN, isBuying: true, isHumanTurn: false, buyerSeat: 0, buyCost: 80 }),
    );
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-pay')).toBeInTheDocument());

    mockApi.mockClear();
    fireEvent.click(screen.getByTestId('bb-buyfold'));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('buyfold'));
    expect(mockApi).not.toHaveBeenCalledWith('pay');

    mockApi.mockClear();
    fireEvent.click(screen.getByTestId('bb-pay'));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('pay'));
  });

  // **チェックとコールは場況で入れ替わる。** サーバの toCall に従う。
  // また、プレイヤーにコール額やチェック可能であることを知らせるガイドが出る。
  it('賭けが無ければチェック、あればコールと案内を出す', async () => {
    mockApi.mockResolvedValue(base);
    const { unmount } = renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-check')).toBeInTheDocument());
    expect(screen.getByTestId('bb-bet-guide')).toBeInTheDocument();
    expect(screen.queryByTestId('bb-call')).not.toBeInTheDocument();
    expect(screen.getByTestId('bb-bet')).toBeInTheDocument();
    unmount();

    mockApi.mockResolvedValue(withState({ toCall: 20, currentBet: 20 }));
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-call')).toBeInTheDocument());
    expect(screen.getByTestId('bb-bet-guide')).toBeInTheDocument();
    expect(screen.queryByTestId('bb-check')).not.toBeInTheDocument();
    expect(screen.getByTestId('bb-raise')).toBeInTheDocument();
  });

  it('レイズ上限に達したらレイズを出さない', async () => {
    mockApi.mockResolvedValue(withState({ toCall: 20, currentBet: 20, canRaise: false }));
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-call')).toBeInTheDocument());
    expect(screen.queryByTestId('bb-raise')).not.toBeInTheDocument();
  });

  it('各操作をそのまま送る', async () => {
    mockApi.mockResolvedValue(base);
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-check')).toBeInTheDocument());

    mockApi.mockClear();
    fireEvent.click(screen.getByTestId('bb-check'));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('check'));

    mockApi.mockClear();
    fireEvent.click(screen.getByTestId('bb-fold'));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('fold'));

    mockApi.mockClear();
    fireEvent.click(screen.getByTestId('bb-bet'));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('bet', { amount: 20 }));
  });

  it('他人の手番では操作ボタンを出さない', async () => {
    mockApi.mockResolvedValue(withState({ isHumanTurn: false, turnSeat: 1 }));
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-hand')).toBeInTheDocument());
    expect(screen.queryByTestId('bb-check')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bb-pay')).not.toBeInTheDocument();
  });

  describe('キーボードショートカット', () => {
    it('買い増し中は p で pay、b で buyfold を送り、通常時は無効にする', async () => {
      mockApi.mockResolvedValue(
        withState({ phase: BaseballPhase.BUY_IN, isBuying: true, isHumanTurn: false, buyerSeat: 0, buyCost: 80 }),
      );
      const { unmount } = renderWithProviders(<BaseballPokerPage />);
      await waitFor(() => expect(screen.getByTestId('bb-pay')).toBeInTheDocument());

      mockApi.mockClear();
      fireEvent.keyDown(document, { key: 'p' });
      await waitFor(() => expect(mockApi).toHaveBeenCalledWith('pay'));
      expect(mockApi).not.toHaveBeenCalledWith('buyfold');

      mockApi.mockClear();
      fireEvent.keyDown(document, { key: 'b' });
      await waitFor(() => expect(mockApi).toHaveBeenCalledWith('buyfold'));
      expect(mockApi).not.toHaveBeenCalledWith('fold');
      unmount();

      mockApi.mockResolvedValue(base);
      renderWithProviders(<BaseballPokerPage />);
      await waitFor(() => expect(screen.getByTestId('bb-check')).toBeInTheDocument());
      mockApi.mockClear();
      fireEvent.keyDown(document, { key: 'p' });
      fireEvent.keyDown(document, { key: 'b' });
      await flushPendingDispatch();
      expect(mockApi).not.toHaveBeenCalled();
    });

    it('betting 中で手番なら f で fold を送り、手番外では無効にする', async () => {
      mockApi.mockResolvedValue(base);
      const { unmount } = renderWithProviders(<BaseballPokerPage />);
      await waitFor(() => expect(screen.getByTestId('bb-fold')).toBeInTheDocument());

      mockApi.mockClear();
      fireEvent.keyDown(document, { key: 'f' });
      await waitFor(() => expect(mockApi).toHaveBeenCalledWith('fold'));
      unmount();

      mockApi.mockResolvedValue(withState({ isHumanTurn: false, turnSeat: 1 }));
      renderWithProviders(<BaseballPokerPage />);
      await waitFor(() => expect(screen.queryByTestId('bb-fold')).not.toBeInTheDocument());
      mockApi.mockClear();
      fireEvent.keyDown(document, { key: 'f' });
      await flushPendingDispatch();
      expect(mockApi).not.toHaveBeenCalled();
    });

    it('既存の k / c / n は従来どおり対応する', async () => {
      mockApi.mockResolvedValue(base);
      const { unmount } = renderWithProviders(<BaseballPokerPage />);
      await waitFor(() => expect(screen.getByTestId('bb-check')).toBeInTheDocument());
      mockApi.mockClear();
      fireEvent.keyDown(document, { key: 'k' });
      await waitFor(() => expect(mockApi).toHaveBeenCalledWith('check'));
      unmount();

      mockApi.mockResolvedValue(withState({ toCall: 20, currentBet: 20 }));
      const callView = renderWithProviders(<BaseballPokerPage />);
      await waitFor(() => expect(screen.getByTestId('bb-call')).toBeInTheDocument());
      mockApi.mockClear();
      fireEvent.keyDown(document, { key: 'c' });
      await waitFor(() => expect(mockApi).toHaveBeenCalledWith('call'));
      callView.unmount();

      mockApi.mockResolvedValue(withState({ phase: BaseballPhase.SHOWDOWN, isHumanTurn: false }));
      renderWithProviders(<BaseballPokerPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: '次のハンドへ' })).toBeInTheDocument());
      mockApi.mockClear();
      fireEvent.keyDown(document, { key: 'n' });
      await waitFor(() => expect(mockApi).toHaveBeenCalledWith('next'));
    });
  });

  it('ショーダウンで獲得額とワイルド使用を出し、次のハンドへ進める', async () => {
    mockApi.mockResolvedValue(
      withState({
        phase: BaseballPhase.SHOWDOWN,
        isHumanTurn: false,
        seats: [
          seat({ isTurn: false, wonAmount: 80, netChange: 60, usedWild: true }),
          cpuSeat({ folded: true, netChange: -20 }),
        ],
      }),
    );
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-won-0')).toHaveTextContent('80'));
    expect(screen.getByTestId('bb-net-change-0')).toHaveTextContent('ハンド収支 +60（買い増しを含む）');
    expect(screen.getByTestId('bb-net-change-1')).toHaveTextContent('ハンド収支 -20（買い増しを含む）');
    expect(screen.queryByTestId('bp-showdown-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('bb-usedwild-0')).toBeInTheDocument();

    mockApi.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のハンドへ' }));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('next'));
  });

  // **なぜその配当になったのかが最後まで分からなかった** (#6579)。
  it('ショーダウンで役名とベスト5枚を出す', async () => {
    const best = [card(10), card(11), card(12), card(13), card(1)];
    mockApi.mockResolvedValue(
      withState({
        phase: BaseballPhase.SHOWDOWN,
        isHumanTurn: false,
        seats: [
          seat({ isTurn: false, wonAmount: 80, handRank: 9, bestHand: best }),
          cpuSeat({ wonAmount: 0, handRank: 2, bestHand: best }),
        ],
      }),
    );
    renderWithProviders(<BaseballPokerPage />);

    const mine = await screen.findByTestId('bp-showdown-0');
    expect(mine).toHaveTextContent('ロイヤルフラッシュ');
    expect(mine.querySelectorAll('img')).toHaveLength(5);
    expect(screen.getByTestId('bp-showdown-1')).toHaveTextContent('ツーペア');
  });

  it('ショーダウンで役名と席ごとの勝敗を文字でも区別する', async () => {
    const best = [card(10), card(11), card(12), card(13), card(1)];
    mockApi.mockResolvedValue(
      withState({
        phase: BaseballPhase.SHOWDOWN,
        isHumanTurn: false,
        seats: [seat({ wonAmount: 80, handRank: 9, bestHand: best }), cpuSeat({ handRank: 2, bestHand: best })],
      }),
    );
    renderWithProviders(<BaseballPokerPage />);

    expect(await screen.findByTestId('bp-showdown-0')).toHaveTextContent('勝者');
    expect(screen.getByTestId('bp-showdown-0')).toHaveTextContent('ロイヤルフラッシュ');
    expect(screen.getByTestId('bp-showdown-1')).toHaveTextContent('敗者');
    expect(screen.getByTestId('bp-showdown-1')).toHaveTextContent('ツーペア');
  });

  // **負のコントロール: ショーダウン前は出さない。**
  // **ベスト札を持たせた盤で見る。** 既定のフィクスチャは bestHand が空なので、
  // フェーズの判定を外しても素通りしてしまう。
  // **3 と 9 がワイルドなので 5 カードは通常の出目。** ここを番号のまま出すと、
  // 同じハンドを CUI は「Five of a Kind」、Web は「10」と呼ぶことになる。
  it('ワイルドで揃った5カードを役名で出す', async () => {
    const best = [card(10), card(10), card(10), card(3), card(9)];
    mockApi.mockResolvedValue(
      withState({
        phase: BaseballPhase.SHOWDOWN,
        seats: [seat({ handRank: 10, bestHand: best }), cpuSeat({ handRank: 2, bestHand: best })],
      }),
    );
    renderWithProviders(<BaseballPokerPage />);
    const box = await screen.findByTestId('bp-showdown-0');
    expect(box).toHaveTextContent('ファイブカード');
    expect(box).not.toHaveTextContent('10');
  });

  it('ショーダウン前は役を出さない', async () => {
    const best = [card(10), card(11), card(12), card(13), card(1)];
    mockApi.mockResolvedValue(
      withState({
        phase: BaseballPhase.BETTING,
        seats: [seat({ handRank: 9, bestHand: best }), cpuSeat({ handRank: 2, bestHand: best })],
      }),
    );
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(mockApi).toHaveBeenCalled());
    expect(screen.queryByTestId('bp-showdown-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bp-showdown-1')).not.toBeInTheDocument();
  });

  // **未知のランクは番号のまま出す** (#6579)。
  it('未知のランクは番号のまま出す', async () => {
    const best = [card(10), card(11), card(12), card(13), card(1)];
    mockApi.mockResolvedValue(
      withState({
        phase: BaseballPhase.SHOWDOWN,
        isHumanTurn: false,
        seats: [seat({ isTurn: false, wonAmount: 80, handRank: 99, bestHand: best }), cpuSeat()],
      }),
    );
    renderWithProviders(<BaseballPokerPage />);

    const mine = await screen.findByTestId('bp-showdown-0');
    expect(mine).toHaveTextContent('99');
  });

  it('終局で勝者を出し、次のハンドを出さない', async () => {
    mockApi.mockResolvedValue(
      withState({ phase: BaseballPhase.GAME_END, gameEndFlag: true, isHumanTurn: false, winnerSeat: 1 }),
    );
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-winner')).toHaveTextContent('CPU1'));
    expect(screen.queryByRole('button', { name: '次のハンドへ' })).not.toBeInTheDocument();
  });

  it('チップ・ハンド数・ポットを出す', async () => {
    mockApi.mockResolvedValue(withState({ handNumber: 3, pot: 120, seats: [seat({ chips: 870 }), cpuSeat()] }));
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByTestId('bb-chips')).toHaveTextContent('870'));
    expect(screen.getByTestId('bb-hand-line')).toHaveTextContent('3');
    expect(screen.getByTestId('bb-hand-line')).toHaveTextContent('120');
  });

  it('CLIモードでは端末を出す', async () => {
    mockUseCliMode.mockReturnValue({
      cliEnabled: true,
      toggleCli: vi.fn(),
      logEntries: [],
      addInput: vi.fn(),
      addOutput: vi.fn(),
      addError: vi.fn(),
      clearLog: vi.fn(),
    } as unknown as ReturnType<typeof useCliMode>);
    mockApi.mockResolvedValue(base);
    renderWithProviders(<BaseballPokerPage />);
    await waitFor(() => expect(screen.getByRole('textbox')).toBeInTheDocument());
    expect(screen.queryByTestId('bb-check')).not.toBeInTheDocument();
  });
});
