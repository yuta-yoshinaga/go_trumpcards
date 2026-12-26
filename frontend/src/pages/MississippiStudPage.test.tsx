import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mississippiStudApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, MaskedCard, MississippiStudResponse } from '../types/card';
import { MississippiStudPhase } from '../types/phases';
import { MississippiStudPage } from './MississippiStudPage';

vi.mock('../api/gameApi', () => ({
  mississippiStudApi: { exec: vi.fn() },
  actionLogApi: { mississippistud: vi.fn() },
}));

const mockApi = vi.mocked(mississippiStudApi.exec);

const card = (design: CardDesign, value: number): Card => ({ design, value });
const maskedCard: MaskedCard = { design: '', value: 0 };

const antePhaseState: MississippiStudResponse = {
  playerHand: [],
  communityCards: [],
  communityRevealed: [false, false, false],
  phase: MississippiStudPhase.ANTE,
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
};

const thirdStreetState: MississippiStudResponse = {
  ...antePhaseState,
  phase: MississippiStudPhase.THIRD_STREET,
  playerHand: [card('SPADE', 11), card('HEART', 11)],
  communityCards: [maskedCard, maskedCard, maskedCard],
  communityRevealed: [false, false, false],
  anteAmount: 100,
  totalBet: 100,
  chips: 900,
};

const fourthStreetState: MississippiStudResponse = {
  ...thirdStreetState,
  phase: MississippiStudPhase.FOURTH_STREET,
  communityCards: [card('DIAMOND', 2), maskedCard, maskedCard],
  communityRevealed: [true, false, false],
  streetMultipliers: [3, 0, 0],
  totalBet: 400,
  chips: 600,
};

const lowPairStreetState: MississippiStudResponse = {
  ...thirdStreetState,
  playerHand: [card('SPADE', 4), card('HEART', 4)],
};

const highCardStreetState: MississippiStudResponse = {
  ...thirdStreetState,
  playerHand: [card('SPADE', 8), card('HEART', 3)],
};

const endPhaseWin: MississippiStudResponse = {
  ...antePhaseState,
  phase: MississippiStudPhase.END,
  playerHand: [card('SPADE', 11), card('HEART', 11)],
  communityCards: [card('DIAMOND', 2), card('CLOVER', 3), card('SPADE', 4)],
  communityRevealed: [true, true, true],
  anteAmount: 100,
  streetMultipliers: [3, 1, 1],
  totalBet: 600,
  chips: 1600,
  result: 1,
  handRank: 1,
  payoutMultiplier: 1,
  antePayout: 200,
  streetPayouts: [600, 200, 200],
  totalPayout: 1200,
  netChange: 600,
  message: 'Player wins!',
  messageCode: 'mississippistud.result.playerWins',
};

const endPhaseLoss: MississippiStudResponse = {
  ...endPhaseWin,
  result: -1,
  chips: 400,
  handRank: 0,
  payoutMultiplier: 0,
  antePayout: 0,
  streetPayouts: [0, 0, 0],
  totalPayout: 0,
  netChange: -600,
  message: 'Player loses.',
  messageCode: 'mississippistud.result.playerLoses',
};

const endPhaseFold: MississippiStudResponse = {
  ...endPhaseLoss,
  communityCards: [maskedCard, maskedCard, maskedCard],
  communityRevealed: [false, false, false],
  streetMultipliers: [0, 0, 0],
  folded: true,
  totalBet: 100,
  netChange: -100,
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  localStorage.clear();
});

