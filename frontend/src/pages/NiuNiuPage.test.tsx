import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { niuniuApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, NiuNiuHand, NiuNiuResponse } from '../types/card';
import { NiuNiuPage } from './NiuNiuPage';

vi.mock('../api/gameApi', () => ({
  niuniuApi: { exec: vi.fn() },
  actionLogApi: { niuniu: vi.fn() },
}));

const mockExec = vi.mocked(niuniuApi.exec);

const card = (design: CardDesign, value: number): Card => ({ design, value });

function hand(overrides?: Partial<NiuNiuHand>): NiuNiuHand {
  return {
    cards: [card('SPADE', 10), card('HEART', 10), card('CLOVER', 10), card('DIAMOND', 5), card('SPADE', 5)],
    bet: 100,
    comboIdx: [0, 1, 2],
    rank: 10,
    rankKey: 'niuniu',
    multiplier: 3,
    payout: 0,
    hidden: false,
    ...overrides,
  };
}

const hiddenHand = (bet = 20) =>
  hand({ hidden: true, cards: [null, null, null, null, null], rankKey: '', comboIdx: [], multiplier: 0, bet });

function makeState(overrides?: Partial<NiuNiuResponse>): NiuNiuResponse {
  return {
    seats: [
      { name: 'あなた', isCpu: false, hand: hand() },
      { name: 'CPU1', isCpu: true, hand: hiddenHand() },
      { name: 'CPU2', isCpu: true },
      { name: '親', isCpu: true },
    ],
    bankerHand: hiddenHand(0),
    bankerIdx: 3,
    chips: 900,
    drawPileCount: 32,
    maxMultiplier: 3,
    bankerRankKey: '',
    phase: 1,
    message: '',
    ...overrides,
  };
}

