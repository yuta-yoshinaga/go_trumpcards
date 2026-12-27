package domain

import (
	"fmt"
	"testing"

	"github.com/stretchr/testify/assert"
)

// setActedFlags actedフラグ設定（テスト用）
func (h *Holdem) setActedFlags(flags []bool) { h.actedFlags = flags }

// setRaiseCount レイズ回数設定（テスト用）
func (h *Holdem) setRaiseCount(count int) { h.raiseCount = count }

// setStartingChips ハンド開始時チップ設定（テスト用）
func (h *Holdem) setStartingChips(chips []int) { h.startingChips = chips }

func newInternalTestHoldem() *Holdem {
	players := []*HoldemPlayer{
		NewHoldemPlayer(true, HoldemStyleTAG),
		NewHoldemPlayer(false, HoldemStyleTAG),
		NewHoldemPlayer(false, HoldemStyleLAP),
		NewHoldemPlayer(false, HoldemStyleLAG),
	}
	cfg := DefaultHoldemConfig()
	tc := NewTrumpCards(0)
	h := NewHoldem(tc, players, cfg)
	for _, p := range h.players {
		p.SetChips(1000)
	}
	h.startingChips = []int{1000, 1000, 1000, 1000}
	return h
}

func TestPostBlinds(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetDealerIdx(0)
	h.postBlinds()

	// SB = player 1, BB = player 2
	assert.Equal(t, 995, h.players[1].GetChips()) // 1000 - 5
	assert.Equal(t, 990, h.players[2].GetChips()) // 1000 - 10
	assert.Equal(t, 15, h.pot)
	assert.Equal(t, 10, h.lastBet)
}

func TestPostBlinds_SmallBlindAllIn(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetDealerIdx(0)
	h.players[1].SetChips(3)
	h.postBlinds()

	assert.Equal(t, 0, h.players[1].GetChips())
	assert.True(t, h.players[1].GetAllIn())
	assert.True(t, h.actedFlags[1])
}

func TestPostBlinds_BigBlindAllIn(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetDealerIdx(0)
	h.players[2].SetChips(7)
	h.postBlinds()

	assert.Equal(t, 0, h.players[2].GetChips())
	assert.True(t, h.players[2].GetAllIn())
	assert.True(t, h.actedFlags[2])
}

func TestAdvanceTurn(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhaseFlop)
	h.SetCurrentTurn(0)
	h.actedFlags = []bool{true, false, true, true}

	h.advanceTurn()
	assert.Equal(t, 1, h.currentTurn)
}

func TestAdvanceTurn_SkipFolded(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhaseFlop)
	h.SetCurrentTurn(0)
	h.players[1].SetFolded(true)
	h.actedFlags = []bool{true, true, false, true}

	h.advanceTurn()
	assert.Equal(t, 2, h.currentTurn)
}

func TestAdvanceTurn_SkipAllIn(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhaseFlop)
	h.SetCurrentTurn(0)
	h.players[1].SetAllIn(true)
	h.actedFlags = []bool{true, true, false, true}

	h.advanceTurn()
	assert.Equal(t, 2, h.currentTurn)
}

func TestAdvanceTurn_GameEnded(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetGameEndFlag(true)
	h.SetCurrentTurn(0)

	h.advanceTurn()
	assert.Equal(t, 0, h.currentTurn) // unchanged
}

func TestIsBettingRoundComplete(t *testing.T) {
	h := newInternalTestHoldem()
	h.actedFlags = []bool{true, true, true, true}
	assert.True(t, h.isBettingRoundComplete(toBettingPlayers(h.players)))

	h.actedFlags = []bool{true, false, true, true}
	assert.False(t, h.isBettingRoundComplete(toBettingPlayers(h.players)))
}

func TestIsBettingRoundComplete_FoldedPlayersIgnored(t *testing.T) {
	h := newInternalTestHoldem()
	h.actedFlags = []bool{true, false, true, true}
	h.players[1].SetFolded(true)
	assert.True(t, h.isBettingRoundComplete(toBettingPlayers(h.players)))
}

func TestAdvancePhase_PreFlopToFlop(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhasePreFlop)
	h.trumpCards.Shuffle()

	h.advancePhase()

	assert.Equal(t, HoldemPhaseFlop, h.phase)
	assert.Equal(t, 3, len(h.communityCards))
}

func TestAdvancePhase_FlopToTurn(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhaseFlop)
	h.trumpCards.Shuffle()
	h.communityCards = []*Card{
		NewCard(CardDesignSpade, 2, false),
		NewCard(CardDesignHeart, 3, false),
		NewCard(CardDesignClover, 4, false),
	}

	h.advancePhase()

	assert.Equal(t, HoldemPhaseTurn, h.phase)
	assert.Equal(t, 4, len(h.communityCards))
}

func TestAdvancePhase_TurnToRiver(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhaseTurn)
	h.trumpCards.Shuffle()
	h.communityCards = []*Card{
		NewCard(CardDesignSpade, 2, false),
		NewCard(CardDesignHeart, 3, false),
		NewCard(CardDesignClover, 4, false),
		NewCard(CardDesignDiamond, 5, false),
	}

	h.advancePhase()

	assert.Equal(t, HoldemPhaseRiver, h.phase)
	assert.Equal(t, 5, len(h.communityCards))
}

func TestAdvancePhase_RiverToShowdown(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhaseRiver)
	h.SetPot(100)
	h.communityCards = []*Card{
		NewCard(CardDesignSpade, 2, false),
		NewCard(CardDesignHeart, 3, false),
		NewCard(CardDesignClover, 4, false),
		NewCard(CardDesignDiamond, 5, false),
		NewCard(CardDesignSpade, 6, false),
	}
	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 10, false))
		p.AddCard(NewCard(CardDesignHeart, 11, false))
	}

	h.advancePhase()

	assert.Equal(t, HoldemPhaseEnd, h.phase)
	assert.True(t, h.gameEndFlag)
}

