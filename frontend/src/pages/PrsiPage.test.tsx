import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, prsiApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { PrsiResponse } from '../types/card';
import { PrsiPage } from './PrsiPage';

vi.mock('../api/gameApi', () => ({
  prsiApi: { exec: vi.fn() },
  actionLogApi: { prsi: vi.fn() },
}));

const mockPlaySound = vi.fn();
const mockSoundValue = {
  playSound: mockPlaySound,
  muted: false,
  toggleMute: vi.fn(),
  claimExecSound: vi.fn(),
  consumeExecClaim: () => false,
};
vi.mock('../providers/SoundProvider', () => ({
  SoundProvider: ({ children }: { children: React.ReactNode }) => children,
  useSound: () => mockSoundValue,
  // AnimatedCard AND the central taps (useGameApi / GamePageShell / ErrorAlert)
  // consume useOptionalSound; route it to the same spy and assert on specific
  // sound names so per-card deal sounds don't interfere.
  useOptionalSound: () => mockSoundValue,
}));

const mockExec = vi.mocked(prsiApi.exec);

const playPhaseState: PrsiResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 2,
      cards: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 11 },
      ],
    },
    { id: 1, isHuman: false, cardCount: 5, cards: [] },
    { id: 2, isHuman: false, cardCount: 5, cards: [] },
    { id: 3, isHuman: false, cardCount: 5, cards: [] },
  ],
  phase: 0,
  currentPlayerIdx: 0,
  validPlays: [1],
  discardTop: { design: 'HEART', value: 7 },
  drawPileCount: 30,
  discardPileCount: 3,
  penaltyDrawCount: 0,
  pendingSkips: 0,
  gameEndFlag: false,
  winnerIdx: -1,
  message: '',
  config: { cpuDifficulty: 1 },
};

const gameEndState: PrsiResponse = {
  ...playPhaseState,
  phase: 1,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};

const gameEndByFlagState: PrsiResponse = {
  ...playPhaseState,
  phase: 0,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};

const cpuTurnState: PrsiResponse = {
  ...playPhaseState,
  currentPlayerIdx: 1,
};

const penaltyState: PrsiResponse = {
  ...playPhaseState,
  penaltyDrawCount: 2,
  validPlays: [0],
};

const noDiscardState: PrsiResponse = {
  ...playPhaseState,
  discardTop: null,
};

beforeEach(() => {
  mockExec.mockResolvedValue(playPhaseState);
  mockPlaySound.mockReset();
});