describe('NiuNiuPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls reset on initial render', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(mockExec.mock.calls[0]?.[0]).toBe('reset');
  });

  it.each([
    { payout: 10, celebrates: true },
    { payout: -10, celebrates: false },
    { payout: 0, celebrates: false },
  ])('celebrates only a positive human payout ($payout)', async ({ payout, celebrates }) => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 2,
        seats: makeState().seats.map((seat, i) => (i === 0 ? { ...seat, hand: hand({ payout }) } : seat)),
      }),
    );
    renderWithProviders(<NiuNiuPage />);
    if (celebrates) expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
    else {
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
    }
  });

  it('renders chips', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getByText(/チップ: 900/)).toBeInTheDocument());
  });

  it('explains how hands of the same rank are compared in the tutorial', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'チュートリアル' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '次へ' }));
    expect(await within(dialog).findByText(/残り2枚/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '次へ' }));
    await waitFor(() => expect(within(dialog).getByRole('status').textContent).toContain('格が同じなら'));
    expect(within(dialog).getByRole('status').textContent).toContain('最高ランク');
    expect(i18n.t('tutorial.compare', { ns: 'niuniu', lng: 'en' })).toContain('same rank');
  });

  it('shows the undealt shoe count', async () => {
    mockExec.mockResolvedValue(makeState({ drawPileCount: 32 }));
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getByText('山札の残り: 32')).toBeInTheDocument());
  });

  // The server withholds a hidden hand's cards; the page renders backs from
  // `hidden` rather than deciding for itself what may be seen.
  it('renders a hand the server marked hidden as backs', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getByLabelText('親の手は伏せられています')).toBeInTheDocument());
    expect(screen.getByLabelText('CPU1 の手は伏せられています')).toBeInTheDocument();
  });

  it('reveals a hand the server did not mark hidden', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getByLabelText(/あなた の手 牛牛/)).toBeInTheDocument());
  });

  it('shows the rank and the multiplier', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getByText('牛牛')).toBeInTheDocument());
    expect(screen.getByText('x3')).toBeInTheDocument();
  });

  it('omits the multiplier at even money', async () => {
    mockExec.mockResolvedValue(
      makeState({
        seats: [{ name: 'あなた', isCpu: false, hand: hand({ rank: 3, rankKey: 'n3', multiplier: 1 }) }],
        bankerHand: undefined,
      }),
    );
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getByText('牛3')).toBeInTheDocument());
    expect(screen.queryByText('x1')).not.toBeInTheDocument();
  });

  it('offers the bet buttons and dispatches the stake', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);
    const btn = await screen.findByRole('button', { name: '100' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 100));
  });

  // The cap is the WORST CASE, not the stake: a banker's Niu Niu takes three
  // times what you put down, so 50 chips cannot cover a stake of 50.
  it('disables a stake the stack cannot cover three times over', async () => {
    mockExec.mockResolvedValue(makeState({ chips: 50 }));
    renderWithProviders(<NiuNiuPage />);
    // 10 x 3 = 30 <= 50, so the minimum is playable.
    await waitFor(() => expect(screen.getByRole('button', { name: '10' })).toBeEnabled());
    // 50 x 3 = 150 > 50 -- a stake equal to the whole stack is NOT affordable.
    expect(screen.getByRole('button', { name: '50' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '500' })).toBeDisabled();
    expect(screen.getByText('所持チップが不足しています（最大3倍で150チップ必要）')).toBeInTheDocument();
    expect(screen.queryByText('所持チップが不足しています（最大3倍で30チップ必要）')).not.toBeInTheDocument();
  });

  it('shows the unaffordable stake reason in English', async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    try {
      mockExec.mockResolvedValue(makeState({ chips: 50 }));
      renderWithProviders(<NiuNiuPage />);
      expect(await screen.findByText('Not enough chips — up to 3x means 150 are needed')).toBeInTheDocument();
      expect(screen.queryByText('Not enough chips — up to 3x means 30 are needed')).not.toBeInTheDocument();
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  // The round settles at the bet, so the stake buttons go away entirely.
  it('hides the stake buttons once the round has settled', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2, bankerRankKey: 'niuniu' }));
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.queryByRole('button', { name: '100' })).not.toBeInTheDocument());
  });

  // The page renders the rank from the server's key, not from a display string
  // the server picked -- an English-locale player used to see 牛牛 here (#5567).
  it('names the rank on a revealed hand', async () => {
    mockExec.mockResolvedValue(
      makeState({
        seats: [{ name: 'あなた', isCpu: false, hand: hand({ rank: 3, rankKey: 'n3', multiplier: 1 }) }],
        bankerHand: undefined,
      }),
    );
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getByText('牛3')).toBeInTheDocument());
  });

  it('shows the payout and the combo hint after the round', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 2,
        bankerRankKey: 'none',
        seats: [{ name: 'あなた', isCpu: false, hand: hand({ payout: 300 }) }],
        bankerHand: hand({ rank: 0, rankKey: 'none', multiplier: 1, comboIdx: [] }),
      }),
    );
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getByText(/\+300/)).toBeInTheDocument());
    expect(screen.getByText(/10の倍数/)).toBeInTheDocument();
  });

  it('marks a losing payout as an error after the round', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 2,
        bankerRankKey: 'none',
        seats: [{ name: 'あなた', isCpu: false, hand: hand({ payout: -100 }) }],
        bankerHand: hand({ rank: 0, rankKey: 'none', multiplier: 1, comboIdx: [] }),
      }),
    );
    renderWithProviders(<NiuNiuPage />);
    const payout = await screen.findByText('-100');
    expect(payout).toHaveClass('text-ds-error-text');
    expect(payout).not.toHaveClass('text-ds-success');
  });

  it('skips a seat with no hand', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getByText(/チップ: 900/)).toBeInTheDocument());
    expect(screen.queryByText('CPU2')).not.toBeInTheDocument();
  });

  it('swaps the board for a terminal when CLI mode is toggled', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getByText(/チップ: 900/)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: '100' })).not.toBeInTheDocument());
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  it('says why a stake is refused rather than only greying it out', async () => {
    localStorage.clear();
    mockExec.mockReset();
    // 100 chips against a 5x ceiling: only the smallest stakes are affordable.
    mockExec.mockResolvedValue(makeState({ chips: 100, maxMultiplier: 5 }));
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));
    const refused = screen.getAllByRole('button').filter((b) => b.hasAttribute('disabled') && b.title);
    expect(refused.length).toBeGreaterThan(0);
    expect(refused[0]?.title).toMatch(/チップ/);
  });

  it('renders the payout reference table during the betting phase', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1 }));
    renderWithProviders(<NiuNiuPage />);

    // 表があること
    const tableList = await screen.findByTestId('nn-payout-ref-list');
    expect(tableList).toBeInTheDocument();

    // 表の中のテキストだけをテスト
    // (body全体を検索すると他の場所の「牛牛」なども拾ってしまうため、withinでスコープを絞る)
    const { getByText, queryByText } = within(tableList);

    // 倍率 3 / 2 / 1 (等倍は1とは書かれないかもしれないが、「3倍」「2倍」があるか)
    // 実際には "牛牛 ... 3倍", "牛7〜牛9 ... 2倍", "それ以外 ... 1倍" となっている。
    expect(getByText(/3倍/)).toBeInTheDocument();
    expect(getByText(/2倍/)).toBeInTheDocument();
    expect(getByText(/1倍/)).toBeInTheDocument();

    // 生のキーが出ていないこと
    expect(queryByText(/niuniu/i)).not.toBeInTheDocument();
    expect(queryByText(/rankNone/i)).not.toBeInTheDocument();

    // 折り畳み本体。**既定は閉じている** —— モバイルで操作の邪魔にならないこと。
    const details = screen.getByTestId('nn-payout-ref');
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute('open');
  });

  // 賭け終わったあとは出さない。もう賭け金を決められないので場所を取るだけ。
  it('hides the payout reference outside the betting phase', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2 }));
    renderWithProviders(<NiuNiuPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.queryByTestId('nn-payout-ref')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nn-payout-ref-list')).not.toBeInTheDocument();
  });
});