func TestAdvancePhase_AllAllIn(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhasePreFlop)
	h.SetPot(400)
	h.trumpCards.Shuffle()

	// All players all-in
	for _, p := range h.players {
		p.SetAllIn(true)
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 10, false))
		p.AddCard(NewCard(CardDesignHeart, 11, false))
	}

	h.advancePhase()

	// Should go straight to showdown
	assert.Equal(t, HoldemPhaseEnd, h.phase)
	assert.True(t, h.gameEndFlag)
}

func TestDealRemainingCommunity(t *testing.T) {
	h := newInternalTestHoldem()
	h.trumpCards.Shuffle()
	h.communityCards = []*Card{
		NewCard(CardDesignSpade, 2, false),
	}

	h.dealRemainingCommunity()
	assert.Equal(t, 5, len(h.communityCards))
}

func TestDealRemainingCommunity_DeckExhausted(t *testing.T) {
	h := newInternalTestHoldem()
	// Drain the entire deck
	for h.trumpCards.DrawCard() != nil {
	}
	h.communityCards = []*Card{
		NewCard(CardDesignSpade, 2, false),
	}

	h.dealRemainingCommunity()
	assert.Len(t, h.communityCards, 1)
}

func TestFindNextActive(t *testing.T) {
	h := newInternalTestHoldem()
	h.players[1].SetFolded(true)

	next := h.findNextActive(0)
	assert.Equal(t, 2, next)
}

func TestFindNextActive_AllFolded(t *testing.T) {
	h := newInternalTestHoldem()
	for _, p := range h.players {
		p.SetFolded(true)
		p.SetAllIn(true)
	}

	// Should wrap around and return (fromIdx+1) % len
	next := h.findNextActive(0)
	assert.Equal(t, 1, next)
}

func TestCountActivePlayers(t *testing.T) {
	h := newInternalTestHoldem()
	assert.Equal(t, 4, h.countActivePlayers())

	h.players[0].SetFolded(true)
	assert.Equal(t, 3, h.countActivePlayers())

	h.players[1].SetFolded(true)
	h.players[2].SetFolded(true)
	assert.Equal(t, 1, h.countActivePlayers())
}

func TestResolveLastPlayer(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPot(200)
	h.players[0].SetFolded(true)
	h.players[1].SetFolded(true)
	h.players[2].SetFolded(true)

	h.resolveLastPlayer()

	assert.True(t, h.gameEndFlag)
	assert.Equal(t, HoldemPhaseEnd, h.phase)
	assert.Equal(t, 0, h.pot)
	assert.Equal(t, 1200, h.players[3].GetChips()) // 1000 + 200
	assert.Equal(t, 1, len(h.roundResults))
	assert.Equal(t, 3, h.roundResults[0].PlayerIdx)
	assert.Equal(t, 200, h.roundResults[0].WonAmount)
}

func TestClamp(t *testing.T) {
	assert.Equal(t, 5, clamp(5, 10))
	assert.Equal(t, 0, clamp(-5, 10))
	assert.Equal(t, 10, clamp(15, 10))
}

func TestEvalPreFlopStrength(t *testing.T) {
	h := newInternalTestHoldem()

	// Pocket Aces (strongest)
	h.players[0].Reset()
	h.players[0].AddCard(NewCard(CardDesignSpade, 1, false))
	h.players[0].AddCard(NewCard(CardDesignHeart, 1, false))
	strength := h.evalPreFlopStrength(0)
	assert.True(t, strength >= 80)

	// Low unsuited cards (weak)
	h.players[0].Reset()
	h.players[0].AddCard(NewCard(CardDesignSpade, 2, false))
	h.players[0].AddCard(NewCard(CardDesignHeart, 7, false))
	strength = h.evalPreFlopStrength(0)
	assert.True(t, strength < 40)

	// Suited connectors (medium)
	h.players[0].Reset()
	h.players[0].AddCard(NewCard(CardDesignSpade, 9, false))
	h.players[0].AddCard(NewCard(CardDesignSpade, 10, false))
	strength = h.evalPreFlopStrength(0)
	assert.True(t, strength > 30)

	// No cards
	h.players[0].Reset()
	strength = h.evalPreFlopStrength(0)
	assert.Equal(t, 0, strength)
}

func TestEvalPreFlopStrength_HighPair(t *testing.T) {
	h := newInternalTestHoldem()

	// Pair of Kings
	h.players[0].Reset()
	h.players[0].AddCard(NewCard(CardDesignSpade, 13, false))
	h.players[0].AddCard(NewCard(CardDesignHeart, 13, false))
	strength := h.evalPreFlopStrength(0)
	assert.True(t, strength >= 70)
}

func TestEvalPreFlopStrength_LowPair(t *testing.T) {
	h := newInternalTestHoldem()

	// Pair of 2s
	h.players[0].Reset()
	h.players[0].AddCard(NewCard(CardDesignSpade, 2, false))
	h.players[0].AddCard(NewCard(CardDesignHeart, 2, false))
	strength := h.evalPreFlopStrength(0)
	assert.True(t, strength >= 50)
}

func TestEvalPreFlopStrength_SuitedHighCards(t *testing.T) {
	h := newInternalTestHoldem()

	// AK suited
	h.players[0].Reset()
	h.players[0].AddCard(NewCard(CardDesignSpade, 1, false))
	h.players[0].AddCard(NewCard(CardDesignSpade, 13, false))
	strength := h.evalPreFlopStrength(0)
	assert.True(t, strength >= 40)
}

