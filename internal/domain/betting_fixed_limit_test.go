//go:build !js || !wasm || casino

package domain

import (
	"strconv"
	"strings"
	"testing"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/i18n"
)

func TestFixedLimitRejectsHumanActions(t *testing.T) {
	h := setupHoldemForHumanAction(HoldemPhasePreFlop)
	h.config.BettingLimit = BettingLimitFixed
	h.players[0].SetChips(1000)
	if err := h.PlayerAction(HoldemActionAllIn, 0, 1); err == nil {
		t.Error("holdem accepted oversized all-in")
	}
	o := setupOmahaForHumanAction(OmahaPhasePreFlop)
	o.config.BettingLimit = BettingLimitFixed
	o.players[0].SetChips(1000)
	if err := o.PlayerAction(OmahaActionAllIn, 0, 1); err == nil {
		t.Error("omaha accepted oversized all-in")
	}
}

func TestFixedLimitBoundaries(t *testing.T) {
	for _, late := range []bool{false, true} {
		size := 10
		if late {
			size = 20
		}
		if got := fixedBetSize(10, late); got != size {
			t.Fatalf("size: got %d, want %d", got, size)
		}
		for _, action := range []int{bettingActionBet, bettingActionRaise} {
			for _, amount := range []int{size - 1, size, size + 1} {
				if got := validateFixedAction(action, amount, 100, 5, size, 0); (got == nil) != (amount == size) {
					t.Errorf("action %d amount %d: %v", action, amount, got)
				}
			}
		}
	}
	for _, tc := range []struct {
		chips, raises int
		want          bool
	}{{5, 0, true}, {15, 0, true}, {16, 0, false}, {5, 4, true}, {6, 4, false}, {15, 3, true}, {15, 4, false}} {
		if got := fixedAllInAllowed(tc.chips, 5, 10, tc.raises); got != tc.want {
			t.Errorf("chips %d raises %d: got %v", tc.chips, tc.raises, got)
		}
	}
}

func TestFixedLimitCPUCorrection(t *testing.T) {
	for _, tc := range []struct{ action, chips, lastBet, currentBet, raises, wantAction, wantAmount int }{
		{bettingActionBet, 100, 0, 0, 0, bettingActionBet, 10},
		{bettingActionRaise, 100, 5, 0, 0, bettingActionRaise, 10},
		{bettingActionAllIn, 100, 5, 0, 0, bettingActionRaise, 10},
		{bettingActionAllIn, 100, 0, 0, 0, bettingActionBet, 10},
		{bettingActionRaise, 100, 5, 0, 4, bettingActionCall, 0},
		{bettingActionAllIn, 100, 0, 0, 4, bettingActionCheck, 0},
		{bettingActionRaise, 12, 5, 0, 0, bettingActionAllIn, 0},
		// ビッグブラインド: コール額は 0 でも場にベットがあるのでレイズになる。
		{bettingActionBet, 100, 10, 10, 0, bettingActionRaise, 10},
		{bettingActionAllIn, 100, 10, 10, 0, bettingActionRaise, 10},
	} {
		action, amount := correctFixedCPU(tc.action, 17, tc.chips, tc.lastBet, tc.currentBet, 10, tc.raises)
		if action != tc.wantAction || amount != tc.wantAmount {
			t.Errorf("input %+v: got %d/%d", tc, action, amount)
		}
	}
}

func TestFixedLimitRejectionPreservesState(t *testing.T) {
	for _, action := range []int{bettingActionBet, bettingActionAllIn} {
		h := setupHoldemForHumanAction(HoldemPhasePreFlop)
		h.config.BettingLimit, h.config.CpuMetaAI = BettingLimitFixed, true
		h.humanProfile = &BettingHumanProfile{}
		h.players[0].SetChips(1000)
		beforeChips, beforePot, beforeTurn, beforeProfile := h.players[0].GetChips(), h.pot, h.currentTurn, h.humanProfile.Export()
		if err := h.PlayerAction(action, h.config.BigBlind+1, 100); err == nil {
			t.Fatal("holdem accepted invalid action")
		}
		if h.players[0].GetChips() != beforeChips || h.pot != beforePot || h.currentTurn != beforeTurn || h.humanProfile.Export() != beforeProfile {
			t.Error("holdem state changed")
		}
		o := setupOmahaForHumanAction(OmahaPhasePreFlop)
		o.config.BettingLimit, o.config.CpuMetaAI = BettingLimitFixed, true
		o.humanProfile = &BettingHumanProfile{}
		o.players[0].SetChips(1000)
		beforeChips, beforePot, beforeTurn, beforeProfile = o.players[0].GetChips(), o.pot, o.currentTurn, o.humanProfile.Export()
		if err := o.PlayerAction(action, o.config.BigBlind+1, 100); err == nil {
			t.Fatal("omaha accepted invalid action")
		}
		if o.players[0].GetChips() != beforeChips || o.pot != beforePot || o.currentTurn != beforeTurn || o.humanProfile.Export() != beforeProfile {
			t.Error("omaha state changed")
		}
	}
}