describe('MississippiStudPage', () => {
  it('toggles the GUI to the CLI terminal and back', async () => {
    mockApi.mockResolvedValue(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    expect(await screen.findByTestId('card-area')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    expect(await screen.findByRole('textbox', { name: 'コマンドを入力...' })).toBeInTheDocument();
    expect(screen.queryByTestId('card-area')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
    expect(await screen.findByTestId('card-area')).toBeInTheDocument();
  });

  it('answers h with a local CLI hint without calling the API', async () => {
    mockApi.mockResolvedValue(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'CLIモードに切り替え' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
    mockApi.mockClear();
    fireEvent.change(input, { target: { value: 'h' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect((await screen.findAllByText('ヒントはありません')).length).toBeGreaterThan(0);
    expect(mockApi).not.toHaveBeenCalled();
  });

  it('rejects an ante above the page maximum without calling exec', async () => {
    mockApi.mockResolvedValue(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'アンティ' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
    mockApi.mockClear();
    fireEvent.change(input, { target: { value: 'bet 260' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(screen.getAllByText(/range/).length).toBeGreaterThan(0));
    expect(mockApi).not.toHaveBeenCalled();
  });

  it('dispatches a valid CLI ante with the same arguments as the ante button', async () => {
    mockApi.mockResolvedValue(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'アンティ' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
    mockApi.mockClear();
    mockApi.mockResolvedValue(antePhaseState);
    fireEvent.change(input, { target: { value: 'bet 250' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('bet', 250));
  });

  it('renders skeleton before state loads', () => {
    mockApi.mockReturnValue(new Promise(() => {}));
    renderWithProviders(<MississippiStudPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls execApi with reset on mount', async () => {
    mockApi.mockResolvedValue(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('reset'));
  });

  it('renders ante phase with chips and ante button', async () => {
    mockApi.mockResolvedValue(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByText('チップ: 1000')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'アンティ' })).toBeInTheDocument();
  });

  it('announces changed chips but stays quiet when the balance is unchanged', async () => {
    mockApi.mockResolvedValueOnce(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    const liveRegion = await screen.findByTestId('ms-chips-live');
    expect(liveRegion).toHaveAttribute('aria-live', 'polite');
    expect(liveRegion).toBeEmptyDOMElement();

    mockApi.mockResolvedValueOnce({ ...antePhaseState, chips: 900 });
    fireEvent.click(await screen.findByRole('button', { name: 'アンティ' }));
    await waitFor(() => expect(liveRegion).toHaveTextContent('チップが 900 に変わりました'));

    mockApi.mockResolvedValueOnce({ ...antePhaseState, chips: 900 });
    fireEvent.click(await screen.findByRole('button', { name: 'アンティ' }));
    expect(liveRegion).toHaveTextContent('チップが 900 に変わりました');
  });

  it('shows payout reference panel in ante phase', async () => {
    mockApi.mockResolvedValue(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'アンティ' })).toBeInTheDocument());
    expect(screen.getByText('ペイテーブル')).toBeInTheDocument();
  });

  it('shows the collapsible payout reference panel during a betting street', async () => {
    mockApi.mockResolvedValue(thirdStreetState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('ms-play-1x')).toBeInTheDocument());
    const paytable = screen.getByTestId('ms-paytable');
    expect(paytable).toBeInTheDocument();
    expect(paytable.tagName).toBe('DETAILS');
    // Default closed so it does not crowd the betting layout.
    expect(paytable).not.toHaveAttribute('open');
    expect(paytable).toHaveTextContent('ペイテーブル');
    expect(paytable).toHaveTextContent('ロイヤルフラッシュ: 500:1');
  });

  it('shows the payout reference panel in the end phase', async () => {
    mockApi.mockResolvedValue(endPhaseWin);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());
    expect(screen.getByTestId('ms-paytable')).toHaveTextContent('ペイテーブル');
  });

  it('calls execApi with bet and default amount when ante button clicked', async () => {
    mockApi.mockResolvedValue(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'アンティ' })).toBeInTheDocument());

    mockApi.mockResolvedValue(thirdStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'アンティ' }));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('bet', 100));
  });

  it('shows street buttons with the additional bet amount per multiplier (ante 100)', async () => {
    mockApi.mockResolvedValue(thirdStreetState); // anteAmount 100
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('ms-play-1x')).toBeInTheDocument());
    expect(screen.getByTestId('ms-play-1x')).toHaveTextContent('+100');
    expect(screen.getByTestId('ms-play-2x')).toHaveTextContent('+200');
    expect(screen.getByTestId('ms-play-3x')).toHaveTextContent('+300');
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument();
  });

  it('disables only multipliers that cost more chips than the current balance', async () => {
    mockApi.mockResolvedValue({ ...thirdStreetState, chips: 200 });
    renderWithProviders(<MississippiStudPage />);
    const one = await screen.findByTestId('ms-play-1x');
    const two = screen.getByTestId('ms-play-2x');
    const three = screen.getByTestId('ms-play-3x');
    const fold = screen.getByRole('button', { name: 'フォールド' });

    expect(one).not.toHaveAttribute('aria-disabled', 'true');
    expect(two).not.toHaveAttribute('aria-disabled', 'true');
    expect(three).toHaveAttribute('aria-disabled', 'true');
    expect(three).toHaveAttribute('aria-describedby', 'ms-play-disabled-reason-3');
    const insufficientReason = screen.getByText('所持チップが不足しています');
    expect(insufficientReason).toHaveClass('block', 'text-xs', 'font-normal');
    expect(insufficientReason).not.toHaveClass('sr-only');
    expect(fold).not.toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(three);
    await flushPendingDispatch();
    expect(mockApi).toHaveBeenCalledTimes(1); // mount reset only

    mockApi.mockResolvedValue(thirdStreetState);
    fireEvent.click(two);
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('play', undefined, 2));
  });

  it('keeps affordable multipliers and fold selectable when the balance is below 1x', async () => {
    mockApi.mockResolvedValue({ ...thirdStreetState, chips: 50 });
    renderWithProviders(<MississippiStudPage />);
    const one = await screen.findByTestId('ms-play-1x');

    for (const multiplier of [1, 2, 3]) {
      expect(screen.getByTestId(`ms-play-${multiplier}x`)).toHaveAttribute('aria-disabled', 'true');
    }
    expect(one).toHaveAttribute('aria-describedby', 'ms-play-disabled-reason-1');
    const fold = screen.getByRole('button', { name: 'フォールド' });
    expect(fold).not.toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(one);
    await flushPendingDispatch();
    expect(mockApi).toHaveBeenCalledTimes(1); // mount reset only

    mockApi.mockResolvedValue(endPhaseFold);
    fireEvent.click(fold);
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('fold'));
  });

  it('shows the current street multiplier and cumulative bet beside the betting actions', async () => {
    mockApi.mockResolvedValue(fourthStreetState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('ms-street-betting-summary')).toBeInTheDocument());

    const summary = screen.getByTestId('ms-street-betting-summary');
    expect(summary).toHaveTextContent('4thストリート');
    expect(summary).toHaveTextContent('合計ベット: 400');
    expect(screen.getByTestId('ms-play-2x')).toHaveTextContent('ベット後の合計: 600');

    mockApi.mockResolvedValue({
      ...fourthStreetState,
      phase: MississippiStudPhase.FIFTH_STREET,
      streetMultipliers: [3, 2, 0],
      totalBet: 600,
    });
    fireEvent.click(screen.getByTestId('ms-play-2x'));
    await waitFor(() => expect(screen.getByTestId('ms-street-betting-summary')).toHaveTextContent('5thストリート'));
    expect(screen.getByTestId('ms-street-betting-summary')).toHaveTextContent('合計ベット: 600');
  });

  it('shows player hand and community card sections in street phase', async () => {
    mockApi.mockResolvedValue(thirdStreetState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByText('プレイヤー')).toBeInTheDocument());
    expect(screen.getByText('コミュニティカード')).toBeInTheDocument();
  });

  it('shows the current made hand with a pay-table badge for a paying pair', async () => {
    mockApi.mockResolvedValue(thirdStreetState); // pair of jacks (11)
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('ms-made-hand')).toBeInTheDocument());
    const madeHand = screen.getByTestId('ms-made-hand');
    expect(madeHand).toHaveTextContent('現在');
    expect(madeHand).toHaveTextContent('ワンペア');
    expect(madeHand).toHaveTextContent('配当対象');
  });

  it('shows a low pair as a made hand without the pay-table badge', async () => {
    mockApi.mockResolvedValue(lowPairStreetState); // pair of 4s
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('ms-made-hand')).toBeInTheDocument());
    const madeHand = screen.getByTestId('ms-made-hand');
    expect(madeHand).toHaveTextContent('ワンペア');
    expect(madeHand).not.toHaveTextContent('配当対象');
  });

  it('hides the made-hand readout when no made hand exists yet (high card)', async () => {
    mockApi.mockResolvedValue(highCardStreetState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByText('プレイヤー')).toBeInTheDocument());
    expect(screen.queryByTestId('ms-made-hand')).not.toBeInTheDocument();
  });

  it('does not show the made-hand readout in the end phase', async () => {
    mockApi.mockResolvedValue(endPhaseWin);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());
    expect(screen.queryByTestId('ms-made-hand')).not.toBeInTheDocument();
  });

  it('shows the community reveal-count status text', async () => {
    mockApi.mockResolvedValue(fourthStreetState); // communityRevealed [true,false,false]
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('community-status')).toBeInTheDocument());
    expect(screen.getByTestId('community-status')).toHaveTextContent('開示済み: 1 / 3');
  });

  it('shows bet-status with street multipliers in street phase', async () => {
    mockApi.mockResolvedValue(fourthStreetState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('bet-status')).toBeInTheDocument());
    const status = screen.getByTestId('bet-status');
    expect(status).toHaveTextContent('3rd: 3x');
    expect(status).toHaveTextContent('4th: 0x');
    expect(status).toHaveTextContent('5th: 0x');
    expect(status).toHaveTextContent('合計ベット: 400');
  });

  it('calls execApi with play and multiplier=3 when 3倍 clicked', async () => {
    mockApi.mockResolvedValue(thirdStreetState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('ms-play-3x')).toBeInTheDocument());

    mockApi.mockResolvedValue(fourthStreetState);
    fireEvent.click(screen.getByTestId('ms-play-3x'));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('play', undefined, 3));
  });

  it('calls execApi with fold when フォールド clicked', async () => {
    mockApi.mockResolvedValue(thirdStreetState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument());

    mockApi.mockResolvedValue(endPhaseFold);
    fireEvent.click(screen.getByRole('button', { name: 'フォールド' }));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('fold'));
  });

  it('shows end phase with reset button and payout breakdown on win', async () => {
    mockApi.mockResolvedValue(endPhaseWin);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());
    expect(screen.getByTestId('payout-breakdown')).toHaveTextContent('合計配当: 1200');
    expect(screen.getByTestId('payout-breakdown')).toHaveTextContent('アンティ配当: 200');
    expect(screen.getByTestId('payout-breakdown')).toHaveTextContent('3rd配当: 600');
    expect(screen.getByTestId('payout-breakdown')).toHaveTextContent('4th配当: 200');
    expect(screen.getByTestId('payout-breakdown')).toHaveTextContent('5th配当: 200');
    expect(endPhaseWin.antePayout + endPhaseWin.streetPayouts.reduce((sum, payout) => sum + payout, 0)).toBe(
      endPhaseWin.totalPayout,
    );
    expect(screen.getByTestId('payout-breakdown')).toHaveTextContent('差引損益: +600');
  });

  it('shows hand rank label in end phase', async () => {
    mockApi.mockResolvedValue(endPhaseWin);
    renderWithProviders(<MississippiStudPage />);
    // handRank=1 → 'handRank.1' → 'ワンペア'
    await waitFor(() => expect(screen.getByText(/ワンペア/)).toBeInTheDocument());
  });

  it('shows zero total payout on loss', async () => {
    mockApi.mockResolvedValue(endPhaseLoss);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('payout-breakdown')).toBeInTheDocument());
    expect(screen.getByTestId('payout-breakdown')).toHaveTextContent('合計配当: 0');
    expect(screen.getByTestId('payout-breakdown')).toHaveTextContent('差引損益: -600');
  });

  it('shows the net loss after folding based on total bet and payout', async () => {
    mockApi.mockResolvedValue(endPhaseFold);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('payout-breakdown')).toBeInTheDocument());
    expect(screen.getByTestId('payout-breakdown')).toHaveTextContent('差引損益: -100');
  });

  it('reset button fires reset without confirm dialog', async () => {
    mockApi.mockResolvedValue(endPhaseWin);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());

    mockApi.mockClear();
    mockApi.mockResolvedValue(antePhaseState);
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('reset'));
  });

  it('shows network error alert', async () => {
    mockApi.mockResolvedValueOnce(antePhaseState).mockRejectedValueOnce(new Error('Network'));
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'アンティ' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'アンティ' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });

  it('renders hint toggle checkbox', async () => {
    mockApi.mockResolvedValue(thirdStreetState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('ms-play-1x')).toBeInTheDocument());
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });

  it('shows HintTooltip when hint is enabled in street phase', async () => {
    localStorage.setItem('hint_enabled_mississippistud', 'true');
    mockApi.mockResolvedValue(thirdStreetState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('hint-tooltip')).toBeInTheDocument());
  });

  it('shows view action log button in END phase', async () => {
    mockApi.mockResolvedValue(endPhaseWin);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());
    expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
  });

  it('renders the CLI toggle', async () => {
    mockApi.mockResolvedValue(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'アンティ' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /CLI/i })).toBeInTheDocument();
  });
});