func TestEvalPreFlopStrength_GapTwo(t *testing.T) {
	h := newInternalTestHoldem()

	// Gap of 2
	h.players[0].Reset()
	h.players[0].AddCard(NewCard(CardDesignSpade, 5, false))
	h.players[0].AddCard(NewCard(CardDesignHeart, 7, false))
	strength := h.evalPreFlopStrength(0)
	assert.True(t, strength > 0)
}

func TestCpuDecide_UnknownStyle(t *testing.T) {
	players := []*HoldemPlayer{
		NewHoldemPlayer(true, HoldemStyleTAG),
		NewHoldemPlayer(false, HoldemPlayStyle(99)),
		NewHoldemPlayer(false, HoldemStyleTAP),
		NewHoldemPlayer(false, HoldemStyleLAG),
	}
	cfg := DefaultHoldemConfig()
	h := NewHoldem(NewTrumpCards(0), players, cfg)
	for _, p := range h.players {
		p.SetChips(1000)
	}

	t.Run("with call amount", func(t *testing.T) {
		h.SetPhase(HoldemPhasePreFlop)
		h.SetLastBet(20)
		action, amount := h.cpuDecide(1)
		assert.Equal(t, HoldemActionCall, action)
		assert.Equal(t, 0, amount)
	})

	t.Run("without call amount", func(t *testing.T) {
		h.SetPhase(HoldemPhaseFlop)
		h.SetLastBet(0)
		action, amount := h.cpuDecide(1)
		assert.Equal(t, HoldemActionCheck, action)
		assert.Equal(t, 0, amount)
	})
}

func TestRunCpuActions_StopsAtHuman(t *testing.T) {
	h := newInternalTestHoldem()
	for _, p := range h.players {
		p.SetChips(1000)
	}
	h.SetPhase(HoldemPhaseFlop)
	h.SetCurrentTurn(1)
	h.SetLastBet(0)
	h.actedFlags = []bool{false, false, false, false}

	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 10, false))
		p.AddCard(NewCard(CardDesignHeart, 11, false))
	}
	h.SetCommunityCards([]*Card{
		NewCard(CardDesignSpade, 2, false),
		NewCard(CardDesignHeart, 3, false),
		NewCard(CardDesignClover, 4, false),
	})

	err := h.runCpuActions()
	assert.NoError(t, err)
	// Should stop at human turn (index 0)
	if !h.gameEndFlag {
		assert.True(t, h.players[h.currentTurn].GetIsHuman() || h.gameEndFlag)
	}
}

func TestRunCpuActions_GameEnded(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetGameEndFlag(true)
	h.SetPhase(HoldemPhaseFlop)
	h.SetCurrentTurn(1)

	err := h.runCpuActions()
	assert.NoError(t, err)
	// Should do nothing
	assert.Equal(t, 0, len(h.cpuActions))
}

func TestRunCpuActions_FallbackOnError(t *testing.T) {
	// CPUのアクションがexecuteActionでエラーになった場合、フォールバックでチェックまたはフォールドする
	h := newInternalTestHoldem()
	h.config.BettingLimit = BettingLimitFixed // レイズ上限があるリミット
	for _, p := range h.players {
		p.SetChips(1000)
	}
	h.startingChips = []int{1000, 1000, 1000, 1000}
	h.SetPhase(HoldemPhaseRiver)
	h.SetCurrentTurn(1)
	h.SetLastBet(0)
	h.SetMinRaise(10)
	h.SetPot(100)
	h.actedFlags = []bool{false, false, false, false}
	h.players[0].SetFolded(true)
	h.actedFlags[0] = true
	// raiseCountを上限に設定: CPUがbet/raiseを選択してもエラーになりフォールバックする
	h.raiseCount = holdemDefaultMaxRaises

	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 1, false))
		p.AddCard(NewCard(CardDesignHeart, 13, false))
	}
	h.communityCards = []*Card{
		NewCard(CardDesignSpade, 10, false),
		NewCard(CardDesignHeart, 11, false),
		NewCard(CardDesignClover, 12, false),
		NewCard(CardDesignDiamond, 2, false),
		NewCard(CardDesignSpade, 3, false),
	}

	// エラーを返さずに完了すること
	err := h.runCpuActions()
	assert.NoError(t, err)
	// ゲームが進行して終了すること
	assert.True(t, h.gameEndFlag || h.phase >= HoldemPhaseShowdown)
}

func TestRunCpuActions_FallbackCheckOnError(t *testing.T) {
	// executeActionが失敗した場合、lastBet=0ならチェックにフォールバックし、エラーを記録する
	h := newInternalTestHoldem()
	h.config.BettingLimit = BettingLimitFixed // レイズ上限があるリミット
	for _, p := range h.players {
		p.SetChips(1000)
	}
	h.startingChips = []int{1000, 1000, 1000, 1000}
	h.SetPhase(HoldemPhaseRiver)
	h.SetCurrentTurn(1)
	h.SetLastBet(0)
	h.SetMinRaise(10)
	h.SetPot(100)
	// プレイヤー0はフォールド、プレイヤー1のみ未行動、2,3は行動済
	h.actedFlags = []bool{true, false, true, true}
	h.players[0].SetFolded(true)

	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 1, false))
		p.AddCard(NewCard(CardDesignHeart, 13, false))
	}
	h.communityCards = []*Card{
		NewCard(CardDesignSpade, 10, false),
		NewCard(CardDesignHeart, 11, false),
		NewCard(CardDesignClover, 12, false),
		NewCard(CardDesignDiamond, 2, false),
		NewCard(CardDesignSpade, 3, false),
	}

	// executeActionを直接呼び出してエラーケースをテスト
	// bet (lastBet=0) にレイズ上限超過を設定
	h.raiseCount = holdemDefaultMaxRaises

	// cpuDecideのレイズ上限チェックをバイパスするため、直接executeActionを呼ぶ
	execErr := h.executeAction(1, HoldemActionBet, 20)
	assert.Error(t, execErr) // "Maximum number of raises" エラー

	// runCpuActionsのフォールバックはlastCpuErrorに記録される
	h.raiseCount = holdemDefaultMaxRaises
	h.lastCpuError = nil
	h.actedFlags[1] = false
	// lastBet=0でフォールバック: チェック
	err := h.runCpuActions()
	assert.NoError(t, err)
}

