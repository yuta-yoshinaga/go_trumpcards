//go:build test

package domain

import (
	"fmt"
	"strconv"
	"strings"
	"testing"
)

func TestFixedLimitStudCompletion(t *testing.T) {
	for name, game := range map[string]interface{}{"seven": setupSevenCardStudForHumanAction(SevenCardStudPhaseThirdStreet), "five": setupFiveCardStudForHumanAction(FiveCardStudPhaseSecondStreet), "queen": setupFollowTheQueenForHumanAction(FollowTheQueenPhaseThirdStreet)} {
		t.Run(name, func(t *testing.T) {
			g, ok := game.(interface {
				GetFixedBetAmount() int
				GetMinRaise() int
				IsAllInAllowed() bool
				PlayerAction(int, int, int) error
			})
			if !ok {
				t.Fatal("fixed limit interface missing")
			}
			var snapshot func() string
			switch s := game.(type) {
			case *SevenCardStud:
				s.config.CpuMetaAI = true
				s.humanProfile = &BettingHumanProfile{}
				snapshot = func() string {
					return fmt.Sprintf("%d/%d/%d/%+v", s.players[0].GetChips(), s.pot, s.currentTurn, s.humanProfile.Export())
				}
				s.config.BettingLimit = BettingLimitFixed
				s.config.SmallBet = 5
				s.lastBet = 2
				s.minRaise = 5
			case *FiveCardStud:
				s.config.CpuMetaAI = true
				s.humanProfile = &BettingHumanProfile{}
				snapshot = func() string {
					return fmt.Sprintf("%d/%d/%d/%+v", s.players[0].GetChips(), s.pot, s.currentTurn, s.humanProfile.Export())
				}
				s.config.BettingLimit = BettingLimitFixed
				s.config.SmallBet = 5
				s.lastBet = 2
				s.minRaise = 5
			case *FollowTheQueen:
				s.config.CpuMetaAI = true
				s.humanProfile = &BettingHumanProfile{}
				snapshot = func() string {
					return fmt.Sprintf("%d/%d/%d/%+v", s.players[0].GetChips(), s.pot, s.currentTurn, s.humanProfile.Export())
				}
				s.config.BettingLimit = BettingLimitFixed
				s.config.SmallBet = 5
				s.lastBet = 2
				s.minRaise = 5
			}
			if g.GetFixedBetAmount() != 3 || g.GetMinRaise() != 3 {
				t.Fatalf("completion: fixed=%d min=%d", g.GetFixedBetAmount(), g.GetMinRaise())
			}
			if g.IsAllInAllowed() {
				t.Fatal("oversized all-in allowed")
			}
			before := snapshot()
			if err := g.PlayerAction(bettingActionRaise, 5, 0); err == nil {
				t.Fatal("wrong raise accepted")
			}
			if err := g.PlayerAction(bettingActionAllIn, 0, 0); err == nil {
				t.Fatal("oversized all-in accepted")
			}
			if snapshot() != before {
				t.Fatal("rejected actions changed state")
			}
			if err := g.PlayerAction(bettingActionRaise, 3, 0); err != nil {
				t.Fatalf("completion rejected: %v", err)
			}
		})
	}
}

func TestFixedLimitStudRaiseBoundaries(t *testing.T) {
	for _, tc := range []struct{ last, want int }{{0, 5}, {2, 3}, {4, 1}, {5, 5}, {10, 5}} {
		if got := fixedStudRaise(5, tc.last); got != tc.want {
			t.Errorf("last %d: got %d want %d", tc.last, got, tc.want)
		}
	}
}

func TestFixedLimitHorseStud(t *testing.T) {
	for _, d := range []HorseDiscipline{HorseRazz, HorseStud, HorseStudHiLo} {
		g := NewHorse(HorseConfig{Seats: 4, InitialChips: HorseDefaultChips, HandsPerDiscipline: 1})
		g.discipline = d
		g.startHand()
		if g.GetFixedBetAmount() <= 0 || g.GetFixedBetAmount() != g.GetMinRaise() {
			t.Errorf("%s: fixed %d min %d", HorseDisciplineName(d), g.GetFixedBetAmount(), g.GetMinRaise())
		}
	}
}

type fixedStudGame interface {
	Reset() error
	PlayerAction(int, int, int) error
	IsHumanTurn() bool
	GetGameEndFlag() bool
	GetLastCpuError() error
	GetActionLog() []*ActionLogEntry
}

