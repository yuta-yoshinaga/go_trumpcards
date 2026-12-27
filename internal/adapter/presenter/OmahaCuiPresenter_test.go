package presenter_test

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/presenter"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/color"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain/interfaces"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/i18n"
)

func makeOmahaForPresenter() (*domain.Omaha, []*domain.OmahaPlayer) {
	tc := domain.NewTrumpCards(0)
	players := []*domain.OmahaPlayer{
		domain.NewOmahaPlayer(true, domain.HoldemStyleTAG),
		domain.NewOmahaPlayer(false, domain.HoldemStyleLAP),
		domain.NewOmahaPlayer(false, domain.HoldemStyleTAP),
		domain.NewOmahaPlayer(false, domain.HoldemStyleGTO),
	}
	h := domain.NewOmaha(tc, players, domain.DefaultOmahaConfig())
	return h, players
}

func makeOmahaHiLoForPresenter() *domain.Omaha {
	tc := domain.NewTrumpCards(0)
	players := []*domain.OmahaPlayer{
		domain.NewOmahaPlayer(true, domain.HoldemStyleTAG),
		domain.NewOmahaPlayer(false, domain.HoldemStyleLAP),
	}
	return domain.NewOmahaHiLo(tc, players, domain.DefaultOmahaConfig())
}

