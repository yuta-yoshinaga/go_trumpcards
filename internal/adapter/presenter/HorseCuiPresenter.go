//go:build !js || !wasm || casino

package presenter

import (
	"strconv"
	"strings"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/color"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain/interfaces"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/i18n"
)

// HorseCuiPresenter renders the H.O.R.S.E. CUI view.
type HorseCuiPresenter struct{}

// Output renders the current game state for the active locale.
//
// **出すのは打つのに要るものだけ。** どの種目の何ハンド目か、席の残高、そして
// 見えている札 ── 役の判定や勝敗の内訳は種目側の実装が持っている。
func (p *HorseCuiPresenter) Output(g interfaces.HorseGame, lastErr error) string {
	return buildCuiOutput(horseTitle(g), func(b *strings.Builder) {
		cfg := g.GetConfig()
		b.WriteString(i18n.Tf("horse.round",
			"letter", g.GetDisciplineLetter(),
			"name", i18n.T("horse.discipline."+domain.HorseDisciplineName(g.GetDiscipline())),
			"position", strconv.Itoa(domain.HorseRotationIndex(g.GetVariant(), g.GetDiscipline())+1),
			"disciplines", strconv.Itoa(len(domain.HorseRotation(g.GetVariant()))),
			"hand", strconv.Itoa(g.GetHandInDiscipline()),
			"hands", strconv.Itoa(cfg.HandsPerDiscipline),
			"total", strconv.Itoa(g.GetHandNumber())) + "\n")
		if round := horseTableRound(g.GetDiscipline(), g.GetTablePhase()); round != "" {
			b.WriteString(i18n.Tf("horse.actionRound",
				"round", i18n.T("horse.round."+round),
				"action", horseActionLabel(g)) + "\n")
		}

		if shared := g.GetCommunityCards(); len(shared) > 0 {
			b.WriteString(i18n.T("horse.community") + " " + horseCardsText(shared) + "\n")
		}
		for i := 0; i < g.GetSeatCount(); i++ {
			line := i18n.Tf("horse.seatLine",
				"name", g.GetSeatName(i),
				"chips", strconv.Itoa(g.GetSeatLiveChips(i)))
			// **見えている札だけを並べる。** CPU の伏せ札はドメインが返さない。
			if cards := g.GetSeatCards(i); len(cards) > 0 {
				// **捨てる札を指す番号は引く番にだけ出す。** 番号が無いまま
				// `d 0 2` と案内しても、どれが 0 番なのかが画面から読めない。
				if g.IsDrawPhase() && i == g.GetHumanSeat() {
					line += "  " + horseIndexedCardsText(cards)
				} else {
					line += "  " + horseCardsText(cards)
				}
			}
			if i == g.GetCurrentTurn() && g.GetPhase() == domain.HorsePhaseHand {
				line = color.Yellow(line + i18n.T("horse.turnMark"))
			}
			b.WriteString(line + "\n")
		}
		b.WriteString("----------\n")

		cuiErrorBlock(b, lastErr)

		switch {
		case g.GetGameEndFlag():
			b.WriteString(color.Green(i18n.Tf("horse.gameEnd",
				"name", g.GetSeatName(g.WinnerSeat()),
				"chips", strconv.Itoa(g.GetSeatChips(g.WinnerSeat())))) + "\n")
		case g.GetPhase() == domain.HorsePhaseHandEnd:
			b.WriteString(i18n.T("horse.promptHandEnd") + "\n")
			b.WriteString(i18n.T("horse.promptHandEndHelp") + "\n")
		case g.IsDrawPhase():
			// **引き直しの番はベットの番ではない。** 同じ「あなたの手番」でも
			// 押す手が違うので、ベットの案内だけを出すと打ち方が分からない。
			b.WriteString(i18n.Tf("horse.promptDraw", "draw", strconv.Itoa(g.GetDrawIndex())) + "\n")
			b.WriteString(i18n.T("horse.promptDrawHelp") + "\n")
		default:
			// **コールに要る額と最小レイズ幅まで出す。ポットリミットなら上限も出す。**
			// ポットだけでは、チェックできる場面なのか賭けられているのかが読み取れず、
			// レイズ幅や上限も分からない。
			if fixed := g.GetFixedBetAmount(); fixed > 0 {
				b.WriteString(i18n.Tf("horse.promptPlayFixed", "pot", strconv.Itoa(g.GetPot()), "toCall", strconv.Itoa(g.GetToCall()), "amount", strconv.Itoa(fixed)) + "\n")
			} else if maxBet := g.GetMaxBetAmount(); maxBet > 0 {
				b.WriteString(i18n.Tf("horse.promptPlayMax",
					"pot", strconv.Itoa(g.GetPot()),
					"toCall", strconv.Itoa(g.GetToCall()),
					"minRaise", strconv.Itoa(g.GetMinRaise()),
					"max", strconv.Itoa(maxBet)) + "\n")
			} else {
				b.WriteString(i18n.Tf("horse.promptPlay",
					"pot", strconv.Itoa(g.GetPot()),
					"toCall", strconv.Itoa(g.GetToCall()),
					"minRaise", strconv.Itoa(g.GetMinRaise())) + "\n")
			}
			b.WriteString(i18n.T("horse.promptPlayHelp"))
			if g.IsAllInAllowed() {
				b.WriteString(i18n.T("horse.promptPlayAllIn"))
			}
			b.WriteString("\n")
		}
	})
}