// --- keyboard shortcut execution (#4429) ---
// 1/2/3 are the raise multipliers and differ only by their third argument, so
// asserting that argument is the only thing that distinguishes them: a test that
// checked the command name alone would pass with all three wired to the same
// multiplier.
const kbdCases: [string, unknown[], MississippiStudResponse][] = [
  ['b', ['bet', 100], antePhaseState],
  ['1', ['play', undefined, 1], thirdStreetState],
  ['2', ['play', undefined, 2], thirdStreetState],
  ['3', ['play', undefined, 3], thirdStreetState],
  ['f', ['fold'], thirdStreetState],
  ['r', ['reset'], endPhaseWin],
];

describe('MississippiStudPage keyboard shortcuts', () => {
  it.each(kbdCases)('pressing %s dispatches %j', async (key, expected, state) => {
    mockApi.mockResolvedValue(state);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockApi.mockClear();
    mockApi.mockResolvedValue(state);
    fireEvent.keyDown(document, { key });
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith(...expected));
  });

  // The street keys stay live across all three streets, not just the third.
  it('accepts a street raise on fourth street too', async () => {
    mockApi.mockResolvedValue(fourthStreetState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockApi.mockClear();
    mockApi.mockResolvedValue(fourthStreetState);
    fireEvent.keyDown(document, { key: '3' });
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('play', undefined, 3));
  });

  it('ignores a key whose phase gate is closed', async () => {
    // Folding is a street decision; there is nothing to fold before the ante.
    mockApi.mockResolvedValue(antePhaseState);
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockApi.mockClear();
    fireEvent.keyDown(document, { key: 'f' });
    await flushPendingDispatch();
    expect(mockApi).not.toHaveBeenCalled();
  });

  // #5591: 「役はフラッシュ、配当800」とは分かっても、その配当が**どの倍率から
  // 来たのか**を説明していなかった。サーバは既に送っていたのに読んでいなかった。
  describe('payout multiplier', () => {
    it('shows the odds next to the hand name', async () => {
      mockApi.mockResolvedValue({ ...endPhaseWin, payoutMultiplier: 8 });
      renderWithProviders(<MississippiStudPage />);
      const odds = await screen.findByTestId('ms-payout-multiplier');
      expect(odds).toHaveTextContent('8');
    });

    // **プッシュ (-1) とロス (0) は倍率ではない** (受け入れ条件3)。
    it.each([
      ['push', -1],
      ['loss', 0],
    ])('says nothing on a %s', async (_name, multiplier) => {
      mockApi.mockResolvedValue({ ...endPhaseWin, payoutMultiplier: multiplier });
      renderWithProviders(<MississippiStudPage />);
      await waitFor(() => expect(mockApi).toHaveBeenCalled());
      expect(screen.queryByTestId('ms-payout-multiplier')).not.toBeInTheDocument();
    });

    it('stays hidden before the hand is settled', async () => {
      mockApi.mockResolvedValue({ ...antePhaseState, payoutMultiplier: 8 });
      renderWithProviders(<MississippiStudPage />);
      await waitFor(() => expect(mockApi).toHaveBeenCalled());
      expect(screen.queryByTestId('ms-payout-multiplier')).not.toBeInTheDocument();
    });
  });
});

it('keeps the CLI hint setting when returning to GUI', async () => {
  localStorage.removeItem('cli-mode-mississippistud');
  try {
    renderWithProviders(<MississippiStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'CLIモードに切り替え' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    fireEvent.click(screen.getByText('設定'));
    const hint = screen.getByRole('checkbox', { name: 'ヒント表示' });
    const initial = (hint as HTMLInputElement).checked;
    fireEvent.click(hint);
    expect(hint).toHaveProperty('checked', !initial);
    fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
    expect(screen.getByRole('checkbox', { name: 'ヒント表示' })).toHaveProperty('checked', !initial);
  } finally {
    localStorage.removeItem('cli-mode-mississippistud');
  }
});