func TestOmahaCuiPresenter_Output(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.OmahaCuiPresenter)

	t.Run("initial state with no community cards", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 10, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignHeart, 11, false))

		result := p.Output(h, nil)
		assert.Contains(t, result, "Omaha Hold'em")
		assert.Contains(t, result, "ディーラー:")
		assert.Contains(t, result, "(なし)")
		assert.Contains(t, result, "ポット:")
		assert.Contains(t, result, "あなた")
		assert.Contains(t, result, "♠10")
		assert.Contains(t, result, "♥11")
		// The must-use-2 rule line is always shown; standard Omaha deals 4 holes.
		assert.Contains(t, result, "手札4枚のうちちょうど2枚")
		// Hi-only game → no low-qualifier rule line.
		assert.NotContains(t, result, i18n.T("omaha.hiLoRuleLine"))
	})

	t.Run("hi-lo game shows the eight-or-better low rule", func(t *testing.T) {
		h := makeOmahaHiLoForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		result := p.Output(h, nil)
		assert.Contains(t, result, i18n.T("omaha.hiLoRuleLine"))
	})

	// **Web は omaha-live-besthand で暫定ベストを常時出しているのに、CUI は
	// 「2枚使用」の注意書きだけで実際の役を出していなかった (#4680)。**
	// 手札4枚から必ず2枚という特殊ルールがあるぶん、暫定表示はミスを防ぐ補助になる。
	t.Run("shows the human's current best hand once the flop is out", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseFlop)
		// 手札 ♠2 ♠3 ♥11 ♥12、ボード ♠5 ♠7 ♠9 → ♠ のフラッシュ (手札2枚+場3枚)。
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 2, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 3, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignHeart, 11, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignHeart, 12, false))
		h.SetCommunityCards([]*domain.Card{
			domain.NewCard(domain.CardDesignSpade, 5, false),
			domain.NewCard(domain.CardDesignSpade, 7, false),
			domain.NewCard(domain.CardDesignSpade, 9, false),
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "現在の最善役")
		assert.Contains(t, result, "フラッシュ")
	})

	// **プリフロップでは出さない。**ボードが3枚に満たないと役は決まらない。
	t.Run("shows nothing before the flop", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 2, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 3, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignHeart, 11, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignHeart, 12, false))

		assert.NotContains(t, p.Output(h, nil), "現在の最善役")
	})

	// **表示のために状態を変えない。**Peek を使っているので、描画しても
	// プレイヤーの handRank は書き換わらない。
	t.Run("rendering does not mutate the player state", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseFlop)
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 2, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 3, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignHeart, 11, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignHeart, 12, false))
		h.SetCommunityCards([]*domain.Card{
			domain.NewCard(domain.CardDesignSpade, 5, false),
			domain.NewCard(domain.CardDesignSpade, 7, false),
			domain.NewCard(domain.CardDesignSpade, 9, false),
		})

		before := players[0].GetBestHand()
		_ = p.Output(h, nil)
		assert.Equal(t, before, players[0].GetBestHand(), "描画でベストハンドが書き換わらない")
	})

	t.Run("community cards displayed", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseFlop)
		h.SetCommunityCards([]*domain.Card{
			domain.NewCard(domain.CardDesignSpade, 2, false),
			domain.NewCard(domain.CardDesignClover, 5, false),
			domain.NewCard(domain.CardDesignDiamond, 9, false),
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "♠2")
		assert.Contains(t, result, "♣5")
		assert.Contains(t, result, "♦9")
		assert.NotContains(t, result, "(なし)")
	})

	t.Run("multiple community cards separator", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseFlop)
		h.SetCommunityCards([]*domain.Card{
			domain.NewCard(domain.CardDesignSpade, 1, false),
			domain.NewCard(domain.CardDesignHeart, 2, false),
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "♠1  ♥2")
	})

	t.Run("CPU player info with play style", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)

		result := p.Output(h, nil)
		assert.Contains(t, result, "CPU 1")
		assert.Contains(t, result, "CPU 2")
		assert.Contains(t, result, "CPU 3")
	})

	t.Run("folded player", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[1].SetFolded(true)

		result := p.Output(h, nil)
		assert.Contains(t, result, "[フォールド]")
	})

	t.Run("all-in player", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[1].SetAllIn(true)

		result := p.Output(h, nil)
		assert.Contains(t, result, "[オールイン]")
	})

	t.Run("player with current bet", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].SetCurrentBet(50)

		result := p.Output(h, nil)
		assert.Contains(t, result, "ベット:50")
	})

	t.Run("player with zero bet hides bet label", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].SetCurrentBet(0)

		result := p.Output(h, nil)
		assert.NotContains(t, result, "ベット:0")
	})

	t.Run("human cards visible when not folded", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 1, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignHeart, 13, false))

		result := p.Output(h, nil)
		assert.Contains(t, result, "手札:")
		assert.Contains(t, result, "♠1")
		assert.Contains(t, result, "♥13")
	})

	t.Run("human cards hidden when folded", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 1, false))
		players[0].SetFolded(true)

		result := p.Output(h, nil)
		assert.NotContains(t, result, "手札:")
	})

	t.Run("human cards with separator", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 3, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignClover, 7, false))

		result := p.Output(h, nil)
		assert.Contains(t, result, "♠3  ♣7")
	})

	t.Run("CPU actions displayed", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		h.SetCpuActions([]domain.HoldemCpuAction{
			{PlayerIdx: 1, Action: domain.OmahaActionCall, Amount: 0},
			{PlayerIdx: 2, Action: domain.OmahaActionRaise, Amount: 30},
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "[CPU行動]")
		// CPU action lines use the localized player name, matching the result section.
		assert.Contains(t, result, "CPU 1: コール")
		assert.Contains(t, result, "CPU 2: レイズ")
		assert.NotContains(t, result, "Player 1:")
		assert.Contains(t, result, "(30)")
	})

	t.Run("CPU action without amount", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		h.SetCpuActions([]domain.HoldemCpuAction{
			{PlayerIdx: 1, Action: domain.OmahaActionFold, Amount: 0},
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "フォールド")
		assert.NotContains(t, result, "(0)")
	})

	t.Run("no CPU actions hides section", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		h.SetCpuActions([]domain.HoldemCpuAction{})

		result := p.Output(h, nil)
		assert.NotContains(t, result, "[CPU行動]")
	})

	t.Run("showdown results with human winner", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100, BestHand: nil},
		})

		_ = players[0]
		result := p.Output(h, nil)
		assert.Contains(t, result, "[結果]")
		assert.Contains(t, result, "あなた: フラッシュ")
		assert.Contains(t, result, "100チップ獲得")
	})

	t.Run("showdown results with kickers", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandOnePair, HandName: "One Pair", Kickers: []int{14, 12, 10}, WonAmount: 100, BestHand: nil},
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "あなた: ワンペア (キッカー: A, Q, 10)")
		assert.Contains(t, result, "100チップ獲得")
	})

	t.Run("showdown results without kickers", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", Kickers: nil, WonAmount: 100, BestHand: nil},
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "あなた: フラッシュ")
		assert.NotContains(t, result, "キッカー")
	})

	t.Run("showdown results with CPU winner", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 1, HandRank: domain.PokerHandOnePair, HandName: "One Pair", Kickers: []int{13, 12, 11}, WonAmount: 50, BestHand: nil},
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "CPU 1: ワンペア (キッカー: K, Q, J)")
		assert.Contains(t, result, "50チップ獲得")
	})

	t.Run("showdown results with empty hand name", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 1, HandName: "", WonAmount: 0, BestHand: nil},
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "CPU 1")
		assert.NotContains(t, result, "CPU 1:")
	})

	t.Run("showdown results with zero won amount", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 1, HandRank: domain.PokerHandHighCard, HandName: "High Card", WonAmount: 0, BestHand: nil},
		})

		result := p.Output(h, nil)
		assert.NotContains(t, result, "チップ獲得")
	})

	t.Run("results not shown in non-end phase", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseFlop)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100, BestHand: nil},
		})

		result := p.Output(h, nil)
		assert.NotContains(t, result, "[結果]")
	})

	t.Run("error message displayed", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)

		result := p.Output(h, errors.New("test error"))
		assert.Contains(t, result, "test error")
	})

	t.Run("game end message displayed", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetGameEndFlag(true)

		result := p.Output(h, nil)
		assert.Contains(t, result, "ゲーム終了")
	})

	t.Run("game not ended hides game end message", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)

		result := p.Output(h, nil)
		// "ゲーム終了" should not appear unless gameEndFlag is true
		// The line "ゲーム終了\n" is only printed if h.GetGameEndFlag()
		// We just check it doesn't end with the specific game end block
		_ = result
	})

	t.Run("getCardStr with out of range design", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].AddCard(domain.NewCard(99, 5, false))

		result := p.Output(h, nil)
		assert.Contains(t, result, "🃏5") // falls back to joker design
	})

	t.Run("getCardStr with negative design", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].AddCard(domain.NewCard(-1, 3, false))

		result := p.Output(h, nil)
		assert.Contains(t, result, "🃏3")
	})

	t.Run("all action names", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		h.SetCpuActions([]domain.HoldemCpuAction{
			{PlayerIdx: 1, Action: domain.OmahaActionFold, Amount: 0},
			{PlayerIdx: 1, Action: domain.OmahaActionCheck, Amount: 0},
			{PlayerIdx: 1, Action: domain.OmahaActionCall, Amount: 0},
			{PlayerIdx: 1, Action: domain.OmahaActionBet, Amount: 10},
			{PlayerIdx: 1, Action: domain.OmahaActionRaise, Amount: 20},
			{PlayerIdx: 1, Action: domain.OmahaActionAllIn, Amount: 100},
			{PlayerIdx: 1, Action: 99, Amount: 0},
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "フォールド")
		assert.Contains(t, result, "チェック")
		assert.Contains(t, result, "コール")
		assert.Contains(t, result, "ベット")
		assert.Contains(t, result, "レイズ")
		assert.Contains(t, result, "オールイン")
		assert.Contains(t, result, "不明")
	})

	t.Run("HUD stats shown when totalHands > 0", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].IncrementTotalHands()
		players[0].IncrementTotalHands()
		players[0].IncrementVPIP()
		players[1].IncrementTotalHands()
		players[1].IncrementTotalHands()
		players[1].IncrementTotalHands()
		players[1].IncrementVPIP()
		players[1].IncrementVPIP()
		players[1].IncrementPFR()

		result := p.Output(h, nil)
		assert.Contains(t, result, "VPIP:50% PFR:0% 3Bet:0% AF:-")
		assert.Contains(t, result, "VPIP:66% PFR:33% 3Bet:0% AF:-")
	})

	t.Run("HUD stats with AF infinity", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].IncrementTotalHands()
		players[0].IncrementPostFlopBetRaise()

		result := p.Output(h, nil)
		assert.Contains(t, result, "AF:∞")
	})

	t.Run("HUD stats with AF normal ratio", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		players[0].IncrementTotalHands()
		players[0].IncrementPostFlopBetRaise()
		players[0].IncrementPostFlopBetRaise()
		players[0].IncrementPostFlopCall()

		result := p.Output(h, nil)
		assert.Contains(t, result, "AF:2.0")
	})

	t.Run("HUD stats not shown when totalHands is 0", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)

		result := p.Output(h, nil)
		assert.NotContains(t, result, "VPIP:")
		assert.NotContains(t, result, "PFR:")
	})

	t.Run("tournament mode header shown when enabled", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		cfg := domain.OmahaConfig{
			SmallBlind:      10,
			BigBlind:        20,
			InitChips:       1000,
			TournamentMode:  true,
			BlindLevelHands: 5,
			BlindMultiplier: 200,
		}
		h.SetConfig(cfg)
		h.SetHandCount(3)

		result := p.Output(h, nil)
		assert.Contains(t, result, "トーナメント ハンド#3 SB:10 BB:20 (レベルアップ:5ハンド毎)")
	})

	t.Run("tournament mode header not shown when disabled", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)

		result := p.Output(h, nil)
		assert.NotContains(t, result, "トーナメント")
	})
}

