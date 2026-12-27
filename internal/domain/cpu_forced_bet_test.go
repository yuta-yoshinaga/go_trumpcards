//go:build test

package domain

import (
	"fmt"
	"testing"
)

func TestCPUForcedBetRaises(t *testing.T) {
	for _, limit := range []BettingLimitType{BettingLimitPotLimit, BettingLimitNoLimit} {
		for _, name := range []string{"holdem", "omaha", "shortdeck", "pineapple", "dramaha", "indian"} {
			t.Run(fmt.Sprintf("%s/%d", name, limit), func(t *testing.T) {
				var decide func() (int, int)
				var execute func(int, int, int) error
				var last func() int
				cards := []*Card{NewCard(CardDesignSpade, 1, false), NewCard(CardDesignHeart, 1, false), NewCard(CardDesignSpade, 13, false), NewCard(CardDesignHeart, 13, false), NewCard(CardDesignClover, 12, false)}
				switch name {
				case "holdem":
					g := newInternalTestHoldem()
					g.config.BettingLimit = limit
					g.phase, g.lastBet, g.minRaise, g.pot = HoldemPhasePreFlop, 10, 10, 40
					g.actedFlags = make([]bool, len(g.players))
					for _, p := range g.players {
						p.SetChips(1000)
						p.SetCurrentBet(10)
						for _, c := range cards[:2] {
							p.AddCard(c)
						}
					}
					decide, execute, last = func() (int, int) { return g.cpuDecide(1) }, g.executeAction, func() int { return g.lastBet }
				case "omaha":
					g := newInternalTestOmaha()
					g.config.BettingLimit = limit
					g.phase, g.lastBet, g.minRaise, g.pot = OmahaPhasePreFlop, 10, 10, 40
					g.actedFlags = make([]bool, len(g.players))
					for _, p := range g.players {
						p.SetChips(1000)
						p.SetCurrentBet(10)
						for _, c := range cards[:4] {
							p.AddCard(c)
						}
					}
					decide, execute, last = func() (int, int) { return g.cpuDecide(1) }, g.executeAction, func() int { return g.lastBet }
				case "shortdeck":
					g := NewShortDeck(NewTrumpCards(0), NewShortDeckPlayersForTable(4), DefaultShortDeckConfig())
					g.config.BettingLimit = limit
					g.phase, g.lastBet, g.minRaise, g.pot = ShortDeckPhasePreFlop, 10, 10, 40
					g.actedFlags = make([]bool, len(g.players))
					for _, p := range g.players {
						p.SetChips(1000)
						p.SetCurrentBet(10)
						for _, c := range cards[:2] {
							p.AddCard(c)
						}
					}
					decide, execute, last = func() (int, int) { return g.cpuDecide(1) }, g.executeAction, func() int { return g.lastBet }
				case "pineapple":
					g := newTestPineapple()
					g.config.BettingLimit = limit
					g.phase, g.lastBet, g.minRaise, g.pot = PineapplePhasePreFlop, 10, 10, 40
					g.actedFlags = make([]bool, len(g.players))
					for _, p := range g.players {
						p.SetChips(1000)
						p.SetCurrentBet(10)
						for _, c := range cards[:3] {
							p.AddCard(c)
						}
					}
					decide, execute, last = func() (int, int) { return g.cpuDecide(1) }, g.executeAction, func() int { return g.lastBet }
				case "dramaha":
					g := newInternalTestDramaha()
					g.config.BettingLimit = limit
					g.phase, g.lastBet, g.minRaise, g.pot = DramahaPhasePreFlop, 10, 10, 40
					g.actedFlags = make([]bool, len(g.players))
					for _, p := range g.players {
						p.SetChips(1000)
						p.SetCurrentBet(10)
						for _, c := range cards[:5] {
							p.AddCard(c)
						}
					}
					decide, execute, last = func() (int, int) { return g.cpuDecide(1) }, g.executeAction, func() int { return g.lastBet }
				case "indian":
					g, players := newIndianPokerTestGame(defaultTestConfig())
					g.config.BettingLimit = limit
					g.lastBet, g.minRaise, g.pot = 10, 10, 40
					g.actedFlags = make([]bool, len(players))
					for _, p := range players {
						p.SetChips(1000)
						p.SetCurrentBet(10)
						p.AddCard(NewCard(CardDesignSpade, 2, false))
					}
					decide, execute, last = func() (int, int) { return g.cpuDecide(1) }, g.executeAction, func() int { return g.lastBet }
				}
				for i := 0; i < 1000; i++ {
					action, amount := decide()
					if action == bettingActionRaise {
						if err := execute(1, action, amount); err != nil {
							t.Fatalf("raise rejected: %v", err)
						}
						if last() <= 10 {
							t.Fatalf("lastBet did not increase: %d", last())
						}
						return
					}
				}
				t.Fatal("CPU never raised the forced bet")
			})
		}
	}
}

func TestCPUBetToRaise(t *testing.T) {
	for _, tc := range []struct{ action, amount, last, min, wantAction, wantAmount int }{
		{bettingActionBet, 5, 0, 10, bettingActionBet, 5},
		{bettingActionBet, 5, 10, 10, bettingActionRaise, 10},
		{bettingActionBet, 20, 10, 10, bettingActionRaise, 20},
		{bettingActionRaise, 5, 10, 10, bettingActionRaise, 5},
		{bettingActionCheck, 5, 10, 10, bettingActionCheck, 5},
		{bettingActionAllIn, 5, 10, 10, bettingActionAllIn, 5},
	} {
		action, amount := cpuBetToRaise(tc.action, tc.amount, tc.last, tc.min, 0)
		if action != tc.wantAction || amount != tc.wantAmount {
			t.Errorf("%+v: got %d/%d", tc, action, amount)
		}
	}
	for _, tc := range []struct{ amount, min, max, wantAction, wantAmount int }{
		{5, 10, 9, bettingActionCheck, 0},
		{5, 10, 10, bettingActionRaise, 10},
	} {
		action, amount := cpuBetToRaise(bettingActionBet, tc.amount, 10, tc.min, tc.max)
		if action != tc.wantAction || amount != tc.wantAmount {
			t.Errorf("%+v: got %d/%d", tc, action, amount)
		}
	}
}