// 牛を作る3枚はリング (ring-2 ring-ds-warning) でしか示されておらず、
// このページのコメント自身が「5枚と役名だけでは何も説明にならない」と
// 述べているのに、その情報が読み上げには一切乗っていなかった (#6363)。
describe('NiuNiuPage combo announcement', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('names the three cards that make the niu', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<NiuNiuPage />);

    const human = await screen.findByLabelText(/^あなた の手 /);
    const label = human.getAttribute('aria-label') ?? '';
    // fixture の comboIdx は [0,1,2] = ♠10 ♥10 ♣10。
    expect(label).toContain('牛の3枚: ♠ 10 ♥ 10 ♣ 10');
    // 役名は今までどおり残る。
    expect(label).toContain('牛牛');
    expect(label).not.toContain('{{');
    // 牛に入っていない札を数え上げていないこと。
    expect(label).not.toContain('♦ 5');
  });

  // 否定コントロール: 組が無い手では牛の断りを付けない。
  it('says nothing about a combo when there is none', async () => {
    const base = makeState();
    mockExec.mockResolvedValue({
      ...base,
      seats: base.seats.map((s, i) => (i === 0 ? { ...s, hand: hand({ comboIdx: [] }) } : s)),
    });
    renderWithProviders(<NiuNiuPage />);

    const human = await screen.findByLabelText(/^あなた の手 /);
    expect(human.getAttribute('aria-label') ?? '').not.toContain('牛の3枚');
  });
});

describe('NiuNiuPage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-niuniu', 'true');
    localStorage.removeItem('hint_enabled_niuniu');
    const view = renderWithProviders(<NiuNiuPage />);
    try {
      const checkbox = await screen.findByRole('checkbox');
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox')).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-niuniu');
      localStorage.removeItem('hint_enabled_niuniu');
    }
  });
});