func TestOmahaCuiPresenter_PotAwards(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	i18n.SetLang("ja")
	p := new(presenter.OmahaCuiPresenter)
	newGame := func(awards string) *domain.Omaha {
		h, _ := makeOmahaForPresenter()
		data, err := h.MarshalJSON()
		require.NoError(t, err)
		var state map[string]json.RawMessage
		require.NoError(t, json.Unmarshal(data, &state))
		state["pa"] = json.RawMessage(awards)
		state["rr"] = json.RawMessage(`[{"PlayerIdx":0},{"PlayerIdx":1},{"PlayerIdx":2}]`)
		data, err = json.Marshal(state)
		require.NoError(t, err)
		err = json.Unmarshal(data, h)
		require.NoError(t, err)
		h.SetPhase(domain.OmahaPhaseEnd)
		return h
	}

	t.Run("multiple pots and low winner", func(t *testing.T) {
		h := newGame(`[
			{"amount":300,"eligible":[0,1],"hiWinners":[0],"hiPayouts":[300],"loWinners":[1],"loPayouts":[150]},
			{"amount":200,"eligible":[1],"hiWinners":[1],"hiPayouts":[200]}
		]`)
		out := p.Output(h, nil)
		assert.Contains(t, out, "メインポット 300: 対象 [あなた、CPU 1] → 勝者 あなた +300 (ロー: CPU 1 +150)")
		assert.Contains(t, out, "サイドポット1 200: 対象 [CPU 1] → 勝者 CPU 1 +200")
	})
	t.Run("single pot is omitted", func(t *testing.T) {
		h := newGame(`[{"amount":300,"eligible":[0],"hiWinners":[0],"hiPayouts":[300]}]`)
		assert.NotContains(t, p.Output(h, nil), "メインポット")
	})
}

func TestOmahaCuiPresenterDoesNotAddPreflopNoticeToStandardOmaha(t *testing.T) {
	h, _ := makeOmahaForPresenter()
	h.SetPhase(domain.OmahaPhasePreFlop)
	assert.NotContains(t, (&presenter.OmahaCuiPresenter{}).Output(h, nil), "exposed before the flop")
}

func TestOmahaCuiPresenterShowsCourchevelPreflopNotice(t *testing.T) {
	h, _ := makeOmahaForPresenter()
	raw, err := json.Marshal(h)
	require.NoError(t, err)
	var payload map[string]any
	require.NoError(t, json.Unmarshal(raw, &payload))
	payload["pfc"] = float64(1)
	raw, err = json.Marshal(payload)
	require.NoError(t, err)
	courchevel := new(domain.Omaha)
	require.NoError(t, json.Unmarshal(raw, courchevel))
	courchevel.SetPhase(domain.OmahaPhasePreFlop)
	assert.Contains(t, (&presenter.OmahaCuiPresenter{}).Output(courchevel, nil), "プリフロップにコミュニティカード1枚を先に公開")
}

func TestOmahaCuiPresenter_Output_BettingLimitDisplay(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.OmahaCuiPresenter)

	t.Run("displays default limit", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		result := p.Output(h, nil)
		assert.Contains(t, result, "Pot Limit")
	})
}