func TestFixedLimitErrorTranslations(t *testing.T) {
	err := validateFixedAction(bettingActionBet, 11, 100, 0, 10, 0).(*DomainError)
	for lang, want := range map[string]string{"en": "Bet or raise must be {{amount}}.", "ja": "ベットまたはレイズは{{amount}}にしてください。"} {
		if got := i18n.TForLang(lang, err.MessageCode()); got != want {
			t.Errorf("%s: got %q", lang, got)
		}
	}
	if err.MessageParams()["amount"] != "10" {
		t.Errorf("amount: %v", err.MessageParams())
	}
}

func TestFixedLimitCPUDecisions(t *testing.T) {
	h := setupHoldemForHumanAction(HoldemPhasePreFlop)
	h.config.BettingLimit = BettingLimitFixed
	h.pot = 1000
	o := setupOmahaForHumanAction(OmahaPhasePreFlop)
	o.config.BettingLimit = BettingLimitFixed
	o.pot = 1000
	for name, decide := range map[string]func() (int, int){
		"holdem": func() (int, int) { return h.cpuDecide(1) },
		"omaha":  func() (int, int) { return o.cpuDecide(1) },
	} {
		t.Run(name, func(t *testing.T) {
			count := 0
			for i := 0; i < 3000; i++ {
				action, amount := decide()
				if action == bettingActionBet || action == bettingActionRaise {
					count++
					if amount != 10 {
						t.Fatalf("CPU amount %d, want 10", amount)
					}
				}
				if action == bettingActionAllIn {
					t.Fatal("CPU chose oversized all-in")
				}
			}
			if count == 0 {
				t.Fatal("no CPU bets or raises inspected")
			}
		})
	}
}

func TestFixedLimitNoBustInOneHand(t *testing.T) {
	for hand := 0; hand < 300; hand++ {
		hc := DefaultHoldemConfig()
		hc.TableSize, hc.InitChips, hc.BettingLimit = 6, 1000, BettingLimitFixed
		h := NewHoldem(NewTrumpCards(0), NewPlayersForTable(6), hc)
		if err := h.Reset(); err != nil {
			t.Fatal(err)
		}
		if !h.gameEndFlag && h.players[h.currentTurn].GetIsHuman() {
			if err := h.PlayerAction(HoldemActionFold, 0, 0); err != nil {
				t.Fatal(err)
			}
		}
		for _, p := range h.players {
			if p.GetChips() <= 0 {
				t.Fatalf("holdem hand %d: player busted", hand)
			}
		}
		oc := DefaultOmahaConfig()
		oc.TableSize, oc.InitChips, oc.BettingLimit = 6, 1000, BettingLimitFixed
		o := NewOmaha(NewTrumpCards(0), NewOmahaPlayersForTable(6), oc)
		if err := o.Reset(); err != nil {
			t.Fatal(err)
		}
		if !o.gameEndFlag && o.players[o.currentTurn].GetIsHuman() {
			if err := o.PlayerAction(OmahaActionFold, 0, 0); err != nil {
				t.Fatal(err)
			}
		}
		for _, p := range o.players {
			if p.GetChips() <= 0 {
				t.Fatalf("omaha hand %d: player busted", hand)
			}
		}
	}
}

