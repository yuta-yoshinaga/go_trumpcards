import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, doudizhuApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import type { DoudizhuResponse } from '../types/card';
import { DoudizhuPage, formatDDZState } from './DoudizhuPage';

vi.mock('../api/gameApi', () => ({
  doudizhuApi: { exec: vi.fn() },
  actionLogApi: { doudizhu: vi.fn() },
}));

const mockExec = vi.mocked(doudizhuApi.exec);
const mockActionLog = vi.mocked(actionLogApi.doudizhu);

const defaultState: DoudizhuResponse = {
  players: [
    { id: 0, isHuman: true, isFinished: false, isLandlord: true, cardCount: 20, cards: [] },
    { id: 1, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
    { id: 2, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
  ],
  phase: 'play',
  currentTurn: 0,
  tableCards: [],
  tableCombo: '',
  lastPlayIdx: -1,
  kittyCards: [],
  landlordIdx: 0,
  baseBid: 1,
  highestBid: 1,
  highestBidder: 0,
  bombCount: 0,
  scores: [0, 0, 0],
  gameEndFlag: false,
  config: { cpuDifficulty: 0 },
  cpuActions: [],
  humanAction: null,
  message: '',
};

beforeEach(() => {
  mockExec.mockReset();
  mockActionLog.mockReset();
  mockExec.mockResolvedValue(defaultState);
});

describe('DoudizhuPage', () => {
  it('shows the highest bidder name during bidding', async () => {
    mockExec.mockResolvedValue({ ...defaultState, phase: 'bid', highestBid: 2, highestBidder: 1 });
    renderWithProviders(<DoudizhuPage />);

    expect(await screen.findByText('最高ビッド: 2（CPU 1）')).toBeInTheDocument();
  });

  it('opens the action log during play and shows its entry', async () => {
    mockActionLog.mockResolvedValue({
      entries: [{ turnNumber: 1, playerIdx: 0, actionType: 'bid', detailCode: '', detail: '叫地主 1', cards: [] }],
    });
    renderWithProviders(<DoudizhuPage />);

    fireEvent.click(await screen.findByRole('button', { name: '棋譜を見る' }));
    expect(await screen.findByText(/叫地主 1/)).toBeInTheDocument();
  });

  it('shows the last player to play only while cards remain on the table', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      tableCards: [{ design: 'CLOVER', value: 13 }],
      tableCombo: 'single',
      lastPlayIdx: 2,
    });
    const view = renderWithProviders(<DoudizhuPage />);

    expect(await screen.findByText('最後に出したプレイヤー: CPU 2')).toBeInTheDocument();

    view.unmount();
    mockExec.mockResolvedValue({ ...defaultState, lastPlayIdx: 2 });
    renderWithProviders(<DoudizhuPage />);
    await screen.findByText('場: ---');
    expect(screen.queryByText('最後に出したプレイヤー: CPU 2')).not.toBeInTheDocument();
    expect(screen.getByText('場: ---')).toBeInTheDocument();
  });

  it('disables bid controls while the bid request is pending', async () => {
    const bidState: DoudizhuResponse = {
      ...defaultState,
      phase: 'bid',
      landlordIdx: -1,
      highestBid: 0,
      currentTurn: 0,
    };
    mockExec.mockResolvedValue(bidState);
    renderWithProviders(<DoudizhuPage />);
    const bidButton = await screen.findByRole('button', { name: '1で叫ぶ' });
    const passButton = screen.getByRole('button', { name: 'パス' });

    let resolve!: (value: DoudizhuResponse) => void;
    const pendingRequest = new Promise<DoudizhuResponse>((res) => {
      resolve = res;
    });
    mockExec.mockReturnValueOnce(pendingRequest);
    fireEvent.click(bidButton);

    expect(bidButton).toBeDisabled();
    expect(passButton).toBeDisabled();

    resolve(bidState);
    await waitFor(() => expect(bidButton).toBeEnabled());
    expect(passButton).toBeEnabled();
  });

  it('shows the resolved landlord label for the human player', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      gameEndFlag: true,
      players: [
        { ...defaultState.players[0], isHuman: false, isLandlord: false },
        { ...defaultState.players[1], isHuman: true, isLandlord: true },
        defaultState.players[2],
      ],
      landlordIdx: 1,
    });
    renderWithProviders(<DoudizhuPage />);

    const badge = await screen.findByTestId('ddz-own-role');
    expect(screen.getByText('ヒント', { exact: true })).toBeInTheDocument();
    expect(screen.getByText(/あなた \[地主\]/)).toBeInTheDocument();
    expect(badge).toHaveTextContent('地主');
    expect(badge).not.toHaveTextContent('label.landlord');
    expect(badge).not.toHaveTextContent('label.peasant');
  });

  it('shows the resolved peasant label for the human player', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      players: [
        { ...defaultState.players[0], isHuman: false, isLandlord: true },
        { ...defaultState.players[1], isHuman: true, isLandlord: false },
        defaultState.players[2],
      ],
      landlordIdx: 0,
    });
    renderWithProviders(<DoudizhuPage />);

    const badge = await screen.findByTestId('ddz-own-role');
    expect(badge).toHaveTextContent('農民');
    expect(badge).not.toHaveTextContent('label.landlord');
    expect(badge).not.toHaveTextContent('label.peasant');
  });

  it('hides the human role until the landlord is determined', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      landlordIdx: -1,
      phase: 'bid',
    });
    renderWithProviders(<DoudizhuPage />);

    expect(await screen.findByRole('button', { name: 'パス' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('ddz-own-role')).not.toBeInTheDocument());
  });

  // プレイヤーがカードを選択したときのみ、その組み合わせが有効かどうかの判定や役名を表示する
  it('shows combo hint when cards are selected', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      players: [
        {
          id: 0,
          isHuman: true,
          cards: [{ design: 'SPADE', value: 5 }],
          cardCount: 1,
          isLandlord: false,
          isFinished: false,
        },
        ...defaultState.players.slice(1),
      ],
    });
    renderWithProviders(<DoudizhuPage />);
    fireEvent.click(await screen.findByRole('button', { name: '♠ 5' }));
    expect(await screen.findByTestId('ddz-combo-hint')).toBeInTheDocument();
    expect(screen.getByTestId('ddz-selection-count')).toHaveTextContent('1枚選択中');
    expect(screen.getByTestId('ddz-combo-hint')).toHaveAttribute('role', 'status');
  });

  it('keeps the selection live region mounted and empty when no cards are selected', async () => {
    mockExec.mockResolvedValue(defaultState);
    renderWithProviders(<DoudizhuPage />);
    const region = await screen.findByTestId('ddz-combo-hint');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toBeEmptyDOMElement();
  });

  it('renders skeleton before first API response', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<DoudizhuPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset command on mount', async () => {
    renderWithProviders(<DoudizhuPage />);
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'reset' }));
    });
  });

  it('renders CPU player areas after load', async () => {
    renderWithProviders(<DoudizhuPage />);
    await waitFor(() => {
      expect(screen.getByText(/CPU 1/)).toBeInTheDocument();
    });
  });

  it('renders result message when game ends', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      phase: 'end',
      gameEndFlag: true,
      scores: [2, -1, -1],
    });
    renderWithProviders(<DoudizhuPage />);
    await waitFor(() => {
      expect(screen.getByText('地主の勝利！')).toBeInTheDocument();
    });
  });

  it('renders peasant-win message when landlord loses', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      phase: 'end',
      gameEndFlag: true,
      scores: [-2, 1, 1],
    });
    renderWithProviders(<DoudizhuPage />);
    await waitFor(() => {
      expect(screen.getByText('農民の勝利！')).toBeInTheDocument();
    });
  });

  it('renders bid buttons above the highest bid during bid phase', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      phase: 'bid',
      landlordIdx: -1,
      highestBid: 1,
      currentTurn: 0,
    });
    renderWithProviders(<DoudizhuPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '2で叫ぶ' })).toBeInTheDocument();
    });
    // Bid 1 is not offered because highestBid is already 1.
    expect(screen.queryByRole('button', { name: '1で叫ぶ' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2で叫ぶ' }));
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'bid', bidValue: 2 }));
    });
  });

  it('shows the current highest bid during bidding and hides it during play', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      phase: 'bid',
      landlordIdx: -1,
      highestBid: 0,
      currentTurn: 0,
    });
    const view = renderWithProviders(<DoudizhuPage />);

    expect(await screen.findByText('最高ビッド: まだ入札なし')).toBeInTheDocument();

    view.unmount();
    mockExec.mockResolvedValue({
      ...defaultState,
      phase: 'bid',
      landlordIdx: -1,
      highestBid: 2,
      currentTurn: 0,
    });
    const bidView = renderWithProviders(<DoudizhuPage />);
    expect(await screen.findByText('最高ビッド: 2（あなた）')).toBeInTheDocument();

    bidView.unmount();
    mockExec.mockResolvedValue(defaultState);
    renderWithProviders(<DoudizhuPage />);
    expect(await screen.findByText('ビッド: 1 | 爆弾: 0')).toBeInTheDocument();
    expect(screen.queryByText(/最高ビッド:/)).not.toBeInTheDocument();
  });

  it('shows the human hand during the bid phase as display-only (no selection)', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      phase: 'bid',
      landlordIdx: -1,
      highestBid: 0,
      currentTurn: 0,
      players: [
        {
          id: 0,
          isHuman: true,
          isFinished: false,
          isLandlord: false,
          cardCount: 1,
          cards: [{ design: 'SPADE', value: 5 }],
        },
        { id: 1, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
        { id: 2, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
      ],
    });
    renderWithProviders(<DoudizhuPage />);

    // The hand card is rendered during the bid phase.
    const cardBtn = await screen.findByRole('button', { name: '♠ 5' });
    // It is display-only: disabled, with no selection toggle state.
    expect(cardBtn).toBeDisabled();
    expect(cardBtn).not.toHaveAttribute('aria-pressed');
    fireEvent.click(cardBtn);
    expect(cardBtn).not.toHaveAttribute('aria-pressed');

    // No play/pass controls during bidding.
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
  });

  it('passes during the bid phase', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      phase: 'bid',
      landlordIdx: -1,
      highestBid: 0,
      currentTurn: 0,
    });
    renderWithProviders(<DoudizhuPage />);
    const passButton = await screen.findByRole('button', { name: 'パス' });
    fireEvent.click(passButton);
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'bid', bidValue: 0 }));
    });
  });

  it('formatDDZState lists the human hand with indices for the CLI', () => {
    const out = formatDDZState({
      ...defaultState,
      players: [
        {
          id: 0,
          isHuman: true,
          isFinished: false,
          isLandlord: true,
          cardCount: 2,
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'HEART', value: 13 },
          ],
        },
        { id: 1, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
        { id: 2, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
      ],
    });
    expect(out).toContain('[0]♠ 5');
    expect(out).toContain('[1]♥ K');
  });

  it('formatDDZState omits the hand line when the human has no visible cards', () => {
    // defaultState's human has cards: [] → no "Your hand" line.
    expect(formatDDZState(defaultState)).not.toContain('Your hand');
  });

  it('formatDDZState localizes an end-of-game message for the CLI', async () => {
    const state = {
      ...defaultState,
      phase: 'end',
      gameEndFlag: true,
      players: defaultState.players.map((player) => ({ ...player, isLandlord: false })),
      message: '',
      messageCode: 'doudizhu.result.summary',
      messageParams: { winnerKey: 'doudizhu.landlord', score: '10' },
    };

    await i18n.changeLanguage('ja');
    const japanese = formatDDZState(state);
    expect(japanese).toContain('地主');
    expect(japanese).not.toContain('Landlord');

    await i18n.changeLanguage('en');
    const english = formatDDZState(state);
    expect(english).toContain('Landlord');
    expect(english).not.toContain('地主');

    await i18n.changeLanguage('ja');
  });

  it('labels hand cards via cardAlt and reflects selection with aria-pressed', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      players: [
        {
          id: 0,
          isHuman: true,
          isFinished: false,
          isLandlord: true,
          cardCount: 1,
          cards: [{ design: 'SPADE', value: 5 }],
        },
        { id: 1, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
        { id: 2, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
      ],
    });
    renderWithProviders(<DoudizhuPage />);
    const cardBtn = await screen.findByRole('button', { name: '♠ 5' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('disables play until a card is selected, then plays on click', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      players: [
        {
          id: 0,
          isHuman: true,
          isFinished: false,
          isLandlord: true,
          cardCount: 1,
          cards: [{ design: 'SPADE', value: 5 }],
        },
        { id: 1, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
        { id: 2, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
      ],
    });
    renderWithProviders(<DoudizhuPage />);

    const playButton = await screen.findByRole('button', { name: '出す' });
    expect(playButton).toBeDisabled();

    fireEvent.click(screen.getByAltText(/5/));
    expect(playButton).toBeEnabled();

    fireEvent.click(playButton);
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'p', indices: [0] }));
    });
  });

  it('disables play and pass controls while a play request is pending', async () => {
    const playState: DoudizhuResponse = {
      ...defaultState,
      tableCards: [{ design: 'CLOVER', value: 13 }],
      tableCombo: 'single',
      players: [
        {
          id: 0,
          isHuman: true,
          isFinished: false,
          isLandlord: false,
          cardCount: 1,
          cards: [{ design: 'SPADE', value: 2 }],
        },
        { id: 1, isHuman: false, isFinished: false, isLandlord: true, cardCount: 17, cards: [] },
        { id: 2, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
      ],
    };
    mockExec.mockResolvedValue(playState);
    renderWithProviders(<DoudizhuPage />);

    const playButton = await screen.findByRole('button', { name: '出す' });
    const passButton = screen.getByRole('button', { name: 'パス' });
    fireEvent.click(screen.getByAltText('♠ 2'));
    expect(playButton).toBeEnabled();
    expect(passButton).toBeEnabled();

    let resolve!: (value: DoudizhuResponse) => void;
    const pendingRequest = new Promise<DoudizhuResponse>((res) => {
      resolve = res;
    });
    mockExec.mockReturnValueOnce(pendingRequest);
    fireEvent.click(playButton);

    expect(playButton).toBeDisabled();
    expect(passButton).toBeDisabled();

    resolve(playState);
    fireEvent.click(screen.getByAltText('♠ 2'));
    await waitFor(() => expect(playButton).toBeEnabled());
    expect(passButton).toBeEnabled();
  });

  it('toggles card selection off and passes when the table has cards', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      tableCards: [{ design: 'CLOVER', value: 13 }],
      tableCombo: 'single',
      players: [
        {
          id: 0,
          isHuman: true,
          isFinished: false,
          isLandlord: false,
          cardCount: 1,
          cards: [{ design: 'SPADE', value: 2 }],
        },
        { id: 1, isHuman: false, isFinished: false, isLandlord: true, cardCount: 17, cards: [] },
        { id: 2, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
      ],
    });
    renderWithProviders(<DoudizhuPage />);

    const playButton = await screen.findByRole('button', { name: '出す' });
    // Select then deselect — play returns to disabled (toggleCard delete branch).
    fireEvent.click(screen.getByAltText('♠ 2'));
    expect(playButton).toBeEnabled();
    fireEvent.click(screen.getByAltText('♠ 2'));
    expect(playButton).toBeDisabled();

    // Pass is available because the table is non-empty.
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'p', indices: [] }));
    });
  });

  it('warns that a mismatched selection is not a valid combo', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      players: [
        {
          id: 0,
          isHuman: true,
          isFinished: false,
          isLandlord: true,
          cardCount: 2,
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'HEART', value: 9 },
          ],
        },
        { id: 1, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
        { id: 2, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
      ],
    });
    renderWithProviders(<DoudizhuPage />);
    fireEvent.click(await screen.findByRole('button', { name: '♠ 5' }));
    fireEvent.click(screen.getByRole('button', { name: '♥ 9' }));
    expect(await screen.findByTestId('ddz-invalid-combo')).toBeInTheDocument();
    expect(screen.getByTestId('ddz-selection-count')).toHaveTextContent('2枚選択中');
  });

  it('warns that a valid-but-too-low combo cannot beat the table', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      tableCards: [
        { design: 'SPADE', value: 8 },
        { design: 'HEART', value: 8 },
        { design: 'DIAMOND', value: 8 },
      ],
      tableCombo: 'trio',
      players: [
        {
          id: 0,
          isHuman: true,
          isFinished: false,
          isLandlord: false,
          cardCount: 3,
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'HEART', value: 5 },
            { design: 'DIAMOND', value: 5 },
          ],
        },
        { id: 1, isHuman: false, isFinished: false, isLandlord: true, cardCount: 17, cards: [] },
        { id: 2, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
      ],
    });
    renderWithProviders(<DoudizhuPage />);
    fireEvent.click(await screen.findByRole('button', { name: '♠ 5' }));
    fireEvent.click(screen.getByRole('button', { name: '♥ 5' }));
    fireEvent.click(screen.getByRole('button', { name: '♦ 5' }));
    expect(await screen.findByTestId('ddz-no-beat')).toBeInTheDocument();
  });

  it('shows the combo type for a valid beating play', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      tableCards: [{ design: 'CLOVER', value: 13 }],
      tableCombo: 'single',
      players: [
        {
          id: 0,
          isHuman: true,
          isFinished: false,
          isLandlord: false,
          cardCount: 1,
          cards: [{ design: 'SPADE', value: 2 }],
        },
        { id: 1, isHuman: false, isFinished: false, isLandlord: true, cardCount: 17, cards: [] },
        { id: 2, isHuman: false, isFinished: false, isLandlord: false, cardCount: 17, cards: [] },
      ],
    });
    renderWithProviders(<DoudizhuPage />);
    fireEvent.click(await screen.findByRole('button', { name: '♠ 2' }));
    const badge = await screen.findByTestId('ddz-combo-type');
    // "選択中: 単張（1枚）" — single, and no warning is shown.
    expect(badge).toHaveTextContent('単張');
    expect(screen.queryByTestId('ddz-invalid-combo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ddz-no-beat')).not.toBeInTheDocument();
  });

  it('opens the reset confirmation and resets on confirm', async () => {
    renderWithProviders(<DoudizhuPage />);
    const resetButton = await screen.findByRole('button', { name: 'リセット' });
    fireEvent.click(resetButton);
    const confirmButton = await screen.findByRole('button', { name: '確認' });
    fireEvent.click(confirmButton);
    await waitFor(() => {
      // reset is also called on mount; confirm triggers another reset.
      expect(mockExec.mock.calls.filter((c) => c[0]?.command === 'reset').length).toBeGreaterThan(1);
    });
  });

  it('renders kitty cards and the current table combo', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      kittyCards: [
        { design: 'SPADE', value: 3 },
        { design: 'HEART', value: 4 },
        { design: 'DIAMOND', value: 5 },
      ],
      tableCards: [{ design: 'CLOVER', value: 13 }],
      tableCombo: 'single',
    });
    renderWithProviders(<DoudizhuPage />);

    await waitFor(() => {
      expect(screen.getByText('single')).toBeInTheDocument();
    });
    // Kitty label and the three kitty card images are rendered.
    expect(screen.getByText(/底牌/)).toBeInTheDocument();
    expect(screen.getByAltText('♠ 3')).toBeInTheDocument();
  });

  it('does not render kitty cards during bidding and renders them after bidding', async () => {
    mockExec.mockResolvedValue({
      ...defaultState,
      phase: 'bid',
      landlordIdx: -1,
      kittyCards: [{ design: 'SPADE', value: 3 }],
    });
    const view = renderWithProviders(<DoudizhuPage />);
    expect(await screen.findByTestId('phase-indicator')).toHaveTextContent('ビッド');
    expect(screen.queryByAltText('♠ 3')).not.toBeInTheDocument();

    view.unmount();
    mockExec.mockResolvedValue({
      ...defaultState,
      phase: 'play',
      kittyCards: [{ design: 'SPADE', value: 3 }],
    });
    renderWithProviders(<DoudizhuPage />);
    await waitFor(() => {
      expect(screen.getByText(/底牌/)).toBeInTheDocument();
      expect(screen.getByAltText('♠ 3')).toBeInTheDocument();
    });
  });

  it('renders the CLI terminal when CLI mode is enabled', async () => {
    localStorage.setItem('cli-mode-doudizhu', 'true');
    localStorage.removeItem('hint_enabled_doudizhu');
    renderWithProviders(<DoudizhuPage />);
    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    });
  });

  it('parses and dispatches CLI commands, and formats state output', async () => {
    localStorage.setItem('cli-mode-doudizhu', 'true');
    localStorage.removeItem('hint_enabled_doudizhu');
    mockExec.mockResolvedValue({
      ...defaultState,
      tableCards: [{ design: 'CLOVER', value: 13 }],
      tableCombo: 'single',
      message: 'your turn',
    });
    renderWithProviders(<DoudizhuPage />);
    const input = await screen.findByRole('textbox');

    const run = async (cmd: string, expected: Record<string, unknown>) => {
      fireEvent.change(input, { target: { value: cmd } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => {
        expect(mockExec).toHaveBeenCalledWith(expect.objectContaining(expected));
      });
    };

    await run('p 0 1', { command: 'p', indices: [0, 1] });
    await run('bid 2', { command: 'bid', bidValue: 2 });
    await run('r', { command: 'reset' });
    await run('sd 1', { command: 'reset', config: { cpuDifficulty: 1 } });
    await run('log', { command: 'l' });

    // Unknown command surfaces an error and does not dispatch.
    mockExec.mockClear();
    fireEvent.change(input, { target: { value: 'xyz' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => {
      expect(screen.getAllByText(/Unknown command/).length).toBeGreaterThan(0);
    });
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('blocks Play while the selection is already known to be illegal', async () => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue({
      ...defaultState,
      players: [
        {
          ...defaultState.players[0],
          cards: [
            { design: 'SPADE', value: 3 },
            { design: 'HEART', value: 7 },
          ],
        },
        ...defaultState.players.slice(1),
      ],
    });
    renderWithProviders(<DoudizhuPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '♠ 3' }));
    fireEvent.click(screen.getByRole('button', { name: '♥ 7' }));
    // The page already tells the player this is not a combo.
    await waitFor(() => expect(screen.getByTestId('ddz-invalid-combo')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '出す' })).toBeDisabled();
  });

  it('renders CPU hand card count in Japanese without raw "cards"', async () => {
    renderWithProviders(<DoudizhuPage />);
    await waitFor(() => {
      expect(screen.getAllByText('17枚')).toHaveLength(2);
    });
    const counts = screen.getAllByText('17枚');
    for (const el of counts) {
      expect(el).not.toHaveTextContent('cards');
    }
    expect(screen.queryByText(/17 cards/)).not.toBeInTheDocument();
  });
});

describe('DoudizhuPage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-doudizhu', 'true');
    localStorage.removeItem('hint_enabled_doudizhu');
    const view = renderWithProviders(<DoudizhuPage />);
    try {
      const checkbox = await screen.findByRole('checkbox', { name: 'ヒント表示' });
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox', { name: 'ヒント' })).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-doudizhu');
      localStorage.removeItem('hint_enabled_doudizhu');
    }
  });
});