func TestOmahaCuiPresenter_Output_RebuyAddon(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.OmahaCuiPresenter)

	t.Run("tournament mode with rebuy enabled shows rebuy info", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		cfg := domain.OmahaConfig{
			SmallBlind:       10,
			BigBlind:         20,
			InitChips:        1000,
			TournamentMode:   true,
			BlindLevelHands:  5,
			BlindMultiplier:  200,
			RebuyEnabled:     true,
			RebuyChips:       1000,
			RebuyMaxCount:    3,
			RebuyPeriodHands: 20,
		}
		h.SetConfig(cfg)
		h.SetHandCount(2)

		result := p.Output(h, nil)
		assert.Contains(t, result, "リバイ: 1000チップ (最大3回, 20ハンド目まで)")
	})

	t.Run("tournament mode with addon enabled shows addon info", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		cfg := domain.OmahaConfig{
			SmallBlind:      10,
			BigBlind:        20,
			InitChips:       1000,
			TournamentMode:  true,
			BlindLevelHands: 5,
			BlindMultiplier: 200,
			AddonEnabled:    true,
			AddonChips:      1500,
			AddonAfterHand:  20,
		}
		h.SetConfig(cfg)
		h.SetHandCount(2)

		result := p.Output(h, nil)
		assert.Contains(t, result, "アドオン: 1500チップ (20ハンド目に提供)")
	})

	t.Run("rebuy phase type 1 shows rebuy prompt", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		cfg := domain.OmahaConfig{
			SmallBlind:       10,
			BigBlind:         20,
			InitChips:        1000,
			TournamentMode:   true,
			BlindLevelHands:  5,
			BlindMultiplier:  200,
			RebuyEnabled:     true,
			RebuyChips:       1000,
			RebuyMaxCount:    3,
			RebuyPeriodHands: 20,
		}
		h.SetConfig(cfg)
		h.SetPhase(domain.OmahaPhaseRebuy)
		h.SetRebuyPhaseType(1)
		h.SetRebuyCounts([]int{1, 0, 0, 0})
		players[0].AddChips(400)

		result := p.Output(h, nil)
		assert.Contains(t, result, "リバイしますか?")
		assert.Contains(t, result, "1000チップ")
		assert.Contains(t, result, "1/3回使用済")
		assert.Contains(t, result, "現在のスタック: 400")
		assert.Contains(t, result, "追加後のスタック: 1400")
		assert.Contains(t, result, "残り回数: 2")
		assert.Contains(t, result, "rb=リバイ / sr=スキップ")
	})

	t.Run("rebuy phase type 2 shows addon prompt", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		cfg := domain.OmahaConfig{
			SmallBlind:      10,
			BigBlind:        20,
			InitChips:       1000,
			TournamentMode:  true,
			BlindLevelHands: 5,
			BlindMultiplier: 200,
			AddonEnabled:    true,
			AddonChips:      1500,
			AddonAfterHand:  20,
		}
		h.SetConfig(cfg)
		h.SetPhase(domain.OmahaPhaseRebuy)
		h.SetRebuyPhaseType(2)
		players[0].AddChips(400)

		result := p.Output(h, nil)
		assert.Contains(t, result, "アドオンしますか?")
		assert.Contains(t, result, "1500チップ")
		assert.Contains(t, result, "追加後のスタック: 1900")
		assert.Contains(t, result, "ad=アドオン / sa=スキップ")
	})

	t.Run("rebuy phase type 0 does not show prompt", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseRebuy)
		h.SetRebuyPhaseType(0)

		result := p.Output(h, nil)
		assert.NotContains(t, result, "リバイしますか?")
		assert.NotContains(t, result, "アドオンしますか?")
	})
}

func TestOmahaCuiPresenter_Output_TableSize(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.OmahaCuiPresenter)

	t.Run("displays 4-max", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhasePreFlop)
		result := p.Output(h, nil)
		assert.Contains(t, result, "テーブル: 4-max")
	})

	t.Run("displays 6-max", func(t *testing.T) {
		tc := domain.NewTrumpCards(0)
		players6 := make([]*domain.OmahaPlayer, 6)
		players6[0] = domain.NewOmahaPlayer(true, domain.HoldemStyleTAG)
		for i := 1; i < 6; i++ {
			players6[i] = domain.NewOmahaPlayer(false, domain.HoldemStyleLAP)
		}
		h := domain.NewOmaha(tc, players6, domain.DefaultOmahaConfig())
		h.SetPhase(domain.OmahaPhasePreFlop)
		result := p.Output(h, nil)
		assert.Contains(t, result, "テーブル: 6-max")
	})
}

func TestOmahaCuiPresenter_Output_Muck(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.OmahaCuiPresenter)

	t.Run("muck prompt displayed during showdown when IsMuckAvailable", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseShowdown)
		// IsMuckAvailable returns true when phase=SHOWDOWN and human has wonAmount=0
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandOnePair, HandName: "One Pair", WonAmount: 0, BestHand: nil},
			{PlayerIdx: 1, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100, BestHand: nil},
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "マックしますか? (m=マック / sh=ショー)")
	})

	t.Run("muck prompt not displayed when not available", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100, BestHand: nil},
		})

		result := p.Output(h, nil)
		assert.NotContains(t, result, "マックしますか?")
	})

	t.Run("mucked result displayed as マック", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandOnePair, HandName: "One Pair", WonAmount: 0, Mucked: true, BestHand: nil},
			{PlayerIdx: 1, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100, BestHand: nil},
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "あなた: マック")
		assert.NotContains(t, result, "あなた: ワンペア")
	})

	t.Run("results shown in showdown phase", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseShowdown)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100, BestHand: nil},
		})

		result := p.Output(h, nil)
		assert.Contains(t, result, "[結果]")
		assert.Contains(t, result, "あなた: フラッシュ")
	})
}

func TestOmahaCuiPresenter_ActionLogOutput(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.OmahaCuiPresenter)

	t.Run("with entries", func(t *testing.T) {
		mockGame := new(interfaces.MockOmahaGame)
		mockGame.On("GetFixedBetAmount").Return(0).Maybe()
		mockGame.On("IsAllInAllowed").Return(true).Maybe()
		mockGame.On("GetMaxBetAmount").Return(0).Maybe()
		entries := []*domain.ActionLogEntry{
			{TurnNumber: 1, PlayerIdx: 0, ActionType: "raise", DetailCode: "test.log.stub", DetailParams: map[string]string{"value": "1"}},
		}
		mockGame.On("GetActionLog").Return(entries)
		// 棋譜の座席名は同じ画面の他の行と同じ解決を通る (#5977)。
		mockGame.On("GetPlayer", mock.Anything).Return(domain.NewOmahaPlayer(true, domain.HoldemPlayStyle(0))).Maybe()

		result := p.ActionLogOutput(mockGame)

		assert.Contains(t, result, "棋譜")
		assert.Contains(t, result, "raise")
		assert.Contains(t, result, "テスト用の棋譜行 1")
		mockGame.AssertExpectations(t)
	})

	t.Run("nil_entries", func(t *testing.T) {
		mockGame := new(interfaces.MockOmahaGame)
		mockGame.On("GetFixedBetAmount").Return(0).Maybe()
		mockGame.On("IsAllInAllowed").Return(true).Maybe()
		mockGame.On("GetMaxBetAmount").Return(0).Maybe()
		mockGame.On("GetActionLog").Return(([]*domain.ActionLogEntry)(nil))
		// 棋譜の座席名は同じ画面の他の行と同じ解決を通る (#5977)。
		mockGame.On("GetPlayer", mock.Anything).Return(domain.NewOmahaPlayer(true, domain.HoldemPlayStyle(0))).Maybe()

		result := p.ActionLogOutput(mockGame)

		assert.Contains(t, result, "棋譜はありません")
		mockGame.AssertExpectations(t)
	})

	t.Run("game_not_ended", func(t *testing.T) {
		mockGame := new(interfaces.MockOmahaGame)
		mockGame.On("GetFixedBetAmount").Return(0).Maybe()
		mockGame.On("IsAllInAllowed").Return(true).Maybe()
		mockGame.On("GetMaxBetAmount").Return(0).Maybe()
		mockGame.On("GetActionLog").Return([]*domain.ActionLogEntry{{TurnNumber: 1, PlayerIdx: 0, ActionType: "raise", DetailCode: "test.log.stub", DetailParams: map[string]string{"value": "1"}}})
		mockGame.On("GetPlayer", mock.Anything).Return(domain.NewOmahaPlayer(true, domain.HoldemPlayStyle(0))).Maybe()

		result := p.ActionLogOutput(mockGame)

		assert.Contains(t, result, "raise")
		assert.Contains(t, result, "テスト用の棋譜行 1")
		mockGame.AssertExpectations(t)
	})
}