func TestFixedLimitCPUHands(t *testing.T) {
	for _, seats := range []int{4, 6, 9} {
		t.Run(strconv.Itoa(seats), func(t *testing.T) {
			inspected := 0
			check := func(log []*ActionLogEntry, bb int) {
				chips, bets := make([]int, seats), make([]int, seats)
				for i := range chips {
					chips[i] = 1000
				}
				last, raises, size := 0, 0, bb
				for _, entry := range log {
					switch {
					case strings.HasSuffix(entry.DetailCode, ".dealtFlop"):
						clear(bets)
						last, raises, size = 0, 0, bb
					case strings.HasSuffix(entry.DetailCode, ".dealtTurn"), strings.HasSuffix(entry.DetailCode, ".dealtRiver"):
						clear(bets)
						last, raises, size = 0, 0, 2*bb
					}
					if entry.PlayerIdx < 0 || entry.PlayerIdx >= seats {
						continue
					}
					idx := entry.PlayerIdx
					amount, _ := strconv.Atoi(entry.DetailParams["amount"])
					switch entry.ActionType {
					case "blind":
						chips[idx] -= amount
						bets[idx] += amount
						last = max(last, bets[idx])
					case "bet", "raise":
						if idx != 0 {
							inspected++
							if amount != size {
								t.Fatalf("seat %d: %s amount %d, want %d", idx, entry.ActionType, amount, size)
							}
						}
						paid := max(0, last-bets[idx]) + amount
						chips[idx] -= paid
						bets[idx] += paid
						last = bets[idx]
						raises++
						if raises > 4 {
							t.Fatalf("%d raises in one round", raises)
						}
					case "call":
						chips[idx] -= amount - bets[idx]
						bets[idx] = amount
					case "allin":
						if idx != 0 && !fixedAllInAllowed(chips[idx], max(0, last-bets[idx]), size, raises) {
							t.Fatalf("illegal CPU all-in: chips=%d call=%d size=%d raises=%d", chips[idx], last-bets[idx], size, raises)
						}
						chips[idx] -= amount - bets[idx]
						bets[idx] = amount
						if amount > last {
							raises++
							last = amount
						}
						if raises > 4 {
							t.Fatalf("%d raises in one round", raises)
						}
					}
				}
			}
			for hand := 0; hand < 300; hand++ {
				hc := DefaultHoldemConfig()
				hc.TableSize, hc.InitChips, hc.BettingLimit = seats, 1000, BettingLimitFixed
				h := NewHoldem(NewTrumpCards(0), NewPlayersForTable(seats), hc)
				if err := h.Reset(); err != nil {
					t.Fatal(err)
				}
				if !h.gameEndFlag && h.players[h.currentTurn].GetIsHuman() {
					if err := h.PlayerAction(HoldemActionFold, 0, 0); err != nil {
						t.Fatal(err)
					}
				}
				if h.lastCpuError != nil {
					t.Fatalf("holdem CPU action: %v", h.lastCpuError)
				}
				check(h.actionLog, hc.BigBlind)
				oc := DefaultOmahaConfig()
				oc.TableSize, oc.InitChips, oc.BettingLimit = seats, 1000, BettingLimitFixed
				o := NewOmaha(NewTrumpCards(0), NewOmahaPlayersForTable(seats), oc)
				if err := o.Reset(); err != nil {
					t.Fatal(err)
				}
				if !o.gameEndFlag && o.players[o.currentTurn].GetIsHuman() {
					if err := o.PlayerAction(OmahaActionFold, 0, 0); err != nil {
						t.Fatal(err)
					}
				}
				if o.lastCpuError != nil {
					t.Fatalf("omaha CPU action: %v", o.lastCpuError)
				}
				check(o.actionLog, oc.BigBlind)
			}
			if inspected == 0 {
				t.Fatal("no CPU bets or raises inspected")
			}
		})
	}
}

func TestFixedLimitAcceptsLegalHumanBet(t *testing.T) {
	// リバーで打つ。山札が空の卓なので、途中のラウンドだと次の場札を配れない。
	board := []*Card{
		NewCard(CardDesignSpade, 2, false), NewCard(CardDesignHeart, 3, false), NewCard(CardDesignDiamond, 5, false),
		NewCard(CardDesignClover, 9, false), NewCard(CardDesignSpade, 13, false),
	}

	h := setupHoldemForHumanAction(HoldemPhaseRiver)
	h.config.BettingLimit = BettingLimitFixed
	h.SetCommunityCards(board)
	size := 2 * h.config.BigBlind
	if err := h.PlayerAction(HoldemActionBet, h.config.BigBlind, 1); err == nil {
		t.Error("holdem accepted a small bet on the river")
	}
	if err := h.PlayerAction(HoldemActionBet, size, 1); err != nil {
		t.Errorf("holdem rejected the big bet: %v", err)
	}

	o := setupOmahaForHumanAction(OmahaPhaseRiver)
	o.config.BettingLimit = BettingLimitFixed
	o.SetCommunityCards(board)
	if err := o.PlayerAction(OmahaActionBet, o.config.BigBlind, 1); err == nil {
		t.Error("omaha accepted a small bet on the river")
	}
	if err := o.PlayerAction(OmahaActionBet, size, 1); err != nil {
		t.Errorf("omaha rejected the big bet: %v", err)
	}
}
