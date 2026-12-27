package domain

import (
	"strconv"
	"strings"
	"testing"
)

func TestCommunityFixedRejectsOversizedAllIn(t *testing.T) {
	o := setupDramahaForHumanAction(DramahaPhaseFlop)
	o.config.BettingLimit = BettingLimitFixed
	if err := o.PlayerAction(DramahaActionAllIn, 0, 0); err == nil {
		t.Fatal("accepted oversized all-in")
	}
}

type communityFixedGame interface {
	GetFixedBetAmount() int
	GetMaxBetAmount() int
	GetMinRaise() int
	IsAllInAllowed() bool
	PlayerAction(int, int, int) error
	Reset() error
	GetGameEndFlag() bool
	GetCurrentTurn() int
	GetLastCpuError() error
	GetActionLog() []*ActionLogEntry
}

func TestCommunityFixedAmounts(t *testing.T) {
	sc := DefaultShortDeckConfig()
	sc.BettingLimit = BettingLimitFixed
	sd := NewShortDeck(NewTrumpCardsShortDeck(), NewShortDeckPlayersForTable(4), sc)
	pc := DefaultPineappleConfig()
	pc.BettingLimit = BettingLimitFixed
	p := NewPineapple(NewTrumpCards(0), NewPineapplePlayersForTable(4), pc)
	dc := DefaultDramahaConfig()
	dc.BettingLimit = BettingLimitFixed
	d := NewDramaha(NewTrumpCards(0), NewDramahaPlayersForTable(4), dc)
	for _, tc := range []struct {
		name     string
		game     communityFixedGame
		setPhase func(int)
		bb       int
		phases   []int
	}{
		{"shortdeck", sd, func(n int) { sd.phase = n }, sc.BigBlind, []int{ShortDeckPhasePreFlop, ShortDeckPhaseFlop, ShortDeckPhaseTurn, ShortDeckPhaseRiver}},
		{"pineapple", p, func(n int) { p.phase = n }, pc.BigBlind, []int{PineapplePhasePreFlop, PineapplePhaseFlop, PineapplePhaseTurn, PineapplePhaseRiver, PineapplePhaseDiscard}},
		{"dramaha", d, func(n int) { d.phase = n }, dc.BigBlind, []int{DramahaPhasePreFlop, DramahaPhaseFlop, DramahaPhaseTurn, DramahaPhaseRiver, DramahaPhaseDraw}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for i, phase := range tc.phases {
				tc.setPhase(phase)
				want := tc.bb
				if i == 2 || i == 3 {
					want *= 2
				}
				if tc.game.GetFixedBetAmount() != want || tc.game.GetMinRaise() != want || tc.game.GetMaxBetAmount() != want {
					t.Fatalf("phase %d: fixed=%d min=%d max=%d want=%d", phase, tc.game.GetFixedBetAmount(), tc.game.GetMinRaise(), tc.game.GetMaxBetAmount(), want)
				}
			}
		})
	}
	for _, limit := range []BettingLimitType{BettingLimitNoLimit, BettingLimitPotLimit} {
		sd.config.BettingLimit = limit
		p.config.BettingLimit = limit
		d.config.BettingLimit = limit
		for _, g := range []communityFixedGame{sd, p, d} {
			if g.GetFixedBetAmount() != 0 || !g.IsAllInAllowed() {
				t.Fatal("non-fixed limit changed")
			}
		}
	}
}