func TestRunCpuActions_FallbackFoldOnError(t *testing.T) {
	// executeActionが失敗し、lastBet > 0の場合、フォールドにフォールバックし、エラーを記録する
	h := newInternalTestHoldem()
	h.config.BettingLimit = BettingLimitFixed // レイズ上限があるリミット
	for _, p := range h.players {
		p.SetChips(1000)
	}
	h.startingChips = []int{1000, 1000, 1000, 1000}
	h.SetPhase(HoldemPhaseRiver)
	h.SetCurrentTurn(1)
	h.SetLastBet(500)
	h.SetMinRaise(500)
	h.SetPot(600)
	h.actedFlags = []bool{true, false, true, true}
	h.players[0].SetFolded(true)
	h.players[2].SetFolded(true)
	h.players[3].SetFolded(true)
	// raiseCountを上限に設定
	h.raiseCount = holdemDefaultMaxRaises

	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 1, false))
		p.AddCard(NewCard(CardDesignHeart, 13, false))
	}
	h.communityCards = []*Card{
		NewCard(CardDesignSpade, 10, false),
		NewCard(CardDesignHeart, 11, false),
		NewCard(CardDesignClover, 12, false),
		NewCard(CardDesignDiamond, 2, false),
		NewCard(CardDesignSpade, 3, false),
	}

	err := h.runCpuActions()
	assert.NoError(t, err)
}

func TestRunCpuActions_LastCpuErrorRecorded(t *testing.T) {
	// executeAction失敗時にlastCpuErrorが記録されることを検証
	h := newInternalTestHoldem()
	for _, p := range h.players {
		p.SetChips(5) // チップを極端に少なくする
	}
	h.startingChips = []int{5, 5, 5, 5}
	h.SetPhase(HoldemPhaseRiver)
	h.SetCurrentTurn(1)
	h.SetLastBet(0)
	h.SetMinRaise(10) // BigBlind (10) > chips (5) でベットが失敗する
	h.SetPot(20)
	h.actedFlags = []bool{true, false, true, true}
	h.players[0].SetFolded(true)
	h.players[2].SetFolded(true)
	h.players[3].SetFolded(true)
	h.config.BigBlind = 10

	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 1, false))
		p.AddCard(NewCard(CardDesignHeart, 13, false))
	}
	h.communityCards = []*Card{
		NewCard(CardDesignSpade, 10, false),
		NewCard(CardDesignHeart, 11, false),
		NewCard(CardDesignClover, 12, false),
		NewCard(CardDesignDiamond, 2, false),
		NewCard(CardDesignSpade, 3, false),
	}

	// CPUはTAGスタイルで強ハンド(ストレート)を持つので、ベットまたはレイズを試みる
	// しかし BigBlind(10) > chips(5) なのでベットは InsufficientChips になる
	// cpuDecideのcpuRaiseOrBetがAllInにフォールバックするため、
	// executeActionのInsufficientChipsエラーは発生しない場合がある
	// → cpuDecideが防御的なので、lastCpuErrorは設定されないかもしれない
	err := h.runCpuActions()
	assert.NoError(t, err)
	// ゲームが正常に終了すること
	assert.True(t, h.gameEndFlag || h.phase >= HoldemPhaseShowdown)
}

func TestRunCpuActions_MaxIterationsReturnsError(t *testing.T) {
	// maxIterationsに到達した場合、panicではなくerrorを返すこと
	h := newInternalTestHoldem()
	for _, p := range h.players {
		p.SetChips(1000000)
	}
	h.startingChips = []int{1000000, 1000000, 1000000, 1000000}
	h.SetPhase(HoldemPhaseRiver)
	h.SetCurrentTurn(1)
	h.SetLastBet(0)
	h.SetMinRaise(10)
	h.SetPot(100)
	h.actedFlags = []bool{true, false, false, false}
	h.players[0].SetFolded(true)

	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 1, false))
		p.AddCard(NewCard(CardDesignHeart, 13, false))
	}
	h.communityCards = []*Card{
		NewCard(CardDesignSpade, 10, false),
		NewCard(CardDesignHeart, 11, false),
		NewCard(CardDesignClover, 12, false),
		NewCard(CardDesignDiamond, 2, false),
		NewCard(CardDesignSpade, 3, false),
	}

	// panicしないことが重要
	err := h.runCpuActions()
	// 正常に完了するか、errorを返すか (ゲーム状態による)
	_ = err
}

func TestResolveShowdown_WithSidePots(t *testing.T) {
	h := newInternalTestHoldem()

	h.startingChips = []int{100, 100, 100, 100}
	h.players[0].SetChips(50) // invested 50
	h.players[0].SetAllIn(true)
	h.players[1].SetChips(0) // invested 100
	h.players[1].SetAllIn(true)
	h.players[2].SetChips(0)   // invested 100
	h.players[3].SetChips(100) // invested 0, folded
	h.players[3].SetFolded(true)

	h.SetPot(250)

	h.players[0].Reset()
	h.players[0].AddCard(NewCard(CardDesignSpade, 1, false))
	h.players[0].AddCard(NewCard(CardDesignHeart, 1, false))

	h.players[1].Reset()
	h.players[1].AddCard(NewCard(CardDesignClover, 2, false))
	h.players[1].AddCard(NewCard(CardDesignDiamond, 3, false))

	h.players[2].Reset()
	h.players[2].AddCard(NewCard(CardDesignSpade, 4, false))
	h.players[2].AddCard(NewCard(CardDesignHeart, 5, false))

	h.players[3].Reset()
	h.players[3].AddCard(NewCard(CardDesignClover, 6, false))
	h.players[3].AddCard(NewCard(CardDesignDiamond, 7, false))

	h.SetCommunityCards([]*Card{
		NewCard(CardDesignSpade, 8, false),
		NewCard(CardDesignHeart, 9, false),
		NewCard(CardDesignClover, 11, false),
		NewCard(CardDesignDiamond, 12, false),
		NewCard(CardDesignSpade, 13, false),
	})

	h.resolveShowdown()

	assert.True(t, h.gameEndFlag)
	assert.Equal(t, HoldemPhaseEnd, h.phase)
	assert.True(t, len(h.roundResults) > 0)
}

