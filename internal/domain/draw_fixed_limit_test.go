//go:build test

package domain

import (
	"fmt"
	"testing"
)

func TestDrawFixedLimitAmounts(t *testing.T) {
	p := NewDefaultPoker()
	b := NewDefaultBadugi()
	d := NewDefaultDeuceToSeven()
	i := NewDefaultIndianPoker()
	i.config.BettingLimit = BettingLimitFixed
	tests := []struct {
		name string
		game any
		want int
	}{
		{"poker", p, p.config.MinBet}, {"badugi", b, b.config.MinBet}, {"deuce", d, d.config.MinBet}, {"indian", i, i.config.Ante},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			g, ok := tt.game.(interface{ GetFixedBetAmount() int })
			if !ok {
				t.Fatal("missing fixed bet amount")
			}
			if got := g.GetFixedBetAmount(); got != tt.want {
				t.Fatalf("got %d, want %d", got, tt.want)
			}
		})
	}
}

func TestDrawFixedRoundsAndActions(t *testing.T) {
	p, _ := setupPokerForHumanAction(PokerPhaseDeal)
	b, _ := setupBadugiForHumanBet(0)
	d, _ := setupDeuceToSevenForHumanBet(0)
	cfg := defaultTestConfig()
	cfg.BettingLimit = BettingLimitFixed
	i, ips := newIndianPokerTestGame(cfg)
	i.phase = IndianPokerPhaseBetting
	i.currentTurn = 0
	for _, pl := range ips {
		pl.AddCard(NewCard(CardDesignSpade, 5, false))
	}
	p.config.CpuMetaAI = true
	p.humanProfile = &BettingHumanProfile{}
	b.config.CpuMetaAI = true
	b.humanProfile = &BettingHumanProfile{}
	d.config.CpuMetaAI = true
	d.humanProfile = &BettingHumanProfile{}
	i.config.CpuMetaAI = true
	i.humanProfile = &IndianPokerHumanProfile{}
	type game interface {
		GetFixedBetAmount() int
		GetMaxBetAmount() int
		GetMinRaise() int
		IsAllInAllowed() bool
		PlayerAction(int, int, int) error
	}
	tests := []struct {
		name     string
		g        game
		snapshot func() string
		late     func()
		size     int
	}{
		{"poker", p, func() string {
			return fmt.Sprintf("%d/%d/%d/%d/%+v", p.players[0].GetChips(), p.round.pot, p.round.currentTurn, p.round.lastHumanPlayMs, p.humanProfile.Export())
		}, func() { p.round.phase = PokerPhaseSecondBet }, p.config.MinBet},
		{"badugi", b, func() string {
			return fmt.Sprintf("%d/%d/%d/%d/%+v", b.players[0].GetChips(), b.round.pot, b.round.currentTurn, b.round.lastHumanPlayMs, b.humanProfile.Export())
		}, func() { b.round.phase = BadugiPhaseBet; b.round.drawIndex = 2 }, b.config.MinBet},
		{"deuce", d, func() string {
			return fmt.Sprintf("%d/%d/%d/%d/%+v", d.players[0].GetChips(), d.round.pot, d.round.currentTurn, d.round.lastHumanPlayMs, d.humanProfile.Export())
		}, func() { d.round.phase = DeuceToSevenPhaseBet; d.round.drawIndex = 2 }, d.config.MinBet},
		{"indian", i, func() string {
			return fmt.Sprintf("%d/%d/%d/%d/%+v", i.players[0].GetChips(), i.pot, i.currentTurn, i.lastHumanPlayMs, i.humanProfile.Export())
		}, func() {}, i.config.Ante},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if tt.g.GetFixedBetAmount() != tt.size || tt.g.GetMaxBetAmount() != tt.size || tt.g.GetMinRaise() != tt.size {
				t.Fatal("incorrect early amount")
			}
			tt.late()
			want := tt.size
			if tt.name != "indian" {
				want *= 2
			}
			if tt.g.GetFixedBetAmount() != want || tt.g.GetMinRaise() != want {
				t.Fatalf("late amount %d want %d", tt.g.GetFixedBetAmount(), want)
			}
			before := tt.snapshot()
			if tt.g.IsAllInAllowed() {
				t.Fatal("oversized all-in allowed")
			}
			if tt.g.PlayerAction(bettingActionBet, want+1, 123) == nil {
				t.Fatal("wrong amount accepted")
			}
			if tt.g.PlayerAction(bettingActionRaise, want+1, 123) == nil {
				t.Fatal("wrong raise accepted")
			}
			if tt.g.PlayerAction(bettingActionAllIn, 0, 123) == nil {
				t.Fatal("all-in accepted")
			}
			if tt.snapshot() != before {
				t.Fatal("rejection changed state")
			}
			if err := tt.g.PlayerAction(bettingActionBet, want, 123); err != nil {
				t.Fatalf("correct bet rejected: %v", err)
			}
		})
	}
}

