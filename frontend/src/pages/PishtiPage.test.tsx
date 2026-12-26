import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pishtiApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, PishtiPlayer, PishtiResponse } from '../types/card';
import { PishtiPage } from './PishtiPage';

vi.mock('../api/gameApi', () => ({
  pishtiApi: { exec: vi.fn() },
  actionLogApi: { pishti: vi.fn() },
}));

const mockExec = vi.mocked(pishtiApi.exec);

const card = (design: Card['design'], value: number): Card => ({ design, value });

function makePlayer(overrides: Partial<PishtiPlayer> = {}): PishtiPlayer {
  return {
    id: 1,
    isHuman: false,
    cardCount: 4,
    cards: [],
    capturedCount: 0,
    pistiBonus: 0,
    cardPoints: 0,
    mostCapturedPoints: 0,
    provisionalScore: 0,
    finalScore: 0,
    ...overrides,
  };
}

function makeState(overrides: Partial<PishtiResponse> = {}): PishtiResponse {
  return {
    players: [
      makePlayer({
        id: 0,
        isHuman: true,
        cards: [card('SPADE', 5), card('HEART', 11), card('DIAMOND', 1), card('CLOVER', 9)],
      }),
      makePlayer({ id: 1 }),
      makePlayer({ id: 2 }),
      makePlayer({ id: 3 }),
    ],
    currentTurn: 0,
    pile: [card('CLOVER', 7)],
    pileTop: card('CLOVER', 7),
    pileCount: 1,
    lastCaptureIdx: -1,
    gameEndFlag: false,
    phase: 'play',
    remainingDeck: 36,
    winners: [],
    finalScores: [],
    config: { playerCnt: 4, cpuDifficulty: 1 },
    message: '',
    ...overrides,
  };
}

const playState = makeState();
const emptyPileState = makeState({ pile: [], pileTop: null, pileCount: 0 });
const gameEndState = makeState({
  phase: 'gameEnd',
  gameEndFlag: true,
  currentTurn: -1,
  winners: [0],
  finalScores: [11, 7, 4, 8],
  players: [
    makePlayer({ id: 0, isHuman: true, cardCount: 0, cards: [], capturedCount: 28, pistiBonus: 10, finalScore: 11 }),
    makePlayer({ id: 1, cardCount: 0, finalScore: 7 }),
    makePlayer({ id: 2, cardCount: 0, finalScore: 4 }),
    makePlayer({ id: 3, cardCount: 0, finalScore: 8 }),
  ],
});

beforeEach(() => {
  // Clear persisted CLI-mode state so an earlier CLI-toggle test does not leave the
  // terminal enabled and hide the hand in later tests.
  localStorage.clear();
  mockExec.mockReset();
  mockExec.mockResolvedValue(playState);
});