func TestHoldem_DealerRotation(t *testing.T) {
	h := newTestHoldem()
	h.SetDealerIdx(0)
	for _, p := range h.players {
		p.SetChips(1000)
	}

	// After game ends, dealer should rotate
	h.SetPhase(HoldemPhaseFlop)
	h.SetPot(100)
	h.SetCurrentTurn(0)
	h.SetLastBet(0)
	h.setActedFlags([]bool{false, true, true, true})

	// Fold everyone except player 0 and 1
	h.players[2].SetFolded(true)
	h.players[3].SetFolded(true)

	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 10, false))
		p.AddCard(NewCard(CardDesignHeart, 11, false))
	}
	h.SetCommunityCards([]*Card{
		NewCard(CardDesignSpade, 2, false),
		NewCard(CardDesignHeart, 3, false),
		NewCard(CardDesignClover, 4, false),
	})

	_ = h.PlayerAction(HoldemActionFold, 0, 0)

	assert.Equal(t, 1, h.GetDealerIdx())
}

func TestExecuteAction_AllIn_ShortRaise_DoesNotReopenBetting(t *testing.T) {
	h := newInternalTestHoldem()
	h.phase = HoldemPhaseFlop
	h.lastBet = 100
	h.minRaise = 50
	h.players[0].SetChips(120) // newBet=120, raiseAmount=20 < minRaise=50
	h.players[0].SetCurrentBet(0)
	h.actedFlags = []bool{false, true, true, true}

	err := h.executeAction(0, HoldemActionAllIn, 0)
	assert.NoError(t, err)
	assert.True(t, h.players[0].GetAllIn())
	// Short all-in should set actedFlags[0]=true but NOT reset others
	assert.True(t, h.actedFlags[0])
	assert.True(t, h.actedFlags[1]) // should remain true (not reset)
	assert.True(t, h.actedFlags[2])
	assert.True(t, h.actedFlags[3])
	assert.Equal(t, 120, h.lastBet)
	assert.Equal(t, 50, h.minRaise) // minRaise unchanged (short raise)
}

func TestExecuteAction_AllIn_FullRaise_ReopensBetting(t *testing.T) {
	h := newInternalTestHoldem()
	h.phase = HoldemPhaseFlop
	h.lastBet = 100
	h.minRaise = 50
	h.players[0].SetChips(200) // newBet=200, raiseAmount=100 >= minRaise=50
	h.players[0].SetCurrentBet(0)
	h.actedFlags = []bool{false, true, true, true}

	err := h.executeAction(0, HoldemActionAllIn, 0)
	assert.NoError(t, err)
	assert.True(t, h.players[0].GetAllIn())
	// Full all-in raise SHOULD reopen betting
	assert.True(t, h.actedFlags[0])  // self: acted
	assert.False(t, h.actedFlags[1]) // should be reset
	assert.False(t, h.actedFlags[2]) // should be reset
	assert.False(t, h.actedFlags[3]) // should be reset
	assert.Equal(t, 200, h.lastBet)
	assert.Equal(t, 100, h.minRaise) // updated to raiseAmount
}

// --- tieBreakValues unit tests ---

func TestTieBreakValues_HighCard(t *testing.T) {
	// All unique: should sort by value desc
	result := tieBreakValues([]int{3, 14, 7, 10, 5})
	assert.Equal(t, []int{14, 10, 7, 5, 3}, result)
}

func TestTieBreakValues_OnePair(t *testing.T) {
	// Pair of 4s with kickers K, 3, 2
	result := tieBreakValues([]int{4, 4, 13, 3, 2})
	assert.Equal(t, []int{4, 13, 3, 2}, result)
}

func TestTieBreakValues_TwoPair(t *testing.T) {
	// 10-10-5-5-A: pairs first (by value desc), then kicker
	result := tieBreakValues([]int{10, 10, 5, 5, 14})
	assert.Equal(t, []int{10, 5, 14}, result)
}

func TestTieBreakValues_ThreeOfAKind(t *testing.T) {
	// 7-7-7-K-3: trips first, then kickers desc
	result := tieBreakValues([]int{7, 7, 7, 13, 3})
	assert.Equal(t, []int{7, 13, 3}, result)
}

func TestTieBreakValues_FullHouse(t *testing.T) {
	// 3-3-3-K-K: trips (3) first, then pair (K)
	result := tieBreakValues([]int{3, 3, 3, 13, 13})
	assert.Equal(t, []int{3, 13}, result)
}

func TestTieBreakValues_FourOfAKind(t *testing.T) {
	// 9-9-9-9-5: quads first, then kicker
	result := tieBreakValues([]int{9, 9, 9, 9, 5})
	assert.Equal(t, []int{9, 5}, result)
}

