import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, fortyAndEightApi } from '../api/gameApi';
import { useGameHint } from '../hooks/useGameHint';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, FortyAndEightResponse, FortyAndEightTableauCard } from '../types/card';
import { FortyAndEightPage } from './FortyAndEightPage';

vi.mock('../api/gameApi', () => ({
  fortyAndEightApi: { exec: vi.fn() },
  actionLogApi: { fortyandeight: vi.fn() },
}));

vi.mock('../hooks/useGameHint', () => ({
  useGameHint: vi.fn(() => ({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() })),
}));

const mockExec = vi.mocked(fortyAndEightApi.exec);

function makeTableau(cols: FortyAndEightTableauCard[][]): FortyAndEightTableauCard[][] {
  const result: FortyAndEightTableauCard[][] = [];
  for (let i = 0; i < 8; i++) {
    result.push(cols[i] ?? []);
  }
  return result;
}

const card = (design: CardDesign, value: number): Card => ({ design, value });

const playingState: FortyAndEightResponse = {
  tableau: makeTableau([
    [{ card: card('SPADE', 13), faceUp: true }],
    [
      { card: card('HEART', 5), faceUp: true },
      { card: card('CLOVER', 7), faceUp: true },
    ],
    [],
    [],
    [],
    [],
    [],
    [],
  ]),
  stockCount: 60,
  waste: [card('CLOVER', 3)],
  foundation: [[], [], [], [], [], [], [], []],
  legalTargets: {},
  redealUsed: false,
  canRedeal: false,
  phase: 0,
  moveCount: 5,
  canUndo: false,
  isStalemate: false,
  message: '',
};

const playingNoWasteState: FortyAndEightResponse = {
  ...playingState,
  waste: [],
};

const playingEmptyStockState: FortyAndEightResponse = {
  ...playingState,
  stockCount: 0,
};

const canRedealState: FortyAndEightResponse = {
  ...playingState,
  stockCount: 0,
  canRedeal: true,
};

const gameClearState: FortyAndEightResponse = {
  ...playingState,
  phase: 1,
  message: 'ゲームクリア！',
  messageCode: 'fortyandeight.gameClear',
  messageParams: { moveCount: '42' },
};

const gameOverState: FortyAndEightResponse = {
  ...playingState,
  phase: 2,
  message: 'ゲームオーバー',
  messageCode: 'fortyandeight.gameOver',
};

const withFoundationState: FortyAndEightResponse = {
  ...playingState,
  foundation: [[card('SPADE', 1)], [], [card('HEART', 1), card('HEART', 2)], [], [], [], [], []],
};

// Waste holds an Ace, so selecting it makes every empty foundation eligible (#3288).
const aceWasteState: FortyAndEightResponse = {
  ...playingState,
  waste: [card('SPADE', 1)],
  foundation: [[], [], [], [], [], [], [], []],
  legalTargets: { waste: { tableau: [], foundation: [0, 1, 2, 3, 4, 5, 6, 7] } },
};

// Waste holds ♠2 and foundation pile 0 tops out at ♠A, so only pile 0 is a legal target (#3288).
const singleTargetState: FortyAndEightResponse = {
  ...playingState,
  waste: [card('SPADE', 2)],
  foundation: [[card('SPADE', 1)], [], [], [], [], [], [], []],
  legalTargets: { waste: { tableau: [], foundation: [0] } },
};

const withHintState: FortyAndEightResponse = {
  ...playingState,
  hint: { fromZone: 'waste', fromCol: -1, cardIndex: -1, toZone: 'tableau', toCol: 3 },
};

beforeEach(() => {
  mockExec.mockResolvedValue(playingState);
  vi.mocked(useGameHint).mockReturnValue({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() });
});