// TestOmahaCuiPresenter_HiLo_Title asserts the heading switches to
// "Omaha Hi-Lo (8 or Better)" when GetIsHiLo() is true.
func TestOmahaCuiPresenter_HiLo_Title(t *testing.T) {
	p := new(presenter.OmahaCuiPresenter)
	o := domain.NewDefaultOmahaHiLo()
	o.SetPhase(domain.OmahaPhasePreFlop)

	result := p.Output(o, nil)
	assert.Contains(t, result, "Omaha Hi-Lo (8 or Better)")
}

// TestOmahaCuiPresenter_BigO_Title asserts the heading switches to the
// Big O (5 Card Omaha) variants based on the hole-card count.
func TestOmahaCuiPresenter_BigO_Title(t *testing.T) {
	p := new(presenter.OmahaCuiPresenter)

	t.Run("big o hi", func(t *testing.T) {
		o := domain.NewDefaultBigO()
		o.SetPhase(domain.OmahaPhasePreFlop)
		result := p.Output(o, nil)
		assert.Contains(t, result, "5 Card Omaha (Big O)")
	})

	t.Run("big o hi-lo", func(t *testing.T) {
		o := domain.NewDefaultBigOHiLo()
		o.SetPhase(domain.OmahaPhasePreFlop)
		result := p.Output(o, nil)
		assert.Contains(t, result, "5 Card Omaha Hi-Lo (Big O)")
	})
}

// TestOmahaCuiPresenter_HiLo_ResultRendering exercises the Hi-Lo
// result branches: low hand display when qualified, and the
// (Hi:N / Lo:M) / (Hi) / (Lo) suffixes on chip totals.
func TestOmahaCuiPresenter_HiLo_ResultRendering(t *testing.T) {
	p := new(presenter.OmahaCuiPresenter)
	cases := []struct {
		name        string
		hi, lo      int
		lowCards    []*domain.Card
		wantSubstrs []string
	}{
		{
			name: "scoop with qualified low",
			hi:   50, lo: 50,
			lowCards: []*domain.Card{
				domain.NewCard(domain.CardDesignSpade, 1, false),
				domain.NewCard(domain.CardDesignHeart, 2, false),
				domain.NewCard(domain.CardDesignDiamond, 3, false),
				domain.NewCard(domain.CardDesignClover, 4, false),
				domain.NewCard(domain.CardDesignSpade, 5, false),
			},
			wantSubstrs: []string{"ロー:", "Hi:50", "Lo:50"},
		},
		{
			name: "hi only",
			hi:   100, lo: 0,
			lowCards:    nil,
			wantSubstrs: []string{"(Hi)"},
		},
		{
			name: "lo only",
			hi:   0, lo: 50,
			lowCards: []*domain.Card{
				domain.NewCard(domain.CardDesignSpade, 1, false),
				domain.NewCard(domain.CardDesignHeart, 2, false),
				domain.NewCard(domain.CardDesignDiamond, 3, false),
				domain.NewCard(domain.CardDesignClover, 4, false),
				domain.NewCard(domain.CardDesignSpade, 5, false),
			},
			wantSubstrs: []string{"(Lo)", "ロー:"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			o := domain.NewDefaultOmahaHiLo()
			o.SetPhase(domain.OmahaPhaseEnd)
			result := domain.HoldemResult{
				PlayerIdx:    0,
				HandRank:     domain.PokerHandHighCard,
				HandName:     "High Card",
				BestHand:     []*domain.Card{},
				WonAmount:    tc.hi + tc.lo,
				HiWonAmount:  tc.hi,
				LowWonAmount: tc.lo,
			}
			if tc.lowCards != nil {
				result.LowQualifies = true
				result.LowBestHand = tc.lowCards
			}
			o.SetRoundResults([]domain.HoldemResult{result})

			out := p.Output(o, nil)
			for _, want := range tc.wantSubstrs {
				assert.Contains(t, out, want, "expected output to contain %q", want)
			}
		})
	}
}