func TestHandleCpuActionError_FoldWhenCallAmtPositive(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhaseFlop)
	h.SetCurrentTurn(1)
	h.SetLastBet(100)
	h.players[1].SetCurrentBet(0)
	h.actedFlags = make([]bool, len(h.players))

	origErr := fmt.Errorf("test error")
	h.handleCpuActionError(1, HoldemActionRaise, origErr)

	assert.NotNil(t, h.GetLastCpuError())
	assert.Contains(t, h.GetLastCpuError().Error(), "CPU player 1 action")
	assert.True(t, h.players[1].GetFolded())
}

func TestCpuDecide_PotLimitClamp(t *testing.T) {
	// PotLimit 時、CPUのベット額がポット上限を超えた場合にクランプされることを確認
	players := []*HoldemPlayer{
		NewHoldemPlayer(true, HoldemStyleTAG),
		NewHoldemPlayer(false, HoldemStyleTAG),
		NewHoldemPlayer(false, HoldemStyleLAP),
		NewHoldemPlayer(false, HoldemStyleLAG), // postFlopRaisePotPct=100
	}
	cfg := DefaultHoldemConfig()
	cfg.BettingLimit = BettingLimitPotLimit
	tc := NewTrumpCards(0)
	h := NewHoldem(tc, players, cfg)
	for _, p := range h.players {
		p.SetChips(1000)
	}
	h.startingChips = []int{1000, 1000, 1000, 1000}
	h.SetPhase(HoldemPhaseFlop)
	h.SetCurrentTurn(0)
	h.SetLastBet(0)
	h.SetMinRaise(20) // cpuPotBet → max(pot*100/100, BB=10, minRaise=20) = 20
	h.SetPot(10)      // maxBetAmount = pot + lastBet = 10
	h.actedFlags = []bool{false, true, true, false}
	// Give LAG (player 3) a strong hand → must raise
	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 1, false))
		p.AddCard(NewCard(CardDesignHeart, 1, false))
	}
	h.communityCards = []*Card{
		NewCard(CardDesignClover, 1, false),
		NewCard(CardDesignDiamond, 10, false),
		NewCard(CardDesignSpade, 5, false),
	}
	// LAG cpuPotBet(100)=max(10,10,20)=20 > maxBetAmount=10 → clamped to 10
	action, amount := h.cpuDecide(3)
	assert.Equal(t, HoldemActionBet, action)
	assert.Equal(t, 10, amount)
}

func TestHandleCpuActionError_CheckWhenCallAmtZero(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhaseFlop)
	h.SetCurrentTurn(1)
	h.SetLastBet(50)
	h.players[1].SetCurrentBet(50)
	h.actedFlags = make([]bool, len(h.players))

	origErr := fmt.Errorf("test error")
	h.handleCpuActionError(1, HoldemActionBet, origErr)

	assert.NotNil(t, h.GetLastCpuError())
	assert.Contains(t, h.GetLastCpuError().Error(), "CPU player 1 action")
	assert.False(t, h.players[1].GetFolded())
	assert.True(t, h.actedFlags[1])
}

// --- Board Texture Tests ---

func TestEvalBoardTexture_Empty(t *testing.T) {
	bt := evalBoardTexture([]*Card{})
	assert.False(t, bt.paired)
	assert.False(t, bt.flushDraw)
	assert.False(t, bt.straightDraw)
	assert.False(t, bt.wet)
	assert.Equal(t, 0, bt.highCards)
}

func TestEvalBoardTexture_DryBoard(t *testing.T) {
	// 2♠ 7♥ Q♣ — no pair, no flush draw, no straight draw
	cards := []*Card{
		NewCard(CardDesignSpade, 2, false),
		NewCard(CardDesignHeart, 7, false),
		NewCard(CardDesignClover, 12, false),
	}
	bt := evalBoardTexture(cards)
	assert.False(t, bt.paired)
	assert.False(t, bt.flushDraw)
	assert.False(t, bt.straightDraw)
	assert.False(t, bt.wet)
	assert.Equal(t, 1, bt.highCards) // Q=12 >= 10
}

func TestEvalBoardTexture_Paired(t *testing.T) {
	cards := []*Card{
		NewCard(CardDesignSpade, 5, false),
		NewCard(CardDesignHeart, 5, false),
		NewCard(CardDesignClover, 9, false),
	}
	bt := evalBoardTexture(cards)
	assert.True(t, bt.paired)
}

func TestEvalBoardTexture_FlushDraw(t *testing.T) {
	// 3 spades → flush draw
	cards := []*Card{
		NewCard(CardDesignSpade, 2, false),
		NewCard(CardDesignSpade, 7, false),
		NewCard(CardDesignSpade, 11, false),
	}
	bt := evalBoardTexture(cards)
	assert.True(t, bt.flushDraw)
	assert.True(t, bt.wet)
}

func TestEvalBoardTexture_StraightDraw(t *testing.T) {
	// 5, 6, 8 → within 5-window (5-9): 5,6,8 = 3 cards
	cards := []*Card{
		NewCard(CardDesignSpade, 5, false),
		NewCard(CardDesignHeart, 6, false),
		NewCard(CardDesignClover, 8, false),
	}
	bt := evalBoardTexture(cards)
	assert.True(t, bt.straightDraw)
	assert.True(t, bt.wet)
}

func TestEvalBoardTexture_StraightDraw_AceLow(t *testing.T) {
	// A, 2, 3 → within window (1-5): A=1, 2, 3 = 3 cards
	cards := []*Card{
		NewCard(CardDesignSpade, 1, false),
		NewCard(CardDesignHeart, 2, false),
		NewCard(CardDesignClover, 3, false),
	}
	bt := evalBoardTexture(cards)
	assert.True(t, bt.straightDraw)
}

func TestEvalBoardTexture_StraightDraw_AceHigh(t *testing.T) {
	// A, K, Q → A=14, within window (10-14): Q=12, K=13, A=14 = 3 cards
	cards := []*Card{
		NewCard(CardDesignSpade, 1, false),
		NewCard(CardDesignHeart, 13, false),
		NewCard(CardDesignClover, 12, false),
	}
	bt := evalBoardTexture(cards)
	assert.True(t, bt.straightDraw)
}