describe('FortyAndEightPage', () => {
  it('keeps editable settings available in CLI mode without the landscape banner', async () => {
    const setHintEnabled = vi.fn();
    vi.mocked(useGameHint).mockReturnValue({ hint: null, hintEnabled: false, setHintEnabled });
    mockExec.mockResolvedValue(playingState);
    const { container } = renderWithProviders(<FortyAndEightPage />);
    await screen.findByTestId('phase-indicator');
    fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
    expect(await screen.findByRole('textbox')).toBeInTheDocument();
    expect(container.querySelector('details')).toBeInTheDocument();
    expect(screen.queryByText(/横向き/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('設定'));
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    expect(setHintEnabled).toHaveBeenCalledWith(true);
    localStorage.removeItem('cli-mode-fortyandeight');
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<FortyAndEightPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('keeps move targets focusable and explains that a source must be selected first', async () => {
    renderWithProviders(<FortyAndEightPage />);
    const target = await screen.findByRole('button', { name: '空の組札 ♠ 1' });
    expect(target).not.toBeDisabled();
    expect(target).toHaveAttribute('aria-disabled', 'true');
    const hintId = target.getAttribute('aria-describedby');
    expect(hintId).toBeTruthy();
    expect(document.getElementById(hintId ?? '')).toHaveTextContent('先に移動する札を選んでください');

    mockExec.mockClear();
    fireEvent.click(target);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('move', expect.anything(), expect.anything());
  });

  it('shows a clear summary with completed foundations, foundation cards, and remaining cards', async () => {
    mockExec.mockResolvedValue({
      ...gameClearState,
      stockCount: 2,
      waste: [card('SPADE', 8), card('HEART', 9)],
      tableau: makeTableau([[{ card: card('CLOVER', 10), faceUp: true }]]),
      foundation: [
        Array.from({ length: 13 }, (_, i) => card('SPADE', i + 1)),
        [card('SPADE', 1)],
        [],
        [],
        [],
        [],
        [],
        [],
      ],
    });
    renderWithProviders(<FortyAndEightPage />);
    const summary = await screen.findByTestId('f8-end-summary');
    expect(summary).toHaveTextContent('ゲームクリア時のまとめ');
    expect(summary).toHaveTextContent('完成した組札: 1');
    expect(summary).toHaveTextContent('組札の札: 14');
    expect(summary).toHaveTextContent('未完成の札: 5');
  });

  it('shows a game-over summary and omits it while playing', async () => {
    mockExec.mockResolvedValue({
      ...gameOverState,
      stockCount: 3,
      waste: [card('SPADE', 8), card('HEART', 9)],
      foundation: [[card('SPADE', 1), card('SPADE', 2)], [], [], [], [], [], [], []],
    });
    const { unmount } = renderWithProviders(<FortyAndEightPage />);
    const summary = await screen.findByTestId('f8-end-summary');
    expect(summary).toHaveTextContent('ゲームオーバー時のまとめ');
    expect(summary).toHaveTextContent('完成した組札: 0');
    expect(summary).toHaveTextContent('組札の札: 2');
    expect(summary).toHaveTextContent('未完成の札: 8');

    unmount();
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());
    expect(screen.queryByTestId('f8-end-summary')).not.toBeInTheDocument();
  });

  it('distinguishes the two same-suit foundation piles in their aria-labels', async () => {
    mockExec.mockResolvedValue(playingState); // all 8 foundations empty
    renderWithProviders(<FortyAndEightPage />);
    // The two spade foundations (idx 0, 1) now read as pile 1 and pile 2.
    await waitFor(() => expect(screen.getByRole('button', { name: '空の組札 ♠ 1' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '空の組札 ♠ 2' })).toBeInTheDocument();
  });

  it('numbers a filled same-suit foundation pile distinctly from its empty twin', async () => {
    mockExec.mockResolvedValue(withFoundationState);
    renderWithProviders(<FortyAndEightPage />);
    // idx 0 = ♠ foundation pile 1 with 1 card; idx 1 = the still-empty ♠ pile 2.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '♠ 組札 1 1枚、トップ: ♠ A · あと12枚' })).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: '空の組札 ♠ 2' })).toBeInTheDocument();
  });

  it('renders stock count', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText(/山札 \(/)).toBeInTheDocument());
    expect(screen.getByText(/\(60\)/)).toBeInTheDocument();
  });

  it('renders move count', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent(/手数: 5/));
  });

  it('renders waste card', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());
    const wasteImages = screen.getAllByRole('img');
    expect(wasteImages.length).toBeGreaterThanOrEqual(1);
  });

  it('renders empty waste', async () => {
    mockExec.mockResolvedValue(playingNoWasteState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getAllByText('空').length).toBeGreaterThanOrEqual(1));
  });

  it('renders empty stock placeholder', async () => {
    mockExec.mockResolvedValue(playingEmptyStockState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());
    expect(screen.getAllByText('空').length).toBeGreaterThanOrEqual(1);
  });

  it('renders foundation piles with suit symbols', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getAllByText('♠').length).toBeGreaterThanOrEqual(1));
    expect(screen.getAllByText('♣').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('♥').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('♦').length).toBeGreaterThanOrEqual(1);
  });

  it('renders foundation with cards', async () => {
    mockExec.mockResolvedValue(withFoundationState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getAllByText('♠').length).toBeGreaterThanOrEqual(1));
    const imgs = screen.getAllByRole('img');
    expect(imgs.length).toBeGreaterThanOrEqual(1);
  });

  it('renders empty foundation placeholder with A', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getAllByText('♠').length).toBeGreaterThanOrEqual(1));
    const aElements = screen.getAllByText('A');
    expect(aElements.length).toBeGreaterThanOrEqual(1);
  });

  it('tableau face-up card button announces card, zero-based column, and one-based position', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());

    const cardButton = screen.getByRole('button', { name: '♠ K、列0、1枚目' });
    expect(cardButton).toHaveAttribute('aria-label', '♠ K、列0、1枚目');
  });

  it('renders empty tableau column with empty placeholder', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    const emptyElements = screen.getAllByText('空');
    expect(emptyElements.length).toBeGreaterThanOrEqual(1);
  });

  it('clicking draw button dispatches draw', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playingState);
    const drawBtns = screen.getAllByRole('button', { name: '引く' });
    const drawBtn = drawBtns[drawBtns.length - 1];
    fireEvent.click(drawBtn);

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('draw'));
  });

  it('redeal button shown and dispatches redeal when canRedeal', async () => {
    mockExec.mockResolvedValue(canRedealState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リディール' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(canRedealState);
    fireEvent.click(screen.getByRole('button', { name: 'リディール' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('redeal'));
  });

  it('redeal button hidden when canRedeal is false', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'リディール' })).not.toBeInTheDocument();
    // まだ使っていないうちは「使用済み」も出さない。
    expect(screen.queryByTestId('fe-redeal-used')).not.toBeInTheDocument();
  });

  // **消すと「使い切った」のか「元から無い」のか区別が付かない。**CUI は毎回
  // どちらかを必ず案内している (#4914)。
  it('says the redeal was used once it is spent', async () => {
    mockExec.mockResolvedValue({ ...playingState, redealUsed: true, canRedeal: false });
    renderWithProviders(<FortyAndEightPage />);
    const note = await screen.findByTestId('fe-redeal-used');
    expect(note).toHaveTextContent('リディール使用済み');
    // ボタンは復活しない。
    expect(screen.queryByRole('button', { name: 'リディール' })).not.toBeInTheDocument();
  });

  it('clicking hint button dispatches hint', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue({ ...playingState, hint: undefined });
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('hint'));
  });

  it('clicking auto complete button dispatches autocomplete when ready', async () => {
    const readyState: FortyAndEightResponse = {
      ...playingState,
      stockCount: 0,
      waste: [],
    };
    mockExec.mockResolvedValue(readyState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(readyState);
    fireEvent.click(screen.getByRole('button', { name: 'オートコンプリート' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('autocomplete'));
  });

  it('auto complete button is disabled while stock or waste has cards', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('autocomplete-button')).toBeInTheDocument());
    expect(screen.getByTestId('autocomplete-button')).toBeDisabled();
  });

  it('clicking give up button opens a confirm dialog and only dispatches giveup after confirm', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(gameOverState);
    fireEvent.click(screen.getByRole('button', { name: 'ギブアップ' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('giveup');
    expect(screen.getByText('投了確認')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('giveup'));
  });

  it('clicking reset button dispatches reset', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playingState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('clicking waste card selects it as source', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    const wasteImg = screen.getByAltText('♣ 3');
    const wasteButton = wasteImg.closest('button') as HTMLButtonElement;
    fireEvent.click(wasteButton);
    await waitFor(() => expect(wasteButton.className).toContain('ring-2'));
  });

  it('waste card button has aria-pressed false initially', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    const wasteImg = screen.getByAltText('♣ 3');
    const wasteButton = wasteImg.closest('button') as HTMLButtonElement;
    expect(wasteButton).toHaveAttribute('aria-pressed', 'false');
  });

  it('tableau face-up card button has aria-pressed false initially and true when selected', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());

    const cardImg = screen.getByAltText('♠ K');
    const cardButton = cardImg.closest('button') as HTMLButtonElement;
    expect(cardButton).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(cardButton);
    await waitFor(() => expect(cardButton).toHaveAttribute('aria-pressed', 'true'));
  });

  it('Escape clears the selected source without dispatching a move', async () => {
    renderWithProviders(<FortyAndEightPage />);
    const cardButton = (await screen.findByAltText('♠ K')).closest('button') as HTMLButtonElement;
    fireEvent.click(cardButton);
    await waitFor(() => expect(cardButton).toHaveAttribute('aria-pressed', 'true'));

    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(cardButton).toHaveAttribute('aria-pressed', 'false'));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('Escape does not clear a selected source while a modal is open', async () => {
    renderWithProviders(<FortyAndEightPage />);
    const cardButton = (await screen.findByAltText('♠ K')).closest('button') as HTMLButtonElement;
    fireEvent.click(cardButton);
    await waitFor(() => expect(cardButton).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(screen.getByRole('button', { name: 'ギブアップ' }));
    expect(await screen.findByText('投了確認')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(cardButton).toHaveAttribute('aria-pressed', 'true');
  });

  it('clicking waste card when source already selected does nothing', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    const tableauImg = screen.getByAltText('♠ K');
    const tableauButton = tableauImg.closest('button') as HTMLButtonElement;
    fireEvent.click(tableauButton);
    await waitFor(() => expect(tableauButton.className).toContain('ring-2'));

    const wasteImg = screen.getByAltText('♣ 3');
    const wasteButton = wasteImg.closest('button') as HTMLButtonElement;
    fireEvent.click(wasteButton);

    expect(tableauButton.className).toContain('ring-2');
  });

  it('highlights every empty foundation when an Ace source is selected', async () => {
    mockExec.mockResolvedValue(aceWasteState);
    const { container } = renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    // No source selected yet -> no highlight.
    expect(container.querySelectorAll('[data-eligible-foundation="true"]')).toHaveLength(0);

    const wasteButton = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    fireEvent.click(wasteButton);

    // Ace is placeable on all 8 empty foundations.
    await waitFor(() => expect(container.querySelectorAll('[data-eligible-foundation="true"]')).toHaveLength(8));
    for (const el of container.querySelectorAll('[data-eligible-foundation="true"]')) {
      expect(el.className).toContain('ring-ds-info');
    }
  });

  it('highlights only the single legal foundation and leaves invalid piles unhighlighted', async () => {
    mockExec.mockResolvedValue(singleTargetState);
    const { container } = renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    const wasteButton = screen.getByAltText('♠ 2').closest('button') as HTMLButtonElement;
    fireEvent.click(wasteButton);

    // ♠2 only fits on pile 0 (top ♠A); the 7 empty piles reject a non-Ace.
    await waitFor(() => expect(container.querySelectorAll('[data-eligible-foundation="true"]')).toHaveLength(1));
    const highlighted = container.querySelector('[data-eligible-foundation="true"]') as HTMLElement;
    expect(highlighted).toHaveAttribute('aria-label', expect.stringContaining('組札'));
    expect(highlighted.className).toContain('ring-ds-info');
  });

  // #5600: 置ける組札の情報がリングの色にしか無かった。1 スートにつき 2 つある
  // 組札のどちらに落ちるかは domain の findFoundation が決めるので、目で見えない
  // プレイヤーには**どこにも**手掛かりが無い状態だった。
  it('says in the label which foundation accepts the selected card', async () => {
    mockExec.mockResolvedValue(singleTargetState);
    const { container } = renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    // 選択前は誰も「置けます」と言わない。
    expect(screen.queryAllByLabelText(/ここに置けます/)).toHaveLength(0);

    fireEvent.click(screen.getByAltText('♠ 2').closest('button') as HTMLButtonElement);
    await waitFor(() => expect(container.querySelectorAll('[data-eligible-foundation="true"]')).toHaveLength(1));

    const highlighted = container.querySelector('[data-eligible-foundation="true"]') as HTMLElement;
    expect(highlighted.getAttribute('aria-label')).toBe('♠ 組札 1 1枚、トップ: ♠ A · あと12枚、ここに置けます');
    // 置けない 7 つには付かない ── リングと読み上げが同じ集合を指す。
    expect(screen.getAllByLabelText(/ここに置けます/)).toHaveLength(1);
  });

  it('shows each foundation top rank, cards remaining, and a named completed state', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      foundation: [
        [card('SPADE', 1)],
        [card('SPADE', 13)],
        [card('CLOVER', 2)],
        [card('CLOVER', 3)],
        [card('HEART', 4)],
        [card('HEART', 5)],
        [card('DIAMOND', 6)],
        Array.from({ length: 13 }, (_, index) => card('DIAMOND', index + 1)),
      ],
    });
    const { container } = renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(container.querySelectorAll('[data-tutorial="f8-foundation"] button')).toHaveLength(8));
    expect(screen.getByRole('button', { name: '♠ 組札 1 1枚、トップ: ♠ A · あと12枚' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♠ 組札 2 1枚、トップ: ♠ K · あと12枚' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♦ 組札 2 13枚、トップ: ♦ K · 完成' })).toBeInTheDocument();
    expect(container.querySelector('[data-tutorial="f8-foundation"]')).toHaveTextContent('トップ: ♠ A');
    expect(container.querySelector('[data-tutorial="f8-foundation"]')).toHaveTextContent('完成');
  });

  it('labels the empty foundations an ace can start', async () => {
    mockExec.mockResolvedValue(aceWasteState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    // 空の組札 8 つすべてが A を受け取れる ── 空の枠の分岐にも文言が要る。
    await waitFor(() => expect(screen.getAllByLabelText(/ここに置けます/)).toHaveLength(8));
  });

  it('highlights eligible tableau columns when a card is selected and leaves ineligible columns unhighlighted', async () => {
    const tableauState: FortyAndEightResponse = {
      ...playingState,
      tableau: makeTableau([
        [{ card: card('SPADE', 13), faceUp: true }], // col 0: ♠K (accepts ♠Q)
        [{ card: card('CLOVER', 7), faceUp: true }], // col 1: ♣7 (does not accept ♠Q)
        [{ card: card('HEART', 12), faceUp: true }], // col 2: ♥Q (wrong suit -> ineligible)
        [], // col 3: empty (accepts any card)
        [{ card: card('SPADE', 11), faceUp: true }], // col 4: ♠J (wrong rank -> ineligible)
        [{ card: card('DIAMOND', 5), faceUp: true }], // col 5: ineligible
        [{ card: card('SPADE', 5), faceUp: true }], // col 6: ineligible
        [{ card: card('HEART', 2), faceUp: true }], // col 7: ineligible
      ]),
      waste: [card('SPADE', 12)], // ♠Q
      foundation: [[], [], [], [], [], [], [], []],
      legalTargets: { waste: { tableau: [0, 3], foundation: [] } },
    };
    mockExec.mockResolvedValue(tableauState);
    const { container } = renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    // 何も選んでいなければ [data-eligible-tableau] が 0 件（負のコントロール）
    expect(container.querySelectorAll('[data-eligible-tableau="true"]')).toHaveLength(0);

    const wasteButton = screen.getByAltText('♠ Q').closest('button') as HTMLButtonElement;
    fireEvent.click(wasteButton);

    // カードを選ぶと置ける列 (col 0: ♠K, col 3: 空列) にだけ付き、置けない列には付かない
    await waitFor(() => expect(container.querySelectorAll('[data-eligible-tableau="true"]')).toHaveLength(2));
    for (const el of container.querySelectorAll('[data-eligible-tableau="true"]')) {
      expect(el.className).toContain('ring-ds-info');
    }

    const spadeKingButton = screen.getByAltText('♠ K').closest('button') as HTMLButtonElement;
    const cloverSevenButton = screen.getByAltText('♣ 7').closest('button') as HTMLButtonElement;
    const heartQueenButton = screen.getByAltText('♥ Q').closest('button') as HTMLButtonElement;
    const spadeJackButton = screen.getByAltText('♠ J').closest('button') as HTMLButtonElement;

    expect(spadeKingButton).toHaveAttribute('data-eligible-tableau', 'true');
    expect(spadeKingButton).toHaveAccessibleName(/選択したカードの移動先候補/);
    expect(spadeKingButton.className).toContain('ring-ds-info');

    expect(cloverSevenButton).not.toHaveAttribute('data-eligible-tableau');
    expect(cloverSevenButton).not.toHaveAccessibleName(/移動先候補/);
    expect(cloverSevenButton.className).not.toContain('ring-ds-info');

    expect(heartQueenButton).not.toHaveAttribute('data-eligible-tableau');
    expect(heartQueenButton.className).not.toContain('ring-ds-info');

    expect(spadeJackButton).not.toHaveAttribute('data-eligible-tableau');
    expect(spadeJackButton.className).not.toContain('ring-ds-info');
  });

  it('uses server destinations even when they disagree with the card rules', async () => {
    const disagreement: FortyAndEightResponse = {
      ...playingState,
      legalTargets: { waste: { tableau: [6], foundation: [4] } },
    };
    mockExec.mockResolvedValue(disagreement);
    const { container } = renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♣ 3').closest('button') as HTMLButtonElement);
    await waitFor(() => {
      expect(container.querySelectorAll('[data-eligible-tableau="true"]')).toHaveLength(1);
      expect(container.querySelectorAll('[data-eligible-foundation="true"]')).toHaveLength(1);
    });
    expect(container.querySelectorAll('[data-eligible-tableau="true"]')[0]).toBeInTheDocument();
  });

  it('shows no destinations for a buried tableau selection but shows them for the top card', async () => {
    const stackedState: FortyAndEightResponse = {
      ...playingState,
      tableau: makeTableau([
        [
          { card: card('HEART', 4), faceUp: true },
          { card: card('CLOVER', 9), faceUp: true },
          { card: card('SPADE', 13), faceUp: true },
        ],
      ]),
      legalTargets: { 'tableau-0': { tableau: [1], foundation: [0] } },
    };
    mockExec.mockResolvedValue(stackedState);
    const { container } = renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    const buriedButton = screen.getByAltText('♥ 4').closest('button') as HTMLButtonElement;
    fireEvent.click(buriedButton);
    await waitFor(() => expect(buriedButton).toHaveAttribute('aria-pressed', 'true'));
    expect(container.querySelectorAll('[data-eligible-tableau="true"]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-eligible-foundation="true"]')).toHaveLength(0);

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByAltText('♠ K').closest('button') as HTMLButtonElement);
    await waitFor(() => {
      expect(container.querySelectorAll('[data-eligible-tableau="true"]')).toHaveLength(1);
      expect(container.querySelectorAll('[data-eligible-foundation="true"]')).toHaveLength(1);
    });
  });

  // 列に札が積まれている状態でしか `isTop` の分岐は効かない。1列1枚の盤面では
  // どの札も最上段なので、ガードを消しても全テストが通ってしまう（実測）。
  it('rings only the top card of a stacked column, not the cards buried under it', async () => {
    const stackedState: FortyAndEightResponse = {
      ...playingState,
      tableau: makeTableau([
        // col 0 は3枚。最上段の ♠K だけが ♠Q を受ける。下の2枚は受け皿ではない。
        [
          { card: card('HEART', 4), faceUp: true },
          { card: card('CLOVER', 9), faceUp: true },
          { card: card('SPADE', 13), faceUp: true },
        ],
        [{ card: card('CLOVER', 7), faceUp: true }],
        [{ card: card('HEART', 12), faceUp: true }],
        [{ card: card('SPADE', 11), faceUp: true }],
        [{ card: card('DIAMOND', 5), faceUp: true }],
        [{ card: card('SPADE', 5), faceUp: true }],
        [{ card: card('HEART', 2), faceUp: true }],
        [{ card: card('DIAMOND', 9), faceUp: true }],
      ]),
      waste: [card('SPADE', 12)],
      foundation: [[], [], [], [], [], [], [], []],
      legalTargets: { waste: { tableau: [0], foundation: [] } },
    };
    mockExec.mockResolvedValue(stackedState);
    const { container } = renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ Q').closest('button') as HTMLButtonElement);

    // 空列は無いので、光るのは col 0 の最上段 ♠K ただ1枚。
    await waitFor(() => expect(container.querySelectorAll('[data-eligible-tableau="true"]')).toHaveLength(1));
    expect(screen.getByAltText('♠ K').closest('button')).toHaveAttribute('data-eligible-tableau', 'true');
    // 同じ列に埋まっている2枚は候補ではない。
    expect(screen.getByAltText('♣ 9').closest('button')).not.toHaveAttribute('data-eligible-tableau');
    expect(screen.getByAltText('♥ 4').closest('button')).not.toHaveAttribute('data-eligible-tableau');
  });

  it('clicking tableau card when source selected dispatches move', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    const wasteArea = screen.getByText('ウェイスト').closest('.text-center');
    const wasteButton = wasteArea?.querySelector('button');
    if (wasteButton) {
      fireEvent.click(wasteButton);
    }

    mockExec.mockClear();
    mockExec.mockResolvedValue(playingState);

    const emptyButtons = screen.getAllByRole('button').filter((btn) => btn.textContent === '空');
    if (emptyButtons.length > 0) {
      fireEvent.click(emptyButtons[0]);
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('move', expect.any(Object), expect.any(Object)));
    }
  });

  it('clicking foundation when source selected dispatches move', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByText('ウェイスト')).toBeInTheDocument());

    const wasteArea = screen.getByText('ウェイスト').closest('.text-center');
    const wasteButton = wasteArea?.querySelector('button');
    if (wasteButton) {
      fireEvent.click(wasteButton);
    }

    mockExec.mockClear();
    mockExec.mockResolvedValue(playingState);
    const aButtons = screen.getAllByRole('button').filter((btn) => btn.textContent === 'A');
    if (aButtons.length > 0) {
      fireEvent.click(aButtons[0]);
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('move', expect.any(Object), expect.any(Object)));
    }
  });

  it('foundation targets are aria-disabled when no source is selected', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getAllByText('♠').length).toBeGreaterThanOrEqual(1));

    const aButtons = screen.getAllByRole('button').filter((btn) => btn.textContent === 'A');
    for (const btn of aButtons) {
      expect(btn).not.toBeDisabled();
      expect(btn).toHaveAttribute('aria-disabled', 'true');
    }
  });

  it('shows hint text after clicking hint', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

    mockExec.mockResolvedValue(withHintState);
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

    await waitFor(() => expect(screen.getByText(/ヒントがあります/)).toBeInTheDocument());
  });

  // #5955: ヒントは無言で現れていた。**空のまま先にマウントしてある**領域の中身が
  // 変わることが読み上げの条件なので、hint がある間だけ現れる内側の div ではなく、
  // 常設のラッパーがライブ領域でなければならない。
  it('announces the hint through a region that was already mounted', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    const region = screen.getByTestId('f8-hint-live');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('');

    mockExec.mockResolvedValue(withHintState);
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    // **同じ要素**の中身が変わる (別の要素が現れるのではない)。
    await waitFor(() => expect(region).toHaveTextContent(/ヒントがあります/));
  });

  it('game clear shows action log button', async () => {
    mockExec.mockResolvedValue(gameClearState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '棋譜を見る' })).toBeInTheDocument());
  });

  it('game over shows action log button', async () => {
    mockExec.mockResolvedValue(gameOverState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '棋譜を見る' })).toBeInTheDocument());
  });

  it('action log button fetches and shows log', async () => {
    mockExec.mockResolvedValue(gameClearState);
    const mockLogApi = vi.mocked(actionLogApi.fortyandeight);
    mockLogApi.mockResolvedValue({
      entries: [{ turnNumber: 1, playerIdx: 0, actionType: 'move', detail: 'waste→tableau' }],
    });

    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '棋譜を見る' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: '棋譜を見る' }));
    await waitFor(() => expect(screen.getByText('棋譜')).toBeInTheDocument());
  });

  it('playing buttons not shown when game is over', async () => {
    mockExec.mockResolvedValue(gameOverState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());

    expect(screen.queryByRole('button', { name: 'ヒント' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'オートコンプリート' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ギブアップ' })).not.toBeInTheDocument();
  });

  it('displays message with messageCode', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      message: 'カードを移動してください',
      messageCode: 'fortyandeight.playing',
    });
    renderWithProviders(<FortyAndEightPage />);
    // **訳が引ければ messageCode が勝つ。** サーバの message はフォールバックで、
    // 引けなかったときにだけ出る (#5291)。
    await waitFor(() => expect(screen.getAllByText('プレイ中').length).toBeGreaterThanOrEqual(1));
  });

  it('displays hint error when hint fetch fails', async () => {
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

    mockExec.mockRejectedValue(new Error('Network error'));
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });

  it('draw button disabled when stock is empty', async () => {
    mockExec.mockResolvedValue(playingEmptyStockState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());

    const drawBtns = screen.getAllByRole('button', { name: '引く' });
    const drawBtn = drawBtns[drawBtns.length - 1];
    expect(drawBtn).toBeDisabled();
  });

  describe('drag and drop', () => {
    function buildDataTransfer() {
      const store: Record<string, string> = {};
      return {
        setData: (type: string, val: string) => {
          store[type] = val;
        },
        getData: (type: string) => store[type] ?? '',
        effectAllowed: '',
        dropEffect: '',
      };
    }

    it('waste card is draggable when playing', async () => {
      renderWithProviders(<FortyAndEightPage />);
      await waitFor(() => expect(screen.getByAltText('♣ 3')).toBeInTheDocument());
      const wasteButton = screen.getByAltText('♣ 3').closest('button') as HTMLButtonElement;
      expect(wasteButton).toHaveAttribute('draggable', 'true');
    });

    it('dragging waste card to foundation dispatches move', async () => {
      renderWithProviders(<FortyAndEightPage />);
      await waitFor(() => expect(screen.getByAltText('♣ 3')).toBeInTheDocument());

      const wasteButton = screen.getByAltText('♣ 3').closest('button') as HTMLButtonElement;
      const dataTransfer = buildDataTransfer();
      fireEvent.dragStart(wasteButton, { dataTransfer });

      const aButtons = screen.getAllByRole('button').filter((btn) => btn.textContent === 'A');
      expect(aButtons.length).toBeGreaterThan(0);
      const dropZone = aButtons[0].closest('div');
      mockExec.mockClear();
      mockExec.mockResolvedValue(playingState);
      fireEvent.dragOver(dropZone as HTMLElement, { dataTransfer });
      fireEvent.drop(dropZone as HTMLElement, { dataTransfer });

      await waitFor(() =>
        expect(mockExec).toHaveBeenCalledWith(
          'move',
          expect.objectContaining({ zone: 'waste' }),
          expect.objectContaining({ zone: 'foundation' }),
        ),
      );
    });
  });
});