func TestFixedLimitStudCPUHands(t *testing.T) {
	for _, name := range []string{"seven", "razz", "hilo", "five", "soko", "queen"} {
		t.Run(name, func(t *testing.T) {
			inspected := 0
			for hand := 0; hand < 200; hand++ {
				var g fixedStudGame
				var chips func() []int
				switch name {
				case "seven", "razz", "hilo":
					c := DefaultSevenCardStudConfig()
					c.BettingLimit = BettingLimitFixed
					c.InitChips = 1000
					ps := NewSevenCardStudPlayersForTable(c.TableSize)
					var s *SevenCardStud
					switch name {
					case "seven":
						s = NewSevenCardStud(NewTrumpCards(0), ps, c)
					case "razz":
						s = NewRazz(NewTrumpCards(0), ps, c)
					default:
						s = NewSevenCardStudHiLo(NewTrumpCards(0), ps, c)
					}
					g = s
					chips = func() []int {
						var a []int
						for _, p := range ps {
							a = append(a, p.GetChips())
						}
						return a
					}
				case "five", "soko":
					c := DefaultFiveCardStudConfig()
					c.BettingLimit = BettingLimitFixed
					c.InitChips = 1000
					ps := NewFiveCardStudPlayersForTable(c.TableSize)
					var s *FiveCardStud
					if name == "five" {
						s = NewFiveCardStud(NewTrumpCards(0), ps, c)
					} else {
						s = NewSoko(NewTrumpCards(0), ps, c)
					}
					g = s
					chips = func() []int {
						var a []int
						for _, p := range ps {
							a = append(a, p.GetChips())
						}
						return a
					}
				case "queen":
					c := DefaultFollowTheQueenConfig()
					c.BettingLimit = BettingLimitFixed
					c.InitChips = 1000
					ps := NewFollowTheQueenPlayersForTable(c.TableSize)
					s := NewFollowTheQueen(NewTrumpCards(0), ps, c)
					g = s
					chips = func() []int {
						var a []int
						for _, p := range ps {
							a = append(a, p.GetChips())
						}
						return a
					}
				}
				if err := g.Reset(); err != nil {
					t.Fatal(err)
				}
				if !g.GetGameEndFlag() && g.IsHumanTurn() {
					if err := g.PlayerAction(bettingActionFold, 0, 0); err != nil {
						t.Fatal(err)
					}
				}
				if err := g.GetLastCpuError(); err != nil {
					t.Fatal(err)
				}
				for _, c := range chips() {
					if c <= 0 {
						t.Fatalf("hand %d busted", hand)
					}
				}
				last, size, raises, first := 0, 5, 0, true
				for _, e := range g.GetActionLog() {
					if e.ActionType == "deal" && (strings.HasSuffix(e.DetailCode, "dealtThirdStreet") || strings.HasSuffix(e.DetailCode, "dealtFourthStreet") || strings.HasSuffix(e.DetailCode, "dealtFifthStreet") || strings.HasSuffix(e.DetailCode, "dealtSixthStreet") || strings.HasSuffix(e.DetailCode, "dealtSeventhStreet")) {
						last, raises, first = 0, 0, false
						if strings.HasSuffix(e.DetailCode, "dealtFifthStreet") || ((name == "five" || name == "soko") && strings.HasSuffix(e.DetailCode, "dealtFourthStreet")) {
							size = 10
						}
					}
					amount, _ := strconv.Atoi(e.DetailParams["amount"])
					switch e.ActionType {
					case "bringin":
						last = amount
					case "bet", "raise":
						want := size
						if first {
							want = fixedStudRaise(size, last)
						}
						inspected++
						if amount != want {
							t.Fatalf("hand %d: %s=%d want %d last=%d", hand, e.ActionType, amount, want, last)
						}
						last += amount
						raises++
					case "allin":
						if amount > last {
							last = amount
							raises++
						}
					}
					if raises > 4 {
						t.Fatalf("hand %d: %d raises", hand, raises)
					}
				}
			}
			if inspected == 0 {
				t.Fatal("no bets or raises inspected")
			}
		})
	}
}

func TestFixedLimitStudStreets(t *testing.T) {
	seven := setupSevenCardStudForHumanAction(SevenCardStudPhaseThirdStreet)
	five := setupFiveCardStudForHumanAction(FiveCardStudPhaseSecondStreet)
	queen := setupFollowTheQueenForHumanAction(FollowTheQueenPhaseThirdStreet)
	for _, tc := range []struct {
		name    string
		setup   func()
		execute func(int, int, int) error
		amount  func() int
		last    func() int
		late    func()
	}{
		{"seven", func() { seven.lastBet = 2; seven.config.BettingLimit = BettingLimitFixed }, seven.executeAction, seven.GetFixedBetAmount, seven.GetLastBet, func() { seven.phase = SevenCardStudPhaseFifthStreet }},
		{"five", func() { five.lastBet = 2; five.config.BettingLimit = BettingLimitFixed }, five.executeAction, five.GetFixedBetAmount, five.GetLastBet, func() { five.phase = FiveCardStudPhaseFourthStreet }},
		{"queen", func() { queen.lastBet = 2; queen.config.BettingLimit = BettingLimitFixed }, queen.executeAction, queen.GetFixedBetAmount, queen.GetLastBet, func() { queen.phase = FollowTheQueenPhaseFifthStreet }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			tc.setup()
			if err := tc.execute(0, bettingActionRaise, 3); err != nil {
				t.Fatal(err)
			}
			if tc.last() != 5 || tc.amount() != 5 {
				t.Fatalf("last %d next %d", tc.last(), tc.amount())
			}
			if err := tc.execute(1, bettingActionRaise, 5); err != nil {
				t.Fatal(err)
			}
			if tc.last() != 10 {
				t.Fatalf("next raise last %d", tc.last())
			}
			tc.late()
			if tc.amount() != 10 {
				t.Fatalf("late amount %d", tc.amount())
			}
		})
	}
}