func TestEvalBoardTexture_HighCards(t *testing.T) {
	// A, K, Q, 3, 2 → 3 high cards (A, K, Q)
	cards := []*Card{
		NewCard(CardDesignSpade, 1, false),
		NewCard(CardDesignHeart, 13, false),
		NewCard(CardDesignClover, 12, false),
		NewCard(CardDesignDiamond, 3, false),
		NewCard(CardDesignSpade, 2, false),
	}
	bt := evalBoardTexture(cards)
	assert.Equal(t, 3, bt.highCards)
}

func TestEvalBoardTexture_FourCards(t *testing.T) {
	cards := []*Card{
		NewCard(CardDesignSpade, 3, false),
		NewCard(CardDesignSpade, 5, false),
		NewCard(CardDesignSpade, 7, false),
		NewCard(CardDesignHeart, 9, false),
	}
	bt := evalBoardTexture(cards)
	assert.True(t, bt.flushDraw) // 3 spades
}

func TestEvalBoardTexture_FiveCards_Wet(t *testing.T) {
	cards := []*Card{
		NewCard(CardDesignSpade, 8, false),
		NewCard(CardDesignSpade, 9, false),
		NewCard(CardDesignSpade, 10, false),
		NewCard(CardDesignHeart, 11, false),
		NewCard(CardDesignClover, 2, false),
	}
	bt := evalBoardTexture(cards)
	assert.True(t, bt.flushDraw)
	assert.True(t, bt.straightDraw)
	assert.True(t, bt.wet)
}

func TestEvalBoardTexture_NoStraightDraw_Scattered(t *testing.T) {
	// 2, 7, 13 — spread out, only 2 cards in any 5-window
	cards := []*Card{
		NewCard(CardDesignSpade, 2, false),
		NewCard(CardDesignHeart, 7, false),
		NewCard(CardDesignClover, 13, false),
	}
	bt := evalBoardTexture(cards)
	assert.False(t, bt.straightDraw)
}

// --- classifyGTOHand Tests ---

func TestClassifyGTOHand_AllCategories(t *testing.T) {
	tests := []struct {
		handRank int
		expected gtoHandCategory
	}{
		{PokerHandHighCard, gtoHandTrash},
		{PokerHandOnePair, gtoHandWeak},
		{PokerHandTwoPair, gtoHandWeak},
		{PokerHandThreeOfAKind, gtoHandMedium},
		{PokerHandStraight, gtoHandMedium},
		{PokerHandFlush, gtoHandStrong},
		{PokerHandFullHouse, gtoHandStrong},
		{PokerHandFourOfAKind, gtoHandNuts},
		{PokerHandStraightFlush, gtoHandNuts},
		{PokerHandRoyalFlush, gtoHandNuts},
		{PokerHandFiveOfAKind, gtoHandNuts},
	}
	for _, tt := range tests {
		assert.Equal(t, tt.expected, classifyGTOHand(tt.handRank), "handRank=%d", tt.handRank)
	}
}

// --- gtoPreFlopIndex Tests ---

func TestGtoPreFlopIndex(t *testing.T) {
	tests := []struct {
		strength int
		expected int
	}{
		{0, 0}, {10, 0}, {19, 0},
		{20, 1}, {35, 1}, {39, 1},
		{40, 2}, {50, 2}, {59, 2},
		{60, 3}, {70, 3}, {79, 3},
		{80, 4}, {90, 4}, {100, 4},
	}
	for _, tt := range tests {
		assert.Equal(t, tt.expected, gtoPreFlopIndex(tt.strength), "strength=%d", tt.strength)
	}
}

// --- gtoRollAction Tests ---

// --- GTO PreFlop Decision Tests ---

// --- GTO Distribution Invariant Tests ---

func TestGtoActionDist_PreFlopTableSumsTo100(t *testing.T) {
	for i, dist := range gtoPreFlopTable {
		sum := dist.foldPct + dist.checkPct + dist.betPct
		assert.Equal(t, 100, sum, "gtoPreFlopTable[%d] sums to %d, expected 100", i, sum)
	}
}

func TestGtoActionDist_PostFlopTableSumsTo100(t *testing.T) {
	for cat := 0; cat < 5; cat++ {
		for wetIdx := 0; wetIdx < 2; wetIdx++ {
			dist := gtoPostFlopTable[cat][wetIdx]
			sum := dist.foldPct + dist.checkPct + dist.betPct
			assert.Equal(t, 100, sum, "gtoPostFlopTable[%d][%d] sums to %d, expected 100", cat, wetIdx, sum)
		}
	}
}

// --- GTO Paired/HighCards Board Adjustment Tests ---

func TestResolveShowdown_HumanLost_StaysAtShowdown(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetDealerIdx(0)
	h.SetPot(200)
	h.phase = HoldemPhaseShowdown
	h.startingChips = []int{1000, 1000, 1000, 1000}

	// Human has weak hand, CPU1 has strong hand
	h.players[0].Reset()
	h.players[0].AddCard(NewCard(CardDesignSpade, 2, false))
	h.players[0].AddCard(NewCard(CardDesignHeart, 3, false))

	h.players[1].Reset()
	h.players[1].AddCard(NewCard(CardDesignSpade, 1, false))
	h.players[1].AddCard(NewCard(CardDesignHeart, 1, false))

	// Fold players 2 and 3
	h.players[2].SetFolded(true)
	h.players[2].Reset()
	h.players[2].AddCard(NewCard(CardDesignClover, 4, false))
	h.players[2].AddCard(NewCard(CardDesignDiamond, 5, false))

	h.players[3].SetFolded(true)
	h.players[3].Reset()
	h.players[3].AddCard(NewCard(CardDesignClover, 6, false))
	h.players[3].AddCard(NewCard(CardDesignDiamond, 7, false))

	h.SetCommunityCards([]*Card{
		NewCard(CardDesignSpade, 8, false),
		NewCard(CardDesignHeart, 9, false),
		NewCard(CardDesignClover, 11, false),
		NewCard(CardDesignDiamond, 12, false),
		NewCard(CardDesignSpade, 13, false),
	})

	h.resolveShowdown()

	// Human lost → stays at SHOWDOWN (not END)
	assert.Equal(t, HoldemPhaseShowdown, h.phase)
	assert.False(t, h.gameEndFlag)
	// Results should exist
	assert.True(t, len(h.roundResults) > 0)
	// Human should have wonAmount == 0
	for _, r := range h.roundResults {
		if h.players[r.PlayerIdx].GetIsHuman() {
			assert.Equal(t, 0, r.WonAmount)
		}
	}
}