// Keyboard shortcuts are bound by useActionKeyboardNav and advertised by
// ActionShortcutsPanel, but nothing asserted that pressing a key actually runs
// its action — a wrong `key` or a wrong `enabled` condition would have failed no
// test. See issue #4429.
describe('FortyAndEightPage keyboard shortcuts', () => {
  it('pressing r dispatches redeal and advertises it in the shortcuts panel', async () => {
    mockExec.mockResolvedValue(canRedealState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());

    fireEvent.click(screen.getByText('キーボードショートカット'));
    expect(screen.getByText('リディールする')).toBeInTheDocument();

    mockExec.mockClear();
    mockExec.mockResolvedValue(canRedealState);
    fireEvent.keyDown(document, { key: 'r' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('redeal'));
  });

  it('does not dispatch redeal after it has been used', async () => {
    mockExec.mockResolvedValue({ ...canRedealState, canRedeal: false, redealUsed: true });
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('fe-redeal-used')).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'r' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it.each([
    ['d', 'draw'],
    ['h', 'hint'],
    ['a', 'autocomplete'],
    ['z', 'undo'],
  ])('pressing %s dispatches %s', async (key, command) => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(playingState);
    fireEvent.keyDown(document, { key });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(command));
  });

  it('pressing g asks for give-up confirmation rather than firing it', async () => {
    // give-up is irreversible, so the key must route through the dialog (#2099)
    // instead of dispatching straight away.
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'g' });
    expect(await screen.findByText('投了確認')).toBeInTheDocument();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('ignores shortcuts once the game has ended', async () => {
    mockExec.mockResolvedValue(gameOverState);
    renderWithProviders(<FortyAndEightPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    for (const key of ['d', 'h', 'a', 'z']) {
      fireEvent.keyDown(document, { key });
    }
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });
});