func TestDrawFixedHorseTripleDraw(t *testing.T) {
	g := NewDefaultEightGame()
	g.discipline = HorseTripleDraw
	g.startHand()
	if g.GetFixedBetAmount() <= 0 || g.GetFixedBetAmount() != g.GetMinRaise() || g.GetMaxBetAmount() != g.GetFixedBetAmount() {
		t.Fatal("triple draw fixed amount not delegated")
	}
}

func TestDrawFixedOtherLimits(t *testing.T) {
	for _, limit := range []BettingLimitType{BettingLimitPotLimit, BettingLimitNoLimit} {
		p := NewDefaultPoker()
		p.config.BettingLimit = limit
		b := NewDefaultBadugi()
		b.config.BettingLimit = limit
		d := NewDefaultDeuceToSeven()
		d.config.BettingLimit = limit
		i := NewDefaultIndianPoker()
		i.config.BettingLimit = limit
		for _, g := range []interface {
			GetFixedBetAmount() int
			IsAllInAllowed() bool
		}{p, b, d, i} {
			if g.GetFixedBetAmount() != 0 || !g.IsAllInAllowed() {
				t.Fatalf("limit %d: invalid fixed metadata", limit)
			}
		}
	}
}

func TestDrawFixedCPUHands(t *testing.T) {
	for _, name := range []string{"poker", "badugi", "deuce", "indian"} {
		t.Run(name, func(t *testing.T) {
			inspected := 0
			for hand := 0; hand < 200; hand++ {
				var g interface {
					Reset() error
					PlayerAction(int, int, int) error
					GetCurrentTurn() int
					GetGameEndFlag() bool
					GetLastCpuError() error
				}
				var chips func() []int
				var check func()
				inspect := func(action, amount, want int) {
					if action == bettingActionBet || action == bettingActionRaise {
						inspected++
						if amount != want {
							t.Fatalf("hand %d: action %d amount %d want %d", hand, action, amount, want)
						}
					}
				}
				switch name {
				case "poker":
					p := NewDefaultPoker()
					p.config.InitChips = 1000
					g = p
					chips = func() (a []int) {
						for _, pl := range p.players {
							a = append(a, pl.GetChips())
						}
						return
					}
					check = func() {
						n := 0
						late := false
						raises := 0
						for _, e := range p.GetActionLog() {
							if e.ActionType == "exchange" && !late {
								late = true
								raises = 0
							}
							if e.ActionType == "bet" || e.ActionType == "raise" {
								for n < len(p.round.cpuActions) && p.round.cpuActions[n].Action != bettingActionBet && p.round.cpuActions[n].Action != bettingActionRaise {
									n++
								}
								if n >= len(p.round.cpuActions) {
									t.Fatal("missing CPU action")
								}
								a := p.round.cpuActions[n]
								n++
								want := p.config.MinBet
								if late {
									want *= 2
								}
								inspect(a.Action, a.Amount, want)
								raises++
								if raises > 4 {
									t.Fatal("raise cap exceeded")
								}
							}
						}
					}
				case "badugi":
					b := NewDefaultBadugi()
					b.config.InitChips = 1000
					g = b
					chips = func() (a []int) {
						for _, pl := range b.players {
							a = append(a, pl.GetChips())
						}
						return
					}
					check = func() {
						counts := map[int]int{}
						for _, a := range b.GetCpuActions() {
							want := b.config.MinBet
							if a.DrawIndex >= 2 {
								want *= 2
							}
							inspect(a.Action, a.Amount, want)
							if a.Action == bettingActionBet || a.Action == bettingActionRaise {
								counts[a.DrawIndex]++
								if counts[a.DrawIndex] > 4 {
									t.Fatal("raise cap exceeded")
								}
							}
						}
					}
				case "deuce":
					d := NewDefaultDeuceToSeven()
					d.config.InitChips = 1000
					g = d
					chips = func() (a []int) {
						for _, pl := range d.players {
							a = append(a, pl.GetChips())
						}
						return
					}
					check = func() {
						counts := map[int]int{}
						for _, a := range d.GetCpuActions() {
							want := d.config.MinBet
							if a.DrawIndex >= 2 {
								want *= 2
							}
							inspect(a.Action, a.Amount, want)
							if a.Action == bettingActionBet || a.Action == bettingActionRaise {
								counts[a.DrawIndex]++
								if counts[a.DrawIndex] > 4 {
									t.Fatal("raise cap exceeded")
								}
							}
						}
					}
				case "indian":
					i := NewDefaultIndianPoker()
					i.config.InitChips = 1000
					i.config.BettingLimit = BettingLimitFixed
					g = i
					chips = func() (a []int) {
						for _, pl := range i.players {
							a = append(a, pl.GetChips())
						}
						return
					}
					check = func() {
						count := 0
						for _, a := range i.GetCpuActions() {
							inspect(a.Action, a.Amount, i.config.Ante)
							if a.Action == bettingActionBet || a.Action == bettingActionRaise {
								count++
								if count > 4 {
									t.Fatal("raise cap exceeded")
								}
							}
						}
					}
				}
				if err := g.Reset(); err != nil {
					t.Fatal(err)
				}
				if !g.GetGameEndFlag() && g.GetCurrentTurn() == 0 {
					if err := g.PlayerAction(bettingActionFold, 0, 0); err != nil {
						t.Fatal(err)
					}
				}
				if err := g.GetLastCpuError(); err != nil {
					t.Fatalf("hand %d: %v", hand, err)
				}
				for _, c := range chips() {
					if c <= 0 {
						t.Fatalf("hand %d busted", hand)
					}
				}
				check()
			}
			if inspected == 0 {
				t.Fatal("no bets or raises inspected")
			}
		})
	}
}