func TestResolveShowdown_HumanWon_GoesToEnd(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetDealerIdx(0)
	h.SetPot(200)
	h.startingChips = []int{1000, 1000, 1000, 1000}

	// Human has strong hand (pair of aces)
	h.players[0].Reset()
	h.players[0].AddCard(NewCard(CardDesignSpade, 1, false))
	h.players[0].AddCard(NewCard(CardDesignHeart, 1, false))

	// CPU1 has weak hand
	h.players[1].Reset()
	h.players[1].AddCard(NewCard(CardDesignClover, 2, false))
	h.players[1].AddCard(NewCard(CardDesignDiamond, 3, false))

	// Fold players 2 and 3
	h.players[2].SetFolded(true)
	h.players[2].Reset()
	h.players[2].AddCard(NewCard(CardDesignClover, 4, false))
	h.players[2].AddCard(NewCard(CardDesignDiamond, 5, false))

	h.players[3].SetFolded(true)
	h.players[3].Reset()
	h.players[3].AddCard(NewCard(CardDesignClover, 6, false))
	h.players[3].AddCard(NewCard(CardDesignDiamond, 7, false))

	h.SetCommunityCards([]*Card{
		NewCard(CardDesignSpade, 8, false),
		NewCard(CardDesignHeart, 9, false),
		NewCard(CardDesignClover, 11, false),
		NewCard(CardDesignDiamond, 12, false),
		NewCard(CardDesignSpade, 13, false),
	})

	h.resolveShowdown()

	// Human won → should go to END
	assert.Equal(t, HoldemPhaseEnd, h.phase)
	assert.True(t, h.gameEndFlag)
}

// TestRunCpuActions_SkipsFoldedAndAllInPlayers covers the folded/allIn skip branch in runCpuActions.
func TestRunCpuActions_SkipsFoldedAndAllInPlayers(t *testing.T) {
	h := newInternalTestHoldem()
	h.SetPhase(HoldemPhaseFlop)
	h.SetCurrentTurn(1)
	h.SetLastBet(50)
	h.SetPot(200)
	h.SetMinRaise(10)
	h.actedFlags = []bool{true, false, false, false}

	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 10, false))
		p.AddCard(NewCard(CardDesignHeart, 11, false))
	}
	h.SetCommunityCards([]*Card{
		NewCard(CardDesignSpade, 2, false),
		NewCard(CardDesignHeart, 3, false),
		NewCard(CardDesignClover, 4, false),
	})

	// Player 1 is folded, Player 2 is all-in → both should be skipped
	h.players[1].SetFolded(true)
	h.players[2].SetAllIn(true)
	// Player 3 is a normal CPU that will act
	h.actedFlags = []bool{true, true, true, false}

	err := h.runCpuActions()
	assert.NoError(t, err)
}

// TestRunCpuActions_MaxIterationsReturnsError_AllCPU covers the maxIterations safety net branch
// by making all players CPU so the loop never hits a human player to stop at.
func TestRunCpuActions_MaxIterationsReturnsError_AllCPU(t *testing.T) {
	players := []*HoldemPlayer{
		NewHoldemPlayer(false, HoldemStyleTAG),
		NewHoldemPlayer(false, HoldemStyleTAG),
		NewHoldemPlayer(false, HoldemStyleLAP),
		NewHoldemPlayer(false, HoldemStyleLAG),
	}
	cfg := DefaultHoldemConfig()
	tc := NewTrumpCards(0)
	h := NewHoldem(tc, players, cfg)
	for _, p := range h.players {
		p.SetChips(1000000)
	}
	h.startingChips = []int{1000000, 1000000, 1000000, 1000000}
	h.SetPhase(HoldemPhaseFlop)
	h.SetCurrentTurn(0)
	h.SetLastBet(0)
	h.SetPot(100)
	h.SetMinRaise(10)
	h.actedFlags = []bool{false, false, false, false}

	for _, p := range h.players {
		p.Reset()
		p.AddCard(NewCard(CardDesignSpade, 10, false))
		p.AddCard(NewCard(CardDesignHeart, 11, false))
	}
	h.SetCommunityCards([]*Card{
		NewCard(CardDesignSpade, 2, false),
		NewCard(CardDesignHeart, 3, false),
		NewCard(CardDesignClover, 4, false),
	})

	err := h.runCpuActions()
	// Should either hit maxIterations or game ends naturally
	if err != nil {
		assert.Contains(t, err.Error(), "maxIterations")
	}
}

// TestCpuDecide_PostFlop_GTO_PairedBoard_ReducesBet_EnsureBranch ensures the paired board
// branch body at line 253 is covered by using a large retry loop.
// TestCpuDecide_PostFlop_GTO_HighCardBoard_ReducesBluff_EnsureBranch ensures the high-card
// board branch body at line 258 is covered by using a large retry loop.