describe('PishtiPage', () => {
  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<PishtiPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows the remaining stock', async () => {
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByText(/山札: 36枚/)).toBeInTheDocument());
  });

  it('renders the players list with captured counts', async () => {
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByText('プレイヤー')).toBeInTheDocument());
    expect(screen.getAllByText(/捕獲 0枚/).length).toBe(4);
    expect(screen.getAllByText('残り手札 4枚')).toHaveLength(4);
    expect(screen.getByTestId('pishti-player-grid')).toHaveClass('grid');
    expect(screen.getByTestId('pishti-player-grid').querySelector(':scope > span')).toHaveTextContent('プレイヤー');
    expect(screen.getByTestId('pishti-player-grid')).toHaveTextContent('状況');
    expect(screen.getByTestId('pishti-breakdown-headers')).toHaveTextContent('カード点 / Pişti賞 / 最多捕獲');
    expect(screen.getAllByTestId(/pishti-breakdown-\d/)).toHaveLength(4);
    expect(screen.getByTestId('pishti-breakdown-0')).toHaveTextContent('0 / 0 / 0');
  });

  it('shows zero remaining cards for every player after the game ends', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getAllByText('残り手札 0枚')).toHaveLength(4));
  });

  it('renders the human hand cards', async () => {
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
    expect(screen.getByTestId('hand-card-3')).toBeInTheDocument();
  });

  it('names each hand card in its aria-label and announces the turn', async () => {
    renderWithProviders(<PishtiPage />);
    // hand[0] is ♠5 → "♠ 5 を出す".
    expect(await screen.findByRole('button', { name: '♠ 5 を出す' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♦ A を出す' })).toBeInTheDocument();
    // The turn notice is a live region so turn arrival is announced.
    expect(screen.getByTestId('pishti-turn-notice')).toHaveAttribute('role', 'status');
  });

  it('plays a hand card on the human turn', async () => {
    renderWithProviders(<PishtiPage />);
    const cardBtn = await screen.findByTestId('hand-card-1');
    mockExec.mockClear();
    fireEvent.click(cardBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { handIndex: 1 }));
  });

  it('celebrates a Pişti when the bonus total rises (+10)', async () => {
    renderWithProviders(<PishtiPage />);
    const cardBtn = await screen.findByTestId('hand-card-1');
    expect(screen.queryByTestId('pishti-celebration')).not.toBeInTheDocument();
    // The play resolves a state where the human just scored a +10 Pişti.
    mockExec.mockResolvedValueOnce(
      makeState({ players: [makePlayer({ id: 0, isHuman: true, pistiBonus: 10 }), ...playState.players.slice(1)] }),
    );
    fireEvent.click(cardBtn);
    const badge = await screen.findByTestId('pishti-celebration');
    expect(badge).toHaveTextContent('+10');
  });

  it('marks a Jack Pişti as +20', async () => {
    renderWithProviders(<PishtiPage />);
    const cardBtn = await screen.findByTestId('hand-card-1');
    expect(screen.queryByTestId('pishti-celebration')).not.toBeInTheDocument();
    mockExec.mockResolvedValueOnce(
      makeState({ players: [makePlayer({ id: 0, isHuman: true, pistiBonus: 20 }), ...playState.players.slice(1)] }),
    );
    fireEvent.click(cardBtn);
    const badge = await screen.findByTestId('pishti-celebration');
    expect(badge).toHaveTextContent('+20');
  });

  it('does not fake a +20 Jack when two players each score +10 in one response', async () => {
    renderWithProviders(<PishtiPage />);
    const cardBtn = await screen.findByTestId('hand-card-1');
    // Human +10 and a CPU +10 land in the same response → aggregate 20, but neither is a Jack.
    mockExec.mockResolvedValueOnce(
      makeState({
        players: [
          makePlayer({ id: 0, isHuman: true, pistiBonus: 10 }),
          makePlayer({ id: 1, pistiBonus: 10 }),
          makePlayer({ id: 2 }),
          makePlayer({ id: 3 }),
        ],
      }),
    );
    fireEvent.click(cardBtn);
    const badge = await screen.findByTestId('pishti-celebration');
    expect(badge).toHaveTextContent('+10');
    expect(badge).not.toHaveTextContent('+20');
  });

  it('clears the celebration badge when a new game resets the bonuses', async () => {
    renderWithProviders(<PishtiPage />);
    const cardBtn = await screen.findByTestId('hand-card-1');
    mockExec.mockResolvedValueOnce(
      makeState({ players: [makePlayer({ id: 0, isHuman: true, pistiBonus: 10 }), ...playState.players.slice(1)] }),
    );
    fireEvent.click(cardBtn);
    await screen.findByTestId('pishti-celebration');
    // A reset (via settings change) resolves a fresh game with bonuses back to 0.
    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    await waitFor(() => expect(screen.queryByTestId('pishti-celebration')).not.toBeInTheDocument());
  });

  it('shows the empty-pile label when the pile is empty', async () => {
    mockExec.mockResolvedValue(emptyPileState);
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByText('場札なし')).toBeInTheDocument());
  });

  it('announces the changed pile and capture once in a polite live region', async () => {
    renderWithProviders(<PishtiPage />);
    const announcement = await screen.findByTestId('pishti-pile-announcement');
    expect(announcement).toHaveAttribute('aria-live', 'polite');
    expect(announcement).toBeEmptyDOMElement();

    mockExec.mockResolvedValueOnce(makeState({ pile: [], pileTop: null, pileCount: 0 }));
    fireEvent.click(await screen.findByTestId('hand-card-0'));
    await waitFor(() => expect(announcement).toHaveTextContent('場札更新。トップは場札なし、0枚。場札が取られました'));
  });

  it('announces a changed provisional score but not the initial scores', async () => {
    mockExec.mockResolvedValueOnce(playState).mockResolvedValueOnce(
      makeState({
        players: [
          makePlayer({ id: 0, isHuman: true, provisionalScore: 3 }),
          makePlayer({ id: 1 }),
          makePlayer({ id: 2 }),
          makePlayer({ id: 3 }),
        ],
      }),
    );
    renderWithProviders(<PishtiPage />);
    const announcement = await screen.findByTestId('pishti-score-announcement');
    expect(announcement).toBeEmptyDOMElement();

    fireEvent.click(screen.getByTestId('hand-card-0'));
    await waitFor(() => expect(announcement).toHaveTextContent('あなたの暫定得点は3点です'));
  });

  it('announces a later capture after a reset request fails', async () => {
    mockExec
      .mockResolvedValueOnce(playState)
      .mockRejectedValueOnce(new Error('reset failed'))
      .mockResolvedValueOnce(
        makeState({
          players: [makePlayer({ id: 0, isHuman: true, provisionalScore: 3 }), ...playState.players.slice(1)],
        }),
      );
    renderWithProviders(<PishtiPage />);
    const announcement = await screen.findByTestId('pishti-score-announcement');

    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('hand-card-0'));

    await waitFor(() => expect(announcement).toHaveTextContent('あなたの暫定得点は3点です'));
  });

  it('announces only players whose provisional scores changed', async () => {
    mockExec.mockResolvedValueOnce(playState).mockResolvedValueOnce(
      makeState({
        players: [
          makePlayer({ id: 0, isHuman: true }),
          makePlayer({ id: 1, provisionalScore: 4 }),
          ...playState.players.slice(2),
        ],
      }),
    );
    renderWithProviders(<PishtiPage />);
    const announcement = await screen.findByTestId('pishti-score-announcement');

    fireEvent.click(await screen.findByTestId('hand-card-0'));

    await waitFor(() => expect(announcement).toHaveTextContent('CPU 1の暫定得点は4点です'));
    expect(announcement).not.toHaveTextContent('あなたの暫定得点');
  });

  it('does not announce scores when settings reset the game', async () => {
    mockExec
      .mockResolvedValueOnce(
        makeState({
          players: [makePlayer({ id: 0, isHuman: true, provisionalScore: 12 }), ...playState.players.slice(1)],
        }),
      )
      .mockResolvedValueOnce(playState);
    renderWithProviders(<PishtiPage />);
    const announcement = await screen.findByTestId('pishti-score-announcement');
    expect(announcement).toBeEmptyDOMElement();

    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', { config: { cpuDifficulty: 2, playerCnt: 4 } }));
    expect(announcement).toBeEmptyDOMElement();
  });

  it('does not announce a capture when reset replaces a six-card pile with four cards', async () => {
    mockExec.mockResolvedValue(makeState({ pile: Array.from({ length: 6 }, () => card('HEART', 2)), pileCount: 6 }));
    renderWithProviders(<PishtiPage />);
    const announcement = await screen.findByTestId('pishti-pile-announcement');

    mockExec.mockResolvedValueOnce(
      makeState({ pile: Array.from({ length: 4 }, () => card('SPADE', 3)), pileTop: card('SPADE', 3), pileCount: 4 }),
    );
    fireEvent.change(await screen.findByLabelText('CPU難易度'), { target: { value: '2' } });

    await waitFor(() => expect(announcement).toHaveTextContent('4枚'));
    expect(announcement).not.toHaveTextContent('場札が取られました');
  });

  it('announces a capture when a three-card pile becomes empty', async () => {
    mockExec.mockResolvedValue(makeState({ pile: Array.from({ length: 3 }, () => card('HEART', 2)), pileCount: 3 }));
    renderWithProviders(<PishtiPage />);
    const announcement = await screen.findByTestId('pishti-pile-announcement');

    mockExec.mockResolvedValueOnce(emptyPileState);
    fireEvent.click(await screen.findByTestId('hand-card-0'));

    await waitFor(() => expect(announcement).toHaveTextContent('場札が取られました'));
  });

  it('does not dispatch play when it is not the human turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentTurn: 2 }));
    renderWithProviders(<PishtiPage />);
    const cardBtn = await screen.findByTestId('hand-card-0');
    mockExec.mockClear();
    fireEvent.click(cardBtn);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('shows the win message and a next-game button when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByText('あなたの勝利です！')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '次のゲームへ' })).toBeInTheDocument();
  });

  it('dispatches next when next-game is clicked', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PishtiPage />);
    const btn = await screen.findByRole('button', { name: '次のゲームへ' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('shows final scores on game end', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByText(/11点/)).toBeInTheDocument());
  });

  it('changes CPU difficulty via the settings panel and resets', async () => {
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByText('プレイヤー')).toBeInTheDocument());
    mockExec.mockClear();
    const select = screen.getByLabelText('CPU難易度');
    fireEvent.change(select, { target: { value: '2' } });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', { config: { cpuDifficulty: 2, playerCnt: 4 } }));
  });

  it('changes player count via the settings panel and resets', async () => {
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByText('プレイヤー')).toBeInTheDocument());
    mockExec.mockClear();
    const select = screen.getByLabelText('プレイヤー数');
    fireEvent.change(select, { target: { value: '2' } });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', { config: { cpuDifficulty: 1, playerCnt: 2 } }));
  });

  it('preserves settings across CLI resets and returns them to the GUI', async () => {
    localStorage.clear();
    try {
      renderWithProviders(<PishtiPage />);
      fireEvent.change(await screen.findByLabelText('CPU難易度'), { target: { value: '2' } });
      fireEvent.change(screen.getByLabelText('プレイヤー数'), { target: { value: '2' } });
      fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
      const input = await screen.findByRole('textbox');
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
      await waitFor(() =>
        expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2, playerCnt: 2 } }),
      );
      fireEvent.change(input, { target: { value: 'sd 0' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
      await waitFor(() =>
        expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 0, playerCnt: 2 } }),
      );
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
      await waitFor(() =>
        expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 0, playerCnt: 2 } }),
      );
      fireEvent.click(screen.getByRole('button', { name: /GUI/i }));
      expect(await screen.findByLabelText('CPU難易度')).toHaveValue('0');
      expect(screen.getByLabelText('プレイヤー数')).toHaveValue('2');
    } finally {
      localStorage.clear();
    }
  });

  it('toggles the CLI terminal', async () => {
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByText('プレイヤー')).toBeInTheDocument());
    const toggle = screen.getByRole('button', { name: /CLI/i });
    fireEvent.click(toggle);
    await waitFor(() => expect(screen.getByRole('textbox')).toBeInTheDocument());
  });

  it('highlights capturing hand cards: Jack in accent, pile-top match in success', async () => {
    // Pile top is rank 5, so the SPADE 5 (index 0) captures (success); HEART J (index 1)
    // always captures (accent); DIAMOND A (2) and CLOVER 9 (3) do not.
    mockExec.mockResolvedValue(makeState({ pile: [card('CLOVER', 5)], pileTop: card('CLOVER', 5) }));
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
    expect(screen.getByTestId('hand-card-0').className).toContain('ring-ds-success');
    expect(screen.getByTestId('hand-card-1').className).toContain('ring-ds-accent');
    expect(screen.getByTestId('hand-card-2').className).not.toContain('ring-ds-');
    expect(screen.getByTestId('hand-card-3').className).not.toContain('ring-ds-');
  });

  it('highlights only the Jack when the pile is empty', async () => {
    mockExec.mockResolvedValue(makeState({ pile: [], pileTop: null, pileCount: 0 }));
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-1')).toBeInTheDocument());
    expect(screen.getByTestId('hand-card-1').className).toContain('ring-ds-accent');
    expect(screen.getByTestId('hand-card-0').className).not.toContain('ring-ds-');
  });

  it('does not highlight capturing cards on a CPU turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentTurn: 1, pile: [card('CLOVER', 5)], pileTop: card('CLOVER', 5) }));
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-1')).toBeInTheDocument());
    expect(screen.getByTestId('hand-card-1').className).not.toContain('ring-ds-');
    expect(screen.getByTestId('hand-card-0').className).not.toContain('ring-ds-');
  });

  // **点はサーバが数える (#6468)。**画面が `capturedCount` と `pistiBonus` から
  // 組み直していた頃は、実際の得点源 (A / J / ♣2 / ♦10) が終局まで見えなかった。
  // ここで見るのは「渡された値をそのまま出す」こと ── **クライアントでは導出
  // できない値**を与えるので、計算に戻した実装はここで落ちる。
  it('renders the provisional score the server sent without repeating its breakdown', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          // 捕獲 10 枚 / ピシュティ 10 点だが、サーバの答えは 26 点。
          // 枚数とボーナスだけからは絶対に出ない数字。
          makePlayer({
            id: 0,
            isHuman: true,
            capturedCount: 10,
            pistiBonus: 10,
            provisionalScore: 26,
            cardPoints: 13,
            mostCapturedPoints: 3,
          }),
          makePlayer({ id: 1, capturedCount: 4, provisionalScore: 4, cardPoints: 4 }),
          makePlayer({ id: 2, capturedCount: 0, provisionalScore: 0 }),
          makePlayer({ id: 3, capturedCount: 0, provisionalScore: 0 }),
        ],
      }),
    );
    renderWithProviders(<PishtiPage />);
    const humanReadout = await screen.findByTestId('pishti-provisional-0');
    expect(humanReadout).toHaveTextContent('暫定 26点');
    expect(screen.getByTestId('pishti-breakdown-headers')).toHaveTextContent('カード点 / Pişti賞 / 最多捕獲');
    expect(screen.getByTestId('pishti-breakdown-0')).toHaveTextContent('13 / 10 / 3');
    // 枚数とボーナスから組み直すと 13 点になる。その数字が出ていないこと。
    expect(humanReadout).not.toHaveTextContent('暫定 13点');
    // 何も捕っていない席でも渡された値を出す。
    expect(screen.getByTestId('pishti-provisional-1')).toHaveTextContent('暫定 4点');
    expect(screen.getByTestId('pishti-breakdown-1')).toHaveTextContent('4 / 0 / 0');
    // The disclosure note is shown during play.
    expect(screen.getByTestId('pishti-provisional-note')).toBeInTheDocument();
  });

  it('gives the provisional captured-count leader star a localized accessible name', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          makePlayer({ id: 0, isHuman: true, capturedCount: 8, provisionalScore: 10 }),
          makePlayer({ id: 1, capturedCount: 4 }),
          makePlayer({ id: 2, capturedCount: 2 }),
          makePlayer({ id: 3, capturedCount: 0 }),
        ],
      }),
    );
    renderWithProviders(<PishtiPage />);
    expect(await screen.findByRole('img', { name: '暫定の最多捕獲者' })).toHaveTextContent('★');
  });

  // 最多捕獲が同数なら誰にも星は付かない。**点そのものはサーバの値**なので、
  // ここで見るのは星印の側 (枚数から出す唯一の表示)。
  it('marks nobody as the leader when the captured-count leader is tied', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          makePlayer({ id: 0, isHuman: true, capturedCount: 8, pistiBonus: 10, provisionalScore: 10 }),
          makePlayer({ id: 1, capturedCount: 8, pistiBonus: 0, provisionalScore: 0 }),
          makePlayer({ id: 2, capturedCount: 2, provisionalScore: 0 }),
          makePlayer({ id: 3, capturedCount: 0, provisionalScore: 0 }),
        ],
      }),
    );
    renderWithProviders(<PishtiPage />);
    const humanReadout = await screen.findByTestId('pishti-provisional-0');
    expect(humanReadout).toHaveTextContent('暫定 10点');
    expect(humanReadout).not.toHaveTextContent('★');
    expect(screen.getByTestId('pishti-provisional-1')).not.toHaveTextContent('★');
    expect(screen.queryByRole('img', { name: '暫定の最多捕獲者' })).not.toBeInTheDocument();
  });

  it('hides the provisional readout and shows the final score on game end', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PishtiPage />);
    await waitFor(() => expect(screen.getByText(/11点/)).toBeInTheDocument());
    expect(screen.queryByTestId('pishti-provisional-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pishti-provisional-note')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: '暫定の最多捕獲者' })).not.toBeInTheDocument();
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the settings panel', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(playState);
    renderWithProviders(<PishtiPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });
});