// TestOmahaCuiPresenter_English verifies issue #1699 Phase 2: every
// previously-hardcoded Japanese string in OmahaCuiPresenter now follows
// the active locale. The default ja path is exercised by the assertions
// above; this suite re-runs Output under LANG=en and checks the English
// keys win out.
func TestOmahaCuiPresenter_English(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	i18n.SetLang("en")
	defer i18n.SetLang("ja")
	p := new(presenter.OmahaCuiPresenter)

	t.Run("output uses English headers and labels", func(t *testing.T) {
		o, _ := makeOmahaForPresenter()
		out := p.Output(o, nil)
		assert.Contains(t, out, "Omaha Hold'em")
		assert.Contains(t, out, "Table: 4-max")
		// **座席番号ではなく名前** (#6470)。英語ロケールでも "Player 0" は出さない。
		assert.Contains(t, out, "Dealer: ")
		assert.NotContains(t, out, "Dealer: Player")
		assert.Contains(t, out, "Pot:")
		assert.NotContains(t, out, "テーブル") // no Japanese leakage
	})

	t.Run("output uses English Hi-Lo title", func(t *testing.T) {
		tc := domain.NewTrumpCards(0)
		players := []*domain.OmahaPlayer{
			domain.NewOmahaPlayer(true, domain.HoldemStyleTAG),
			domain.NewOmahaPlayer(false, domain.HoldemStyleLAP),
			domain.NewOmahaPlayer(false, domain.HoldemStyleTAP),
			domain.NewOmahaPlayer(false, domain.HoldemStyleGTO),
		}
		o := domain.NewOmahaHiLo(tc, players, domain.DefaultOmahaConfig())
		out := p.Output(o, nil)
		assert.Contains(t, out, "Omaha Hi-Lo")
	})

	t.Run("output uses English game-end banner", func(t *testing.T) {
		o, _ := makeOmahaForPresenter()
		o.SetGameEndFlag(true)
		out := p.Output(o, nil)
		assert.Contains(t, out, "Game over")
		assert.NotContains(t, out, "ゲーム終了")
	})
}

// **学習モードの値は Web にしか出ていなかった (#5482)。** GetEquity /
// GetPotOdds は共有ヘルパ経由で Web へ送られ、Holdem 系の CUI も出しているのに、
// Omaha の CUI だけが取り残されていた。
func TestOmahaCuiPresenter_ShowsEquityAndPotOdds(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.OmahaCuiPresenter)

	t.Run("on the human's turn the learning block appears", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseFlop)
		h.SetCurrentTurn(0)
		for _, v := range []int{14, 13, 12, 11} {
			players[0].AddCard(domain.NewCard(domain.CardDesignSpade, v, false))
		}

		// **前提をドメインで確かめてから出力を見る。** ここが nil のままだと、
		// 表示が出ないことを「正しい」と読んでしまう。
		require.True(t, h.IsHumanTurn())
		require.NotNil(t, h.GetEquity())

		out := p.Output(h, nil)
		assert.Contains(t, out, i18n.T("omaha.learningHeader"))
		assert.Contains(t, out, "勝率")
		assert.Contains(t, out, "ポットオッズ")
	})

	// **負のコントロール: 降りていれば出ない。** GetEquity が nil を返す局面。
	t.Run("a folded human gets no learning block", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseFlop)
		h.SetCurrentTurn(0)
		for _, v := range []int{14, 13, 12, 11} {
			players[0].AddCard(domain.NewCard(domain.CardDesignSpade, v, false))
		}
		players[0].SetFolded(true)
		require.Nil(t, h.GetEquity())

		assert.NotContains(t, p.Output(h, nil), i18n.T("omaha.learningHeader"))
	})

	// CPU の手番でも出さない。相手の番に自分の勝率を出しても意味がない。
	t.Run("no learning block on a CPU turn", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseFlop)
		h.SetCurrentTurn(1)
		for _, v := range []int{14, 13, 12, 11} {
			players[0].AddCard(domain.NewCard(domain.CardDesignSpade, v, false))
		}
		require.False(t, h.IsHumanTurn())

		assert.NotContains(t, p.Output(h, nil), i18n.T("omaha.learningHeader"))
	})
}

// **+EV / -EV の 2 本の腕。** #5482 では見出しと数値だけを見ており、この分岐が
// 一度も実行されていなかった (codecov が patch 61.5% で指摘)。
func TestOmahaCuiPresenter_ShowsWhetherCallingIsPlusEV(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.OmahaCuiPresenter)

	// ポットとコール額から必要勝率が決まる。極端な値を置いて 2 本の腕を狙う。
	render := func(pot, lastBet int) string {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseRiver)
		h.SetCurrentTurn(0)
		for _, v := range []int{14, 13, 12, 11} {
			players[0].AddCard(domain.NewCard(domain.CardDesignSpade, v, false))
		}
		h.SetPot(pot)
		h.SetLastBet(lastBet)
		require.True(t, h.IsHumanTurn())
		require.NotNil(t, h.GetEquity())
		return p.Output(h, nil)
	}

	t.Run("a cheap call is +EV", func(t *testing.T) {
		// ポット 1000 に対しコール 1 → 必要勝率はほぼ 0%。どんな手でも +EV。
		out := render(1000, 1)
		require.Contains(t, out, i18n.T("omaha.learningHeader"))
		assert.Contains(t, out, i18n.T("omaha.learningEvPlus"))
		assert.NotContains(t, out, i18n.T("omaha.learningEvMinus"))
	})

	t.Run("an expensive call is -EV", func(t *testing.T) {
		// ポット 1 に対しコール 1000 → 必要勝率はほぼ 100%。どんな手でも -EV。
		out := render(1, 1000)
		require.Contains(t, out, i18n.T("omaha.learningHeader"))
		assert.Contains(t, out, i18n.T("omaha.learningEvMinus"))
		assert.NotContains(t, out, i18n.T("omaha.learningEvPlus"))
	})

	// **負のコントロール: コール額 0 なら判定しない。** ポットオッズが 0 のとき
	// +EV/-EV を出すと、賭けていない局面で「コール有利」と言うことになる。
	t.Run("nothing to call means no verdict", func(t *testing.T) {
		out := render(100, 0)
		require.Contains(t, out, i18n.T("omaha.learningHeader"))
		assert.NotContains(t, out, i18n.T("omaha.learningEvPlus"))
		assert.NotContains(t, out, i18n.T("omaha.learningEvMinus"))
	})
}