// horseTableRound names the current discipline-specific round.
func horseTableRound(discipline domain.HorseDiscipline, phase int) string {
	switch discipline {
	case domain.HorseHoldem, domain.HorseOmahaHiLo, domain.HorseNLHoldem, domain.HorsePLOmaha:
		if phase == domain.HoldemPhaseEnd || phase == domain.HoldemPhaseRebuy {
			return ""
		}
		return [...]string{"", "preflop", "flop", "turn", "river", "showdown"}[max(0, min(phase, 5))]
	case domain.HorseRazz, domain.HorseStud, domain.HorseStudHiLo:
		if phase == domain.SevenCardStudPhaseEnd || phase == domain.SevenCardStudPhaseRebuy {
			return ""
		}
		return [...]string{"", "third", "fourth", "fifth", "sixth", "seventh", "showdown"}[max(0, min(phase, 6))]
	case domain.HorseTripleDraw:
		if phase == domain.DeuceToSevenPhaseDraw {
			return "drawing"
		}
		if phase == domain.DeuceToSevenPhaseDeal || phase == domain.DeuceToSevenPhaseBet {
			return "betting"
		}
		return ""
	default:
		return ""
	}
}

// horseActionLabel identifies whether the current state is a draw or betting turn.
func horseActionLabel(g interfaces.HorseGame) string {
	if g.IsDrawPhase() {
		return i18n.Tf("horse.actionDraw", "draw", strconv.Itoa(g.GetDrawIndex()))
	}
	return i18n.T("horse.actionBetting")
}

// HintOutput emits the current H.O.R.S.E. hint.
//
// **助言は種目に踏み込まない。** いま何の種目かを告げるところまでで、手の良し悪しは
// 種目の画面が持つ ── ここで真似ると 5 種目ぶんの戦略を二重に持つことになる。
func (p *HorseCuiPresenter) HintOutput(g interfaces.HorseGame) string {
	if g.GetGameEndFlag() {
		return i18n.T("horse.hintNone") + "\n"
	}
	if g.GetPhase() == domain.HorsePhaseHandEnd {
		return color.Yellow(i18n.T("horse.hintNextHand")) + "\n"
	}
	if g.IsDrawPhase() {
		return color.Yellow(i18n.T("horse.hintDraw")) + "\n"
	}
	return color.Yellow(i18n.Tf("horse.hintDiscipline",
		"name", i18n.T("horse.discipline."+domain.HorseDisciplineName(g.GetDiscipline())))) + "\n"
}

// ActionLogOutput emits the action-log transcript as plain text.
func (p *HorseCuiPresenter) ActionLogOutput(g interfaces.HorseGame) string {
	return actionLogOutputText(g)
}

// horseTitle は卓のバリアントに合わせた見出しを返す。
//
// **同じ presenter を 2 つのゲームが共有している。** 見出しを固定にすると、
// Eight-Game Mix の画面が「H.O.R.S.E.」を名乗る。
func horseTitle(g interfaces.HorseGame) string {
	if g.GetVariant() == domain.HorseVariantEightGame {
		return i18n.T("eightgame.helpTitle")
	}
	return i18n.T("horse.helpTitle")
}

// horseCardsText は札を 1 行に並べる。
func horseCardsText(cards []*domain.Card) string {
	return formatCardSlice(cards, cuiCardStr, " ")
}

// horseIndexedCardsText は札に 0 始まりの番号を振って並べる。
func horseIndexedCardsText(cards []*domain.Card) string {
	parts := make([]string, len(cards))
	for i, c := range cards {
		parts[i] = "[" + strconv.Itoa(i) + "]" + cuiCardStr(c)
	}
	return strings.Join(parts, " ")
}
