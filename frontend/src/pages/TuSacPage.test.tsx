import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tusacApi } from '../api/gameApi';
import { useCliMode } from '../hooks/useCliMode';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, TuSacResponse } from '../types/card';
import { TuSacPhase } from '../types/phases';
import { TuSacPage } from './TuSacPage';

vi.mock('../api/gameApi', () => ({
  tusacApi: { exec: vi.fn() },
  actionLogApi: { tusac: vi.fn() },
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

const mockApi = vi.mocked(tusacApi.exec);
const mockUseCliMode = vi.mocked(useCliMode);

// 四色牌の札は手続き描画で届く (design は共有の文字列、glyph が駒)。
const card = (glyph: string, color: string, value: number): Card =>
  ({ design: 'SPADE', value, glyph, label: glyph, color, deck: 'tusac' }) as Card;

const hand = () => [card('卒', 'red', 7), card('車', 'green', 4), card('馬', 'gold', 5), card('砲', 'black', 6)];

const seat = (over: Partial<TuSacResponse['seats'][number]> = {}) =>
  ({
    name: 'YOU',
    isHuman: true,
    cards: hand(),
    handCount: 4,
    melds: [],
    meldPoints: 0,
    score: 0,
    roundScore: 0,
    isTurn: true,
    wentOut: false,
    ...over,
  }) as TuSacResponse['seats'][number];

const base: TuSacResponse = {
  phase: TuSacPhase.DRAW,
  seats: [seat(), seat({ name: 'CPU1', isHuman: false, cards: [], handCount: 20, isTurn: false })],
  discardTop: card('象', 'red', 3),
  discardCount: 1,
  stockCount: 31,
  turnSeat: 0,
  humanSeat: 0,
  isHumanTurn: true,
  roundNumber: 1,
  rounds: 5,
  wentOutSeat: -1,
  handSize: 20,
  deckSize: 112,
  meldPointsByKind: [0, 2, 3, 5],
  config: { seats: 4, rounds: 5 },
  winnerSeat: 0,
  gameEndFlag: false,
  message: '',
};

const withState = (over: Partial<TuSacResponse>): TuSacResponse => ({ ...base, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.removeItem('hint_enabled_tusac');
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

afterEach(() => localStorage.removeItem('cli-mode-tusac'));

describe('TuSacPage', () => {
  it('CLI reset keeps the selected rounds', async () => {
    const actual = await vi.importActual<typeof import('../hooks/useCliMode')>('../hooks/useCliMode');
    mockUseCliMode.mockImplementation(actual.useCliMode);
    localStorage.removeItem('cli-mode-tusac');
    mockApi.mockResolvedValue(base);
    renderWithProviders(<TuSacPage />);
    fireEvent.change(await screen.findByTestId('tusac-rounds'), { target: { value: '8' } });
    mockApi.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'reset' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(mockApi).toHaveBeenLastCalledWith('reset', { config: { rounds: 8 } }));
  });
  it('meld ヒント対象の札だけを強調する', async () => {
    mockApi.mockResolvedValue(
      withState({ phase: TuSacPhase.DISCARD, serverHint: { action: 'meld', indexes: [1, 2], reason: 'set' } }),
    );
    renderWithProviders(<TuSacPage />);
    fireEvent.click(await screen.findByLabelText('ヒント表示'));
    const one = await screen.findByTestId('tusac-card-1');
    const two = screen.getByTestId('tusac-card-2');
    expect(one.className).toContain('ring-ds-accent');
    expect(two.className).toContain('ring-ds-accent');
    expect(screen.getByTestId('tusac-card-0').className).not.toContain('ring-ds-accent');
    expect(screen.getByTestId('tusac-card-3').className).not.toContain('ring-ds-accent');
  });
  it('現在手番の席にだけ手番ラベルを表示する', async () => {
    mockApi.mockResolvedValue(
      withState({
        seats: [
          seat({ isTurn: false }),
          seat({ name: 'CPU1', isHuman: false, cards: [], handCount: 20, isTurn: true }),
        ],
        turnSeat: 1,
        isHumanTurn: false,
      }),
    );
    renderWithProviders(<TuSacPage />);

    await screen.findByTestId('tusac-seat-1');
    expect(screen.getByTestId('tusac-seat-1')).toHaveTextContent('手番中');
    expect(screen.getByTestId('tusac-seat-0')).not.toHaveTextContent('手番中');
  });

  // **5 枚の卒を揃える価値は、狙う前に知りたい** (#5784)。点数はサーバの
  // meldPointsByKind から出す。
  it('組み合わせの点数早見表を出す', async () => {
    mockApi.mockResolvedValue(withState({ meldPointsByKind: [0, 2, 3, 5] }));
    renderWithProviders(<TuSacPage />);

    const table = await screen.findByTestId('tusac-meld-points');
    expect(table).toHaveTextContent('同色同種3枚 2点');
    expect(table).toHaveTextContent('異色の車馬砲 3点');
    expect(table).toHaveTextContent('卒5枚 5点');
  });

  // **点数はハードコードしない** (受け入れ条件2)。サーバが別の値を送ればそれが出る。
  it('サーバが送った点数をそのまま出す', async () => {
    mockApi.mockResolvedValue(withState({ meldPointsByKind: [0, 7, 8, 9] }));
    renderWithProviders(<TuSacPage />);

    const table = await screen.findByTestId('tusac-meld-points');
    expect(table).toHaveTextContent('同色同種3枚 7点');
    expect(table).toHaveTextContent('卒5枚 9点');
    expect(table.textContent).not.toContain('5点');
  });
  it('マウント時に reset を呼ぶ', async () => {
    mockApi.mockResolvedValue(base);
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('reset'));
  });

  it('現在のラウンド設定を初期値にし、設定値をリセット時に送る', async () => {
    mockApi.mockResolvedValue(withState({ gameEndFlag: true }));
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('reset'));
    const rounds = await screen.findByTestId('tusac-rounds');
    expect(rounds).toHaveValue('5');
    fireEvent.change(rounds, { target: { value: '8' } });
    expect(screen.getByTestId('tusac-round')).toHaveTextContent('ラウンド 1 / 5');
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('reset', { config: { rounds: 8 } }));
  });

  it('自分の手札を出す', async () => {
    mockApi.mockResolvedValue(base);
    const { container } = renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-hand')).toBeInTheDocument());
    expect(screen.getByTestId('tusac-hand').children).toHaveLength(4);
    expect(container.querySelector('[data-tutorial="tusac-hand"]')).toHaveClass('lg:sticky', 'lg:bottom-0');
  });

  it('各手牌ボタンを牌名と表示順の番号で区別する', async () => {
    const duplicate = card('卒', 'red', 7);
    mockApi.mockResolvedValue(withState({ seats: [seat({ cards: [duplicate, duplicate] }), base.seats[1]] }));
    renderWithProviders(<TuSacPage />);

    const first = await screen.findByTestId('tusac-card-0');
    const second = screen.getByTestId('tusac-card-1');
    expect(first.getAttribute('aria-label')).toContain('卒');
    expect(first.getAttribute('aria-label')).toMatch(/1/);
    expect(second.getAttribute('aria-label')).toContain('卒');
    expect(second.getAttribute('aria-label')).toMatch(/2/);
    expect(first.getAttribute('aria-label')).not.toBe(second.getAttribute('aria-label'));
    expect(first).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(second);
    expect(second).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('1');
  });

  // **相手の手札は届かない。** 枚数だけが分かる。
  it('相手は枚数だけを出す', async () => {
    mockApi.mockResolvedValue(base);
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-count-1')).toBeInTheDocument());
    expect(screen.getByTestId('tusac-count-1')).toHaveTextContent('20');
    // 相手の札そのものは描かれない。
    expect(screen.queryByTestId('tusac-card-4')).not.toBeInTheDocument();
  });

  // **場に出た組み合わせは全員ぶん見える。** そこから読むのがこのゲーム。
  it('場の組み合わせを全員ぶん出す', async () => {
    mockApi.mockResolvedValue(
      withState({
        seats: [
          seat(),
          seat({
            name: 'CPU1',
            isHuman: false,
            cards: [],
            handCount: 15,
            isTurn: false,
            melds: [{ kind: 3, points: 5, cards: [card('卒', 'red', 7), card('卒', 'gold', 7)] }],
            meldPoints: 5,
          }),
        ],
      }),
    );
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-melds-1')).toBeInTheDocument());
    expect(screen.getByTestId('tusac-melds-1')).toHaveTextContent('卒5枚');
    expect(screen.getByTestId('tusac-melds-1')).toHaveTextContent('5');
    // 自分はまだ出していない。
    expect(screen.getByTestId('tusac-melds-0')).toHaveTextContent('まだ出していません');
  });

  // **引く場面と出す場面でボタンが入れ替わる。** サーバのフェーズに従う。
  // 引くか拾う場面では、プレイヤーに引くか拾うかを促すガイドが出る
  it('フェーズによって出すボタンとガイドを切り替える', async () => {
    mockApi.mockResolvedValue(base); // DRAW phase
    const { unmount } = renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-draw')).toBeInTheDocument());
    expect(screen.getByTestId('tusac-draw-guide')).toBeInTheDocument();
    expect(screen.queryByTestId('tusac-discard-guide')).not.toBeInTheDocument();
    expect(screen.getByTestId('tusac-take')).toBeInTheDocument();
    expect(screen.queryByTestId('tusac-meld')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tusac-discard')).not.toBeInTheDocument();
    unmount();

    // 手札からメルドを組むか捨てる場面では、プレイヤーにそれらを促すガイドが出る
    mockApi.mockResolvedValue(withState({ phase: TuSacPhase.DISCARD }));
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-meld')).toBeInTheDocument());
    expect(screen.getByTestId('tusac-discard-guide')).toBeInTheDocument();
    expect(screen.queryByTestId('tusac-draw-guide')).not.toBeInTheDocument();
    expect(screen.getByTestId('tusac-discard')).toBeInTheDocument();
    expect(screen.queryByTestId('tusac-draw')).not.toBeInTheDocument();
  });

  // **山と捨て札は別のコマンド。** 取り違えると狙った札が流れる。
  it('山と捨て札を別のコマンドで送る', async () => {
    mockApi.mockResolvedValue(base);
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-draw')).toBeInTheDocument());

    mockApi.mockClear();
    fireEvent.click(screen.getByTestId('tusac-draw'));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('draw'));
    expect(mockApi).not.toHaveBeenCalledWith('take');

    mockApi.mockClear();
    fireEvent.click(screen.getByTestId('tusac-take'));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('take'));
    expect(mockApi).not.toHaveBeenCalledWith('draw');
  });

  it('捨て札が無ければ拾えない', async () => {
    mockApi.mockResolvedValue(withState({ discardTop: null, discardCount: 0 }));
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-take')).toBeDisabled());
    expect(screen.getByTestId('tusac-discard-top')).toHaveTextContent('捨て札なし');
  });

  // **選ぶのは手札の位置。** 押した番号がそのままワイヤに乗る。
  // **選択枚数はクライアント側だけの状態。**GameMessageBox の読み上げには乗らない
  // ので、メルド 3〜5 枚 / 捨て札ちょうど 1 枚という制約を音声で追えなかった。
  it('選択枚数の変化を読み上げる', async () => {
    mockApi.mockResolvedValue(withState({ phase: TuSacPhase.DISCARD }));
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-card-0')).toBeInTheDocument());

    // **領域は選択前から在る。** 選択と同時に現れる領域は読み上げられない。
    const live = screen.getByRole('status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toBeEmptyDOMElement();

    fireEvent.click(screen.getByTestId('tusac-card-1'));
    expect(live).toHaveTextContent('1');
    expect(live).toHaveTextContent('車');
    expect(screen.getByTestId('tusac-card-1')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('tusac-card-3'));
    expect(live).toHaveTextContent('2');
    expect(live.textContent).toContain('、');
    expect(screen.getByTestId('tusac-card-3')).toHaveAttribute('aria-pressed', 'true');
    // 解除でも更新される。
    fireEvent.click(screen.getByTestId('tusac-card-3'));
    expect(live).toHaveTextContent('1');
    expect(screen.getByTestId('tusac-card-3')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByTestId('tusac-card-1'));
    expect(live).toHaveTextContent('選択を解除しました');
    expect(screen.getByTestId('tusac-card-1')).toHaveAttribute('aria-pressed', 'false');
  });

  it('選んだ位置をそのまま送る', async () => {
    mockApi.mockResolvedValue(withState({ phase: TuSacPhase.DISCARD }));
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-card-0')).toBeInTheDocument());

    // 何も選んでいなければ押せない。
    expect(screen.getByTestId('tusac-meld')).toBeDisabled();
    expect(screen.getByTestId('tusac-discard')).toBeDisabled();

    fireEvent.click(screen.getByTestId('tusac-card-1'));
    fireEvent.click(screen.getByTestId('tusac-card-3'));
    expect(screen.getByTestId('tusac-selected')).toHaveTextContent('2');
    // 2 枚選ぶと捨てるは押せない (捨てるのは 1 枚)。
    expect(screen.getByTestId('tusac-discard')).toBeDisabled();

    mockApi.mockClear();
    fireEvent.click(screen.getByTestId('tusac-meld'));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('meld', { indexes: [1, 3] }));
  });

  it('1 枚だけ選ぶと捨てられる', async () => {
    mockApi.mockResolvedValue(withState({ phase: TuSacPhase.DISCARD }));
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-card-2')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('tusac-card-2'));
    expect(screen.getByTestId('tusac-discard')).toBeEnabled();

    mockApi.mockClear();
    fireEvent.click(screen.getByTestId('tusac-discard'));
    // **0 始まりで送る。** 画面の 3 枚目は位置 2。
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('discard', { index: 2 }));
  });

  it('選択は押すたびに切り替わる', async () => {
    mockApi.mockResolvedValue(withState({ phase: TuSacPhase.DISCARD }));
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-card-0')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('tusac-card-0'));
    expect(screen.getByTestId('tusac-card-0')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('tusac-card-0'));
    expect(screen.getByTestId('tusac-card-0')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('tusac-selected')).toHaveTextContent('選択を解除しました');
  });

  it('メルドで選択を消した後は読み上げを空にする', async () => {
    mockApi.mockResolvedValue(withState({ phase: TuSacPhase.DISCARD }));
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-card-0')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('tusac-card-0'));
    fireEvent.click(screen.getByTestId('tusac-card-1'));
    fireEvent.click(screen.getByTestId('tusac-card-2'));
    expect(screen.getByTestId('tusac-selected')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('tusac-meld'));
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement());
  });

  it('ラウンドと山の残りを出す', async () => {
    mockApi.mockResolvedValue(withState({ roundNumber: 3, stockCount: 7 }));
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-round')).toHaveTextContent('3'));
    expect(screen.getByTestId('tusac-round')).toHaveTextContent('5');
    expect(screen.getByTestId('tusac-stock')).toHaveTextContent('7');
    expect(screen.getByTestId('tusac-discard-count')).toHaveTextContent('1');
  });

  it('決着で得点の内訳と次のラウンドを出す', async () => {
    mockApi.mockResolvedValue(
      withState({
        phase: TuSacPhase.ROUND_END,
        isHumanTurn: false,
        wentOutSeat: 0,
        seats: [
          seat({ isTurn: false, handCount: 0, cards: [], meldPoints: 12, roundScore: 12, wentOut: true }),
          seat({ name: 'CPU1', isHuman: false, cards: [], handCount: 9, isTurn: false, meldPoints: 4, roundScore: -5 }),
        ],
      }),
    );
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-roundscore-0')).toBeInTheDocument());
    expect(screen.getByTestId('tusac-roundscore-0')).toHaveTextContent('12');
    expect(screen.getByTestId('tusac-roundscore-1')).toHaveTextContent('-5');
    expect(screen.getByTestId('tusac-wentout-0')).toBeInTheDocument();

    mockApi.mockClear();
    fireEvent.click(screen.getByTestId('tusac-next'));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('next'));
  });

  it('終局で勝者を出し、次のラウンドを出さない', async () => {
    mockApi.mockResolvedValue(
      withState({ phase: TuSacPhase.GAME_END, gameEndFlag: true, isHumanTurn: false, winnerSeat: 1 }),
    );
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-winner')).toHaveTextContent('CPU1'));
    expect(screen.queryByTestId('tusac-next')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tusac-draw')).not.toBeInTheDocument();
  });

  it('他人の手番では操作ボタンを出さない', async () => {
    mockApi.mockResolvedValue(withState({ isHumanTurn: false, turnSeat: 1 }));
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByTestId('tusac-hand')).toBeInTheDocument());
    expect(screen.queryByTestId('tusac-draw')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tusac-meld')).not.toBeInTheDocument();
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
    renderWithProviders(<TuSacPage />);
    await waitFor(() => expect(screen.getByRole('textbox')).toBeInTheDocument());
    expect(screen.queryByTestId('tusac-draw')).not.toBeInTheDocument();
  });
});