describe('PrsiPage', () => {
  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<PrsiPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 1 }));
  });

  it('renders play phase with human cards', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
      expect(screen.getByAltText('♥ J')).toBeInTheDocument();
    });
  });

  it('follows server legal indices when highlighting cards', async () => {
    // The server marks ♥J playable and ♠A illegal.
    renderWithProviders(<PrsiPage />);
    // aria-label には合法/非合法が入るようになったので (#5684)、カード名で引く。
    const legal = (await screen.findByAltText('♥ J')).closest('button') as HTMLButtonElement;
    const illegal = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    expect(legal).toHaveAttribute('data-legal', 'true');
    expect(legal.className).toContain('ring-ds-success');
    expect(illegal).toHaveAttribute('data-legal', 'false');
    expect(illegal.className).toContain('opacity-50');
    expect(illegal).toHaveAttribute('title', 'このカードは出せません（スート・数字のいずれも不一致）');
  });

  it('uses server legality when it contradicts the former client rule', async () => {
    // With a ♥7 on top, the former mirror rejected ♠A and allowed ♥J. Server says the reverse.
    mockExec.mockResolvedValue({ ...playPhaseState, validPlays: [0] });
    renderWithProviders(<PrsiPage />);
    const serverLegal = (await screen.findByAltText('♠ A')).closest('button') as HTMLButtonElement;
    const formerRuleLegal = screen.getByAltText('♥ J').closest('button') as HTMLButtonElement;
    expect(serverLegal).toHaveAttribute('data-legal', 'true');
    expect(serverLegal).toHaveAttribute('aria-label', expect.stringContaining('出せます'));
    expect(formerRuleLegal).toHaveAttribute('data-legal', 'false');
    expect(formerRuleLegal).toHaveAttribute('aria-label', expect.stringContaining('出せません'));
  });

  it('does not mark card legality on a CPU turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<PrsiPage />);
    const card = await screen.findByLabelText('♥ J');
    expect(card).not.toHaveAttribute('data-legal');
    expect(screen.getByAltText('♠ A').closest('button')).not.toHaveAttribute('data-legal');
  });

  it('renders play and draw buttons when human turn', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '引く' })).toBeInTheDocument();
    });
  });

  it('marks play unavailable when not 1 legal card is selected', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toHaveAttribute('aria-disabled', 'true'));
  });

  it('does not send an illegal selected card by button or keyboard confirmation', async () => {
    renderWithProviders(<PrsiPage />);
    const illegalCard = await screen.findByAltText('♠ A');
    fireEvent.click(illegalCard.closest('button') as HTMLButtonElement);
    const playButton = screen.getByRole('button', { name: '出す' });
    expect(playButton).toHaveAttribute('aria-disabled', 'true');

    mockExec.mockClear();
    fireEvent.click(playButton);
    fireEvent.keyDown(document.body, { key: 'Enter' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('calls play command when play button is clicked', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♥ J').closest('button') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: '出す' })).toHaveAttribute('aria-disabled', 'false');
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 1));
  });

  it('calls draw command when draw button is clicked', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '引く' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '引く' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('draw'));
  });

  it('does not show play/draw buttons when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByText('捨て札')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '引く' })).not.toBeInTheDocument();
  });

  // #5684: 合法/非合法は緑リングと不透明度、そして title でしか区別されていな
  // かった。**title はスクリーンリーダーで安定して読まれる保証がなく、data-legal
  // はアクセシビリティツリーに出ない。**CUI は「出せる札」を本文で出している。
  it('says in the aria-label whether a card can be played', async () => {
    renderWithProviders(<PrsiPage />);

    // 捨て札は ♥7。♠A は不一致で出せない。
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    const illegal = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    expect(illegal.getAttribute('aria-label')).toContain('出せません');
  });

  it('says a legal card is playable', async () => {
    renderWithProviders(<PrsiPage />);

    // ♥J は捨て札 ♥7 とスートが一致するので出せる。
    await waitFor(() => expect(screen.getByAltText('♥ J')).toBeInTheDocument());
    const legal = screen.getByAltText('♥ J').closest('button') as HTMLButtonElement;
    expect(legal.getAttribute('aria-label')).toContain('出せます');
    expect(legal.getAttribute('aria-label')).not.toContain('出せません');
  });

  // **7ペナルティ中は理由が変わる。**「スートが違うから」ではなく「7しか出せない」。
  it('explains the seven penalty in the aria-label', async () => {
    mockExec.mockResolvedValue(penaltyState);
    renderWithProviders(<PrsiPage />);

    await waitFor(() => expect(screen.getByAltText('♥ J')).toBeInTheDocument());
    // ♥J はスート一致でも、ペナルティ中は 7 以外を出せない。
    const underPenalty = screen.getByAltText('♥ J').closest('button') as HTMLButtonElement;
    expect(underPenalty.getAttribute('aria-label')).toContain('7');
  });

  // 見た目は変えない (受け入れ条件3)。
  it('keeps the ring and dimming unchanged', async () => {
    renderWithProviders(<PrsiPage />);

    await waitFor(() => expect(screen.getByAltText('♥ J')).toBeInTheDocument());
    expect(screen.getByAltText('♥ J').closest('button')?.className).toContain('ring-ds-success');
    expect(screen.getByAltText('♠ A').closest('button')?.className).toContain('opacity-50');
  });

  it('shows the penalty indicator when penaltyDrawCount > 0', async () => {
    mockExec.mockResolvedValue(penaltyState);
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByTestId('penalty-indicator')).toBeInTheDocument());
  });

  // **累積ペナルティは +2 / +4 / +6 と育つ。**隣の skip-indicator は
  // `role="status"` を持つのにこちらだけ抜けていて、増えたことが音声に
  // 届かなかった (#6480)。
  it('announces the penalty as a live region', async () => {
    mockExec.mockResolvedValue(penaltyState);
    renderWithProviders(<PrsiPage />);

    const badge = await screen.findByTestId('penalty-indicator');
    expect(badge).toHaveAttribute('role', 'status');
    expect(badge).toHaveTextContent('2');
  });

  // 積み増した局面でも同じ領域が現在の枚数を持つ。**数字だけを見て role を
  // 見ない**と、読み上げの無い実装が通る。
  it('announces the grown penalty too', async () => {
    mockExec.mockResolvedValue({ ...penaltyState, penaltyDrawCount: 6 });
    renderWithProviders(<PrsiPage />);

    const badge = await screen.findByTestId('penalty-indicator');
    expect(badge).toHaveAttribute('role', 'status');
    expect(badge).toHaveTextContent('6');
  });

  // **隣の skip-indicator と見た目を揃えたまま。**片方だけ装飾が変わると、
  // 同じ重みの情報が違うものに見える (受け入れ条件 3)。
  it('keeps the penalty badge styled like the skip badge', async () => {
    mockExec.mockResolvedValue({ ...penaltyState, pendingSkips: 1 });
    renderWithProviders(<PrsiPage />);

    const penalty = await screen.findByTestId('penalty-indicator');
    const skip = screen.getByTestId('skip-indicator');
    expect(penalty.className).toBe(skip.className);
    expect(skip).toHaveAttribute('role', 'status');
  });

  it('does not show the penalty indicator when penaltyDrawCount is 0', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByText('捨て札')).toBeInTheDocument());
    expect(screen.queryByTestId('penalty-indicator')).not.toBeInTheDocument();
  });

  // **スキップも重ねられる (#4772)。**7 の累積ペナルティは「+N」バッジと警告
  // バナーで目立たせているのに、pendingSkips は一度も読まれていなかった。
  it('shows the skip indicator when pendingSkips > 0', async () => {
    mockExec.mockResolvedValue({ ...playPhaseState, pendingSkips: 2 });
    renderWithProviders(<PrsiPage />);
    const banner = await screen.findByTestId('skip-indicator');
    expect(banner).toHaveTextContent('2');
    // **読み上げにも届かせる。**色だけの警告は SR に伝わらない。
    expect(banner).toHaveAttribute('role', 'status');
  });

  it('does not show the skip indicator when pendingSkips is 0', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByText('捨て札')).toBeInTheDocument());
    expect(screen.queryByTestId('skip-indicator')).not.toBeInTheDocument();
  });

  it('shows discard top card', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => {
      expect(screen.getByText('捨て札')).toBeInTheDocument();
      expect(screen.getByAltText('♥ 7')).toBeInTheDocument();
    });
  });

  it('shows the discard count even when the pile has no top card', async () => {
    mockExec.mockResolvedValue({ ...noDiscardState, discardPileCount: 0 });
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    expect(screen.getByTestId('prsi-discard-count')).toHaveTextContent('捨て札: 0枚');
    expect(screen.queryByAltText('♥ 7')).not.toBeInTheDocument();
  });

  it('shows CPU player areas', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => {
      expect(screen.getByText(/CPU 1.*5枚/)).toBeInTheDocument();
      expect(screen.getByText(/CPU 2.*5枚/)).toBeInTheDocument();
      expect(screen.getByText(/CPU 3.*5枚/)).toBeInTheDocument();
    });
  });

  it('shows game end with action log button', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PrsiPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows game end via gameEndFlag with non-1 phase', async () => {
    mockExec.mockResolvedValue(gameEndByFlagState);
    renderWithProviders(<PrsiPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows error alert', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('card selection toggle via aria-pressed', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('reset button calls exec with confirm', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 1 }));
  });

  it('shows confirm dialog when reset button is clicked', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('settings panel changes cpuDifficulty', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByText('捨て札')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '2' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 2 }));
  });

  it('shows the discard pile count next to its top card', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByTestId('prsi-discard-count')).toHaveTextContent('捨て札: 3枚'));
    expect(screen.getByAltText('♥ 7')).toBeInTheDocument();
  });

  it('shows a singular card count when one discard remains in English', async () => {
    mockExec.mockResolvedValue({ ...playPhaseState, discardPileCount: 1 });
    await i18n.changeLanguage('en');
    try {
      renderWithProviders(<PrsiPage />);
      expect(await screen.findByTestId('prsi-discard-count')).toHaveTextContent('Discard pile: 1 card');
    } finally {
      await i18n.changeLanguage('ja');
    }
  });

  it('draw pile info displayed', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByText('山札: 30枚')).toBeInTheDocument());
  });

  it('renders the clickable stock pile with the remaining count', async () => {
    renderWithProviders(<PrsiPage />);
    const stock = await screen.findByTestId('prsi-stock');
    expect(stock).toHaveTextContent('30');
    expect(stock).toHaveAccessibleName('山札から1枚ドロー（残り30枚）');
    expect(stock).not.toHaveAttribute('aria-describedby');
    expect(stock).not.toBeDisabled();
  });

  it('allows drawing from a recycled discard pile when the stock is empty', async () => {
    mockExec.mockResolvedValue({ ...playPhaseState, drawPileCount: 0, discardPileCount: 3 });
    renderWithProviders(<PrsiPage />);

    const stock = await screen.findByTestId('prsi-stock');
    expect(stock).not.toBeDisabled();
    expect(stock).toHaveAccessibleName('山札から1枚ドロー（残り0枚）');
    expect(screen.queryByTestId('prsi-stock-empty')).not.toBeInTheDocument();
  });

  it('offers pass when neither pile has a card to draw', async () => {
    mockExec.mockResolvedValue({ ...playPhaseState, drawPileCount: 0, discardPileCount: 1, penaltyDrawCount: 2 });
    renderWithProviders(<PrsiPage />);

    const stock = await screen.findByTestId('prsi-stock');
    expect(stock).not.toBeDisabled();
    expect(stock).toHaveAccessibleName('パス');
    expect(screen.getByText('パス')).toBeVisible();
    expect(screen.getByTestId('prsi-stock-empty')).toHaveTextContent(
      '山札と捨て札から引ける札が無いため、押すとパスになります',
    );
    expect(stock).toHaveAccessibleDescription('山札と捨て札から引ける札が無いため、押すとパスになります');
    expect(screen.getByTestId('prsi-stock-penalty')).toHaveTextContent('+2');

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(stock);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('draw'));
  });

  it('drawing via a stock click dispatches the draw action on the human turn', async () => {
    renderWithProviders(<PrsiPage />);
    const stock = await screen.findByTestId('prsi-stock');

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(stock);

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('draw'));
  });

  it('disables the stock pile when it is not the human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<PrsiPage />);
    const stock = await screen.findByTestId('prsi-stock');
    expect(stock).toBeDisabled();
  });

  it('shows the penalty badge on the stock pile when penaltyDrawCount > 0', async () => {
    mockExec.mockResolvedValue(penaltyState);
    renderWithProviders(<PrsiPage />);
    const badge = await screen.findByTestId('prsi-stock-penalty');
    expect(badge).toHaveTextContent('+2');
  });

  it('phase indicator shows your turn when human play turn', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('あなたのターン'));
  });

  it('phase indicator shows waiting when cpu turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('待機中'));
  });

  it('pressing number key toggles card in play phase', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('Enter key triggers play in play phase', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.keyDown(document, { key: '2' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);

    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 1));
  });

  it('opens the action log during play and disables card shortcuts while open', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByText('棋譜を見る')).toBeInTheDocument());

    // Select a card before opening the log. Enter must not play that selection
    // while the log is open.
    fireEvent.keyDown(document, { key: '1' });
    expect(screen.getByRole('button', { name: /♠ A/ })).toHaveAttribute('aria-pressed', 'true');

    vi.mocked(actionLogApi.prsi).mockResolvedValueOnce({
      entries: [
        {
          turnNumber: 1,
          playerIdx: 0,
          actionType: 'play',
          detail: 'You played ♠7',
          detailCode: 'prsi.log.play',
          detailParams: { name: 'You', card: '♠7' },
          cards: [{ design: 'SPADE', value: 7 }],
        },
      ],
    });
    fireEvent.click(screen.getByText('棋譜を見る'));

    await waitFor(() => expect(actionLogApi.prsi).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('棋譜')).toBeInTheDocument();
    expect(screen.getByText(/♠7/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('棋譜を見る')).not.toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'Enter' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('renders tutorial button', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
  });

  it('renders accessible h1 heading', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
  });

  it('plays the card-place sound when a card is played', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♥ J').closest('button') as HTMLButtonElement);
    mockPlaySound.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));

    // The central tap plays after the exec resolves, so await it.
    await waitFor(() => expect(mockPlaySound).toHaveBeenCalledWith('cardPlace'));
  });

  it('plays the shuffle sound when a card is drawn', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '引く' })).toBeInTheDocument());

    mockPlaySound.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '引く' }));

    expect(mockPlaySound).toHaveBeenCalledWith('shuffle');
  });

  it('plays the shuffle sound when drawing via the stock pile', async () => {
    renderWithProviders(<PrsiPage />);
    const stock = await screen.findByTestId('prsi-stock');

    mockPlaySound.mockClear();
    fireEvent.click(stock);

    expect(mockPlaySound).toHaveBeenCalledWith('shuffle');
  });

  it('does not play the card-place sound when no single card is selected', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    // No card selected: keyboard Enter triggers play, which must stay silent.
    mockPlaySound.mockClear();
    fireEvent.keyDown(document, { key: 'Enter' });

    expect(mockPlaySound).not.toHaveBeenCalledWith('cardPlace');
  });

  it('plays the error buzz when an action fails', async () => {
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    mockPlaySound.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(mockPlaySound).toHaveBeenCalledWith('errorBuzz'));
  });

  // #7343: 残り1枚のプレイヤーが目立たない。
  describe('last-card badge', () => {
    it('shows the badge when a CPU player has 1 card', async () => {
      mockExec.mockResolvedValue({
        ...playPhaseState,
        players: [
          { id: 0, isHuman: true, cardCount: 3, cards: [] },
          { id: 1, isHuman: false, cardCount: 1, cards: [] }, // 残り1枚
          { id: 2, isHuman: false, cardCount: 5, cards: [] },
          { id: 3, isHuman: false, cardCount: 5, cards: [] },
        ],
      });
      renderWithProviders(<PrsiPage />);
      const badge = await screen.findByTestId('prsi-cpu-1-last-card-badge');
      // リテラル文字列で確認（i18n.T に依存しない）。
      expect(badge.textContent).toContain('残り1枚！');
      expect(badge).toHaveAttribute('role', 'status');
    });

    // 否定対照: 残り2枚では出ないこと。
    it('does not show the badge when a CPU player has 2 cards', async () => {
      mockExec.mockResolvedValue({
        ...playPhaseState,
        players: [
          { id: 0, isHuman: true, cardCount: 3, cards: [] },
          { id: 1, isHuman: false, cardCount: 2, cards: [] },
          { id: 2, isHuman: false, cardCount: 5, cards: [] },
          { id: 3, isHuman: false, cardCount: 5, cards: [] },
        ],
      });
      renderWithProviders(<PrsiPage />);
      await waitFor(() => expect(screen.getByText(/CPU 1.*2枚/)).toBeInTheDocument());
      expect(screen.queryByTestId('prsi-cpu-1-last-card-badge')).not.toBeInTheDocument();
    });

    // 人間が残り1枚でも出ること（受け入れ条件1）。
    it('shows the badge when the human player has 1 card', async () => {
      mockExec.mockResolvedValue({
        ...playPhaseState,
        players: [
          {
            id: 0,
            isHuman: true,
            cardCount: 1,
            cards: [{ design: 'SPADE', value: 1 }],
          },
          { id: 1, isHuman: false, cardCount: 5, cards: [] },
          { id: 2, isHuman: false, cardCount: 5, cards: [] },
          { id: 3, isHuman: false, cardCount: 5, cards: [] },
        ],
      });
      renderWithProviders(<PrsiPage />);
      const badge = await screen.findByTestId('prsi-human-last-card-badge');
      expect(badge.textContent).toContain('残り1枚！');
      expect(badge).toHaveAttribute('role', 'status');
    });

    // ゲーム終了後はバッジが出続けないこと。
    it('does not show the badge after game end', async () => {
      mockExec.mockResolvedValue({
        ...gameEndState,
        players: [
          { id: 0, isHuman: true, cardCount: 0, cards: [] },
          { id: 1, isHuman: false, cardCount: 1, cards: [] },
          { id: 2, isHuman: false, cardCount: 5, cards: [] },
          { id: 3, isHuman: false, cardCount: 5, cards: [] },
        ],
      });
      renderWithProviders(<PrsiPage />);
      await waitFor(() => expect(screen.getByText('Game end!')).toBeInTheDocument());
      expect(screen.queryByTestId('prsi-cpu-1-last-card-badge')).not.toBeInTheDocument();
    });
  });
});

describe('PrsiPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PrsiPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 1 });
    renderWithProviders(<PrsiPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});