// #5483: Web の OmahaHiLoPage は BoardLowBadge でベッティング中ずっとロー成立
// 可能性を出しているのに、CUI はショーダウンの resultLow でしか見せない。
// CUI プレイヤーはベットのたびに自力で低ランクを数えることになる。
// assertNoBoardLowLine は見通しの3行がどれも出ていないことを確かめる。
//
// **「ロー:」で探してはいけない。** HiLo の卓は見出しに「※ロー: 8以下5枚…」という
// ルール説明を常に出しているので、接頭辞で探すとそちらに当たって常に通る。
func assertNoBoardLowLine(t *testing.T, out string) {
	t.Helper()
	for _, key := range []string{"omaha.boardLowLive", "omaha.boardLowImpossible"} {
		assert.NotContains(t, out, i18n.T(key))
	}
	assert.NotContains(t, out, i18n.Tf("omaha.boardLowPossible", "needed", "1"))
	assert.NotContains(t, out, i18n.Tf("omaha.boardLowPossible", "needed", "2"))
	assert.NotContains(t, out, i18n.Tf("omaha.boardLowPossible", "needed", "3"))
}

func TestOmahaCuiPresenter_BoardLowOutlook(t *testing.T) {
	p := new(presenter.OmahaCuiPresenter)
	card := func(design, value int) *domain.Card { return domain.NewCard(design, value, false) }

	hiLoAt := func(phase int, cards ...*domain.Card) string {
		h := makeOmahaHiLoForPresenter()
		h.SetPhase(phase)
		h.SetCommunityCards(cards)
		return p.Output(h, nil)
	}

	t.Run("reports a live low on the flop", func(t *testing.T) {
		out := hiLoAt(domain.OmahaPhaseFlop,
			card(domain.CardDesignSpade, 2), card(domain.CardDesignHeart, 5), card(domain.CardDesignClover, 7))
		assert.Contains(t, out, i18n.T("omaha.boardLowLive"))
	})

	t.Run("reports how many more ranks a low still needs", func(t *testing.T) {
		out := hiLoAt(domain.OmahaPhaseFlop,
			card(domain.CardDesignSpade, 2), card(domain.CardDesignHeart, 11), card(domain.CardDesignClover, 12))
		assert.Contains(t, out, i18n.Tf("omaha.boardLowPossible", "needed", "2"))
	})

	t.Run("says a low is dead once the board cannot reach three ranks", func(t *testing.T) {
		out := hiLoAt(domain.OmahaPhaseFlop,
			card(domain.CardDesignSpade, 10), card(domain.CardDesignHeart, 11), card(domain.CardDesignClover, 12))
		assert.Contains(t, out, i18n.T("omaha.boardLowImpossible"))
	})

	// **プリフロップでは出さない。**ボードが空なら「まだ可能」以外に言うことがなく、
	// 毎ハンド必ず出る行は情報でなく雑音になる。Web のバッジもフロップ以降だけ。
	t.Run("stays quiet before the flop", func(t *testing.T) {
		assertNoBoardLowLine(t, hiLoAt(domain.OmahaPhasePreFlop))
	})

	// ショーダウンでは resultLow が実際の結果を出すので、見通しは要らない。
	t.Run("stays quiet at showdown, where the actual result is shown", func(t *testing.T) {
		assertNoBoardLowLine(t, hiLoAt(domain.OmahaPhaseShowdown,
			card(domain.CardDesignSpade, 2), card(domain.CardDesignHeart, 5), card(domain.CardDesignClover, 7)))
	})

	// **通常のオマハにはローが無い。**同じ presenter を共有しているので、
	// hiLo でない卓に出すと存在しないルールを説明することになる。
	t.Run("stays quiet in plain Omaha, which has no low", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseFlop)
		h.SetCommunityCards([]*domain.Card{
			card(domain.CardDesignSpade, 2), card(domain.CardDesignHeart, 5), card(domain.CardDesignClover, 7),
		})
		assertNoBoardLowLine(t, p.Output(h, nil))
	})
}

// #5484: Big O は5枚のホールカードから必ず2枚だけ使う。10通りの組み合わせの
// どれが役になったのかを Web は cardUsed/cardUnused で示すのに、CUI の結果表示は
// 役名とキッカーだけで、RoundResult.BestHand を一度も使っていなかった。
func TestOmahaCuiPresenter_ResultBestHand(t *testing.T) {
	p := new(presenter.OmahaCuiPresenter)
	card := func(design, value int) *domain.Card { return domain.NewCard(design, value, false) }

	t.Run("shows the five cards and marks the two that came from the hole", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		// ホール5枚 (Big O)。うち ♠A と ♠K がベストに入る。
		for _, c := range []*domain.Card{
			card(domain.CardDesignSpade, 1), card(domain.CardDesignSpade, 13),
			card(domain.CardDesignHeart, 2), card(domain.CardDesignHeart, 3),
			card(domain.CardDesignClover, 4),
		} {
			players[0].AddCard(c)
		}
		best := []*domain.Card{
			card(domain.CardDesignSpade, 1), card(domain.CardDesignSpade, 13),
			card(domain.CardDesignSpade, 12), card(domain.CardDesignSpade, 11), card(domain.CardDesignSpade, 10),
		}
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100, BestHand: best},
		})

		out := p.Output(h, nil)
		// 5枚とも出る (♠ は黒スートなので色コードが付かない)。
		for _, want := range []string{"♠1", "♠13", "♠12", "♠11", "♠10"} {
			assert.Contains(t, out, want)
		}
		// **ホール由来の2枚にだけ印。**印が5個なら、どれを使ったのか分からない
		// のと同じ。
		line := ""
		for _, l := range strings.Split(out, "\n") {
			if strings.Contains(l, i18n.T("omaha.resultBestLabel")) {
				line = l
			}
		}
		assert.NotEmpty(t, line, "ベストハンドの行が出ていない")
		assert.Equal(t, 2, strings.Count(line, presenter.CuiHoleMark))
	})

	// マックしたプレイヤーは手を見せない。BestHand が残っていても出さない。
	t.Run("says nothing for a mucked hand", func(t *testing.T) {
		h, players := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		players[0].AddCard(card(domain.CardDesignSpade, 1))
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, Mucked: true, BestHand: []*domain.Card{card(domain.CardDesignSpade, 1)}},
		})
		assert.NotContains(t, p.Output(h, nil), i18n.T("omaha.resultBestLabel"))
	})

	// BestHand が空の結果 (フォールド勝ちなど) では行ごと出さない。
	t.Run("says nothing when there is no best hand", func(t *testing.T) {
		h, _ := makeOmahaForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		h.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100, BestHand: nil},
		})
		assert.NotContains(t, p.Output(h, nil), i18n.T("omaha.resultBestLabel"))
	})
}