func TestCommunityFixedCPUHands(t *testing.T) {
	for _, name := range []string{"ShortDeck", "Pineapple", "CrazyPineapple", "IrishPoker", "Dramaha"} {
		t.Run(name, func(t *testing.T) {
			inspected := 0
			for hand := 0; hand < 200; hand++ {
				var g communityFixedGame
				var chips func(int) int
				bb := 0
				switch name {
				case "ShortDeck":
					c := DefaultShortDeckConfig()
					c.TableSize, c.InitChips, c.BettingLimit = 4, 1000, BettingLimitFixed
					bb = c.BigBlind
					x := NewShortDeck(NewTrumpCardsShortDeck(), NewShortDeckPlayersForTable(4), c)
					g = x
					chips = func(i int) int { return x.players[i].GetChips() }
				case "Dramaha":
					c := DefaultDramahaConfig()
					c.TableSize, c.InitChips, c.BettingLimit = 4, 1000, BettingLimitFixed
					bb = c.BigBlind
					x := NewDramaha(NewTrumpCards(0), NewDramahaPlayersForTable(4), c)
					g = x
					chips = func(i int) int { return x.players[i].GetChips() }
				default:
					c := DefaultPineappleConfig()
					c.TableSize, c.InitChips, c.BettingLimit = 4, 1000, BettingLimitFixed
					bb = c.BigBlind
					players := NewPineapplePlayersForTable(4)
					var x *Pineapple
					switch name {
					case "Pineapple":
						x = NewPineapple(NewTrumpCards(0), players, c)
					case "CrazyPineapple":
						x = NewCrazyPineapple(NewTrumpCards(0), players, c)
					default:
						x = NewIrishPoker(NewTrumpCards(0), players, c)
					}
					g = x
					chips = func(i int) int { return x.players[i].GetChips() }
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
				for i := 0; i < 4; i++ {
					if chips(i) <= 0 {
						t.Fatalf("hand %d seat %d busted", hand, i)
					}
				}
				raises, size := 0, bb
				for _, e := range g.GetActionLog() {
					switch {
					case strings.HasSuffix(e.DetailCode, ".dealtFlop"):
						raises, size = 0, bb
					case strings.HasSuffix(e.DetailCode, ".dealtTurn"), strings.HasSuffix(e.DetailCode, ".dealtRiver"):
						raises, size = 0, 2*bb
					}
					if e.PlayerIdx < 0 || e.PlayerIdx >= 4 {
						continue
					}
					if e.ActionType == "bet" || e.ActionType == "raise" {
						amount, _ := strconv.Atoi(e.DetailParams["amount"])
						inspected++
						if amount != size {
							t.Fatalf("hand %d %s amount=%d want=%d", hand, e.ActionType, amount, size)
						}
						raises++
						if raises > 4 {
							t.Fatalf("hand %d: %d raises", hand, raises)
						}
					}
				}
			}
			if inspected == 0 {
				t.Fatal("no bets inspected")
			}
		})
	}
}

func TestCommunityFixedHumanActions(t *testing.T) {
	t.Run("ShortDeck", func(t *testing.T) {
		for _, action := range []int{bettingActionBet, bettingActionRaise, bettingActionAllIn} {
			cfg := DefaultShortDeckConfig()
			cfg.BettingLimit = BettingLimitFixed
			cfg.CpuMetaAI = true
			players := []*ShortDeckPlayer{NewShortDeckPlayer(true, HoldemStyleTAG), NewShortDeckPlayer(true, HoldemStyleTAG)}
			for _, player := range players {
				player.SetChips(1000)
			}
			s := NewShortDeck(NewTrumpCardsShortDeck(), players, cfg)
			s.phase = ShortDeckPhaseTurn
			s.currentTurn = 0
			s.pot = 30
			s.minRaise = 1000
			s.actedFlags = []bool{false, false}
			s.humanProfile = &BettingHumanProfile{}
			before := s.humanProfile.Export()
			if s.IsAllInAllowed() {
				t.Fatal("oversized all-in allowed")
			}
			if err := s.PlayerAction(action, cfg.BigBlind+1, 100); err == nil {
				t.Fatalf("accepted invalid action %d", action)
			}
			if players[0].GetChips() != 1000 || s.pot != 30 || s.currentTurn != 0 || s.humanProfile.Export() != before {
				t.Fatal("rejection changed state")
			}
		}
		cfg := DefaultShortDeckConfig()
		cfg.BettingLimit = BettingLimitFixed
		players := []*ShortDeckPlayer{NewShortDeckPlayer(true, HoldemStyleTAG), NewShortDeckPlayer(true, HoldemStyleTAG)}
		for _, player := range players {
			player.SetChips(1000)
		}
		s := NewShortDeck(NewTrumpCardsShortDeck(), players, cfg)
		s.phase = ShortDeckPhaseTurn
		s.currentTurn = 0
		s.pot = 30
		s.lastBet = cfg.BigBlind
		s.minRaise = 1000
		s.actedFlags = []bool{false, false}
		if err := s.PlayerAction(bettingActionRaise, 2*cfg.BigBlind, 0); err != nil {
			t.Fatalf("valid raise: %v", err)
		}
		s.currentTurn = 0
		s.lastBet = 0
		s.raiseCount = 0
		players[0].SetCurrentBet(0)
		s.actedFlags = []bool{false, false}
		if err := s.PlayerAction(bettingActionBet, 2*cfg.BigBlind, 0); err != nil {
			t.Fatalf("valid bet: %v", err)
		}
	})
	t.Run("Pineapple", func(t *testing.T) {
		for _, action := range []int{bettingActionBet, bettingActionRaise, bettingActionAllIn} {
			cfg := DefaultPineappleConfig()
			cfg.BettingLimit = BettingLimitFixed
			cfg.CpuMetaAI = true
			players := []*PineapplePlayer{NewPineapplePlayer(true, HoldemStyleTAG), NewPineapplePlayer(true, HoldemStyleTAG)}
			for _, player := range players {
				player.SetChips(1000)
			}
			p := NewPineapple(NewTrumpCards(0), players, cfg)
			p.phase = PineapplePhaseTurn
			p.currentTurn = 0
			p.pot = 30
			p.minRaise = 1000
			p.actedFlags = []bool{false, false}
			p.humanProfile = &BettingHumanProfile{}
			before := p.humanProfile.Export()
			if p.IsAllInAllowed() {
				t.Fatal("oversized all-in allowed")
			}
			if err := p.PlayerAction(action, cfg.BigBlind+1, 100); err == nil {
				t.Fatalf("accepted invalid action %d", action)
			}
			if players[0].GetChips() != 1000 || p.pot != 30 || p.currentTurn != 0 || p.humanProfile.Export() != before {
				t.Fatal("rejection changed state")
			}
		}
		cfg := DefaultPineappleConfig()
		cfg.BettingLimit = BettingLimitFixed
		players := []*PineapplePlayer{NewPineapplePlayer(true, HoldemStyleTAG), NewPineapplePlayer(true, HoldemStyleTAG)}
		for _, player := range players {
			player.SetChips(1000)
		}
		p := NewPineapple(NewTrumpCards(0), players, cfg)
		p.phase = PineapplePhaseTurn
		p.currentTurn = 0
		p.pot = 30
		p.lastBet = cfg.BigBlind
		p.minRaise = 1000
		p.actedFlags = []bool{false, false}
		if err := p.PlayerAction(bettingActionRaise, 2*cfg.BigBlind, 0); err != nil {
			t.Fatalf("valid raise: %v", err)
		}
		p.currentTurn = 0
		p.lastBet = 0
		p.raiseCount = 0
		players[0].SetCurrentBet(0)
		p.actedFlags = []bool{false, false}
		if err := p.PlayerAction(bettingActionBet, 2*cfg.BigBlind, 0); err != nil {
			t.Fatalf("valid bet: %v", err)
		}
	})
	t.Run("Dramaha", func(t *testing.T) {
		for _, action := range []int{bettingActionBet, bettingActionRaise, bettingActionAllIn} {
			cfg := DefaultDramahaConfig()
			cfg.BettingLimit = BettingLimitFixed
			cfg.CpuMetaAI = true
			players := []*DramahaPlayer{NewDramahaPlayer(true, HoldemStyleTAG), NewDramahaPlayer(true, HoldemStyleTAG)}
			for _, player := range players {
				player.SetChips(1000)
			}
			d := NewDramaha(NewTrumpCards(0), players, cfg)
			d.phase = DramahaPhaseTurn
			d.currentTurn = 0
			d.pot = 30
			d.minRaise = 1000
			d.actedFlags = []bool{false, false}
			d.humanProfile = &BettingHumanProfile{}
			before := d.humanProfile.Export()
			if d.IsAllInAllowed() {
				t.Fatal("oversized all-in allowed")
			}
			if err := d.PlayerAction(action, cfg.BigBlind+1, 100); err == nil {
				t.Fatalf("accepted invalid action %d", action)
			}
			if players[0].GetChips() != 1000 || d.pot != 30 || d.currentTurn != 0 || d.humanProfile.Export() != before {
				t.Fatal("rejection changed state")
			}
		}
		cfg := DefaultDramahaConfig()
		cfg.BettingLimit = BettingLimitFixed
		players := []*DramahaPlayer{NewDramahaPlayer(true, HoldemStyleTAG), NewDramahaPlayer(true, HoldemStyleTAG)}
		for _, player := range players {
			player.SetChips(1000)
		}
		d := NewDramaha(NewTrumpCards(0), players, cfg)
		d.phase = DramahaPhaseTurn
		d.currentTurn = 0
		d.pot = 30
		d.lastBet = cfg.BigBlind
		d.minRaise = 1000
		d.actedFlags = []bool{false, false}
		if err := d.PlayerAction(bettingActionRaise, 2*cfg.BigBlind, 0); err != nil {
			t.Fatalf("valid raise: %v", err)
		}
		d.currentTurn = 0
		d.lastBet = 0
		d.raiseCount = 0
		players[0].SetCurrentBet(0)
		d.actedFlags = []bool{false, false}
		if err := d.PlayerAction(bettingActionBet, 2*cfg.BigBlind, 0); err != nil {
			t.Fatalf("valid bet: %v", err)
		}
	})
}