func TestDrawFixedEveryRound(t *testing.T) {
	b := NewDefaultBadugi()
	d := NewDefaultDeuceToSeven()
	for n := 0; n < 4; n++ {
		b.round.phase = BadugiPhaseBet
		d.round.phase = DeuceToSevenPhaseBet
		b.round.drawIndex = n
		d.round.drawIndex = n
		multiple := 1
		if n >= 2 {
			multiple = 2
		}
		if b.GetFixedBetAmount() != b.config.MinBet*multiple || d.GetFixedBetAmount() != d.config.MinBet*multiple {
			t.Fatalf("draw %d: badugi %d deuce %d", n, b.GetFixedBetAmount(), d.GetFixedBetAmount())
		}
	}
}

func TestDrawFixedRaiseIgnoresStaleMinimum(t *testing.T) {
	p, _ := setupPokerForHumanAction(PokerPhaseSecondBet)
	p.round.lastBet = 10
	p.round.minRaise = 100
	b, _ := setupBadugiForHumanBet(2)
	b.round.lastBet = 10
	b.round.minRaise = 100
	d, _ := setupDeuceToSevenForHumanBet(2)
	d.round.lastBet = 10
	d.round.minRaise = 100
	cfg := defaultTestConfig()
	cfg.BettingLimit = BettingLimitFixed
	i, _ := newIndianPokerTestGame(cfg)
	i.phase = IndianPokerPhaseBetting
	i.lastBet = 10
	i.minRaise = 100
	for _, tt := range []struct {
		name   string
		size   int
		action func(int, int, int) error
		last   func() int
	}{
		{"poker", p.GetFixedBetAmount(), p.executeAction, p.GetLastBet}, {"badugi", b.GetFixedBetAmount(), b.executeAction, b.GetLastBet}, {"deuce", d.GetFixedBetAmount(), d.executeAction, d.GetLastBet}, {"indian", i.GetFixedBetAmount(), i.executeAction, i.GetLastBet},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.action(0, bettingActionRaise, tt.size); err != nil {
				t.Fatal(err)
			}
			if tt.last() != 10+tt.size {
				t.Fatalf("last bet %d", tt.last())
			}
		})
	}
}