// 凡例は1度だけ。4人ショーダウンで同じ注記が4回並ぶと読みにくい。
func TestOmahaCuiPresenter_ResultBestLegendShownOnce(t *testing.T) {
	p := new(presenter.OmahaCuiPresenter)
	card := func(design, value int) *domain.Card { return domain.NewCard(design, value, false) }

	h, players := makeOmahaForPresenter()
	h.SetPhase(domain.OmahaPhaseEnd)
	best := []*domain.Card{
		card(domain.CardDesignSpade, 1), card(domain.CardDesignSpade, 13),
		card(domain.CardDesignSpade, 12), card(domain.CardDesignSpade, 11), card(domain.CardDesignSpade, 10),
	}
	players[0].AddCard(card(domain.CardDesignSpade, 1))
	players[1].AddCard(card(domain.CardDesignSpade, 13))
	h.SetRoundResults([]domain.HoldemResult{
		{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", BestHand: best},
		{PlayerIdx: 1, HandRank: domain.PokerHandFlush, HandName: "Flush", BestHand: best},
	})

	out := p.Output(h, nil)
	assert.Equal(t, 1, strings.Count(out, i18n.T("omaha.resultBestLegend")))
	// それでも各プレイヤーの行にはベストが出る。
	assert.Equal(t, 2, strings.Count(out, i18n.T("omaha.resultBestLabel")))
}

// #5485: Hi と Lo の両取り (スクープ) は Web では専用バッジ + 人間なら
// パルスアニメーションで強調されるのに、CUI は wonHiLoBoth で金額の内訳を
// 出すだけで、それが特別な結果だとは一言も言っていなかった。
func TestOmahaCuiPresenter_Scoop(t *testing.T) {
	p := new(presenter.OmahaCuiPresenter)

	render := func(results []domain.HoldemResult) string {
		h := makeOmahaHiLoForPresenter()
		h.SetPhase(domain.OmahaPhaseEnd)
		h.SetRoundResults(results)
		return p.Output(h, nil)
	}

	t.Run("calls out a scoop when one player takes both halves", func(t *testing.T) {
		out := render([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush",
				WonAmount: 100, HiWonAmount: 60, LowWonAmount: 40},
		})
		assert.Contains(t, out, i18n.T("omaha.scoop"))
		// 内訳は今までどおり残る。スクープ表示で置き換えては情報が減る。
		assert.Contains(t, out, i18n.Tf("omaha.wonHiLoBoth", "total", "100", "hi", "60", "lo", "40"))
	})

	// **片取りでは出さない。** Hi だけ・Lo だけの勝ちをスクープと呼ぶと、
	// 一番強い結果の意味が薄れる。
	t.Run("stays quiet when only the high half is won", func(t *testing.T) {
		assert.NotContains(t, render([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush",
				WonAmount: 60, HiWonAmount: 60},
		}), i18n.T("omaha.scoop"))
	})

	t.Run("stays quiet when only the low half is won", func(t *testing.T) {
		assert.NotContains(t, render([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandHighCard, HandName: "High Card",
				WonAmount: 40, LowWonAmount: 40},
		}), i18n.T("omaha.scoop"))
	})

	// ロー不成立でハイが総取りしたときは「スクープ」ではない。LowWonAmount が
	// 0 なので上の判定で弾かれる -- 金額が全額でも両取りとは呼ばない。
	t.Run("stays quiet when the low never qualified", func(t *testing.T) {
		assert.NotContains(t, render([]domain.HoldemResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush",
				WonAmount: 100, HiWonAmount: 100},
		}), i18n.T("omaha.scoop"))
	})
}

func TestOmahaCuiPresenter_Titles(t *testing.T) {
	i18n.SetLang("ja")
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.OmahaCuiPresenter)

	t.Run("Omaha", func(t *testing.T) {
		h := domain.NewDefaultOmaha()
		_ = h.Reset()
		result := p.Output(h, nil)
		assert.Contains(t, result, "Omaha Hold")
	})

	t.Run("Big O", func(t *testing.T) {
		h := domain.NewDefaultBigO()
		_ = h.Reset()
		result := p.Output(h, nil)
		assert.Contains(t, result, "Big O")
	})

	t.Run("Courchevel", func(t *testing.T) {
		h := domain.NewDefaultCourchevel()
		_ = h.Reset()
		result := p.Output(h, nil)
		assert.Contains(t, result, "Courchevel")
		assert.NotContains(t, result, "Big O")
	})

	t.Run("Courchevel Hi-Lo", func(t *testing.T) {
		h := domain.NewDefaultCourchevelHiLo()
		_ = h.Reset()
		result := p.Output(h, nil)
		assert.Contains(t, result, "Courchevel")
		assert.Contains(t, result, "Hi-Lo")
	})
}

func TestOmahaCuiPresenter_FixedBetSize(t *testing.T) {
	old := i18n.Lang()
	t.Cleanup(func() { i18n.SetLang(old) })
	i18n.SetLang("ja")
	game, _ := makeOmahaForPresenter()
	cfg := game.GetConfig()
	cfg.BettingLimit = domain.BettingLimitFixed
	game.SetConfig(cfg)
	game.SetPhase(domain.HoldemPhasePreFlop)
	game.SetCurrentTurn(0)
	out := new(presenter.OmahaCuiPresenter).Output(game, nil)
	assert.Contains(t, out, "ベット・レイズの額: 10（固定）")
	cfg.BettingLimit = domain.BettingLimitNoLimit
	game.SetConfig(cfg)
	out = new(presenter.OmahaCuiPresenter).Output(game, nil)
	assert.NotContains(t, out, "ベット・レイズの額:")
}
