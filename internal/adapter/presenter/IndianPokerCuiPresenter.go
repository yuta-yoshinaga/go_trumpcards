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

// IndianPokerCuiPresenter renders the Indian Poker CUI view.
type IndianPokerCuiPresenter struct{}

// HintOutput emits the current hint.
func (p *IndianPokerCuiPresenter) HintOutput(ip interfaces.IndianPokerGame) string {
	hint := ip.GetHint()
	if hint == nil || hint.Reason == "none" {
		return i18n.T("indianpoker.hintNone") + "\n"
	}
	reason := hintReasonStr(hint.Reason, indianPokerHintReasonKeys)
	return color.Yellow(i18n.Tf("indianpoker.hintAction",
		"action", cuiBettingActionName(hint.Action), "reason", reason)) + "\n"
}

var indianPokerHintReasonKeys = map[string]string{
	"strong_hand":    "indianpoker.hintReasonStrong",
	"free_look":      "indianpoker.hintReasonFreeLook",
	"pot_odds_short": "indianpoker.hintReasonPotOddsShort",
	"pot_odds_ok":    "indianpoker.hintReasonPotOddsOK",
	"none":           "indianpoker.hintNone",
}

// ActionLogOutput emits the action-log transcript as plain text.
func (p *IndianPokerCuiPresenter) ActionLogOutput(ip interfaces.IndianPokerGame) string {
	return actionLogOutputTextForSeats[*domain.IndianPokerPlayer](ip)
}

// Output renders the current game state for the active locale (#1699).
func (p *IndianPokerCuiPresenter) Output(ip interfaces.IndianPokerGame, lastErr error) string {
	return buildCuiOutput(i18n.T("indianpoker.outputTitle"), func(b *strings.Builder) {
		dealerIdx := ip.GetDealerIdx()
		// **座席番号ではなく名前で呼ぶ。**同じ関数の他の行はすべて
		// `cuiPlayerName` を通しているのに、ディーラー行だけ生の添字を
		// 英語のまま埋めた文字列 ("ディーラー: Player 0") を出していた
		// (#6470)。Web は `findPlayerName` で実名を出している。
		b.WriteString(i18n.Tf("indianpoker.dealerLine",
			"name", cuiPlayerName(ip.GetPlayer(dealerIdx), dealerIdx)) + "\n")
		b.WriteString(i18n.Tf("indianpoker.potLine", "pot", strconv.Itoa(ip.GetPot())) + "\n")

		cfg := ip.GetConfig()
		if int(cfg.BettingLimit) < len(domain.BettingLimitNames) {
			b.WriteString(i18n.Tf("indianpoker.limitLine", "name", domain.BettingLimitNames[cfg.BettingLimit]) + "\n")
		}

		b.WriteString(i18n.Tf("indianpoker.anteLine", "ante", strconv.Itoa(cfg.Ante)) + "\n")

		b.WriteString("----------\n")
		isShowdown := ip.GetPhase() == domain.IndianPokerPhaseShowdown || ip.GetPhase() == domain.IndianPokerPhaseEnd
		for i := 0; i < ip.GetPlayerCnt(); i++ {
			player := ip.GetPlayer(i)
			b.WriteString(cuiPlayerNameWithStyle(player, i))
			b.WriteString(i18n.Tf("indianpoker.playerChips", "chips", strconv.Itoa(player.GetChips())))

			if player.GetFolded() {
				b.WriteString(color.BoldYellow(i18n.T("indianpoker.playerFolded")))
			} else if player.GetAllIn() {
				b.WriteString(color.BoldYellow(i18n.T("indianpoker.playerAllIn")))
			}

			if player.GetCurrentBet() > 0 {
				b.WriteString(i18n.Tf("indianpoker.playerBet", "bet", strconv.Itoa(player.GetCurrentBet())))
			}
			b.WriteString("\n")

			// Indian Poker: humans never see their own card until showdown,
			// while CPU cards are always visible (everyone-but-yourself rule).
			if player.GetCardsSize() > 0 {
				if player.GetIsHuman() {
					if isShowdown {
						b.WriteString(i18n.Tf("indianpoker.cardLine", "card", cuiCardStrEmoji(player.GetCard(0))) + "\n")
					} else {
						b.WriteString(i18n.T("indianpoker.cardHidden") + "\n")
					}
				} else {
					b.WriteString(i18n.Tf("indianpoker.cardLine", "card", cuiCardStrEmoji(player.GetCard(0))) + "\n")
				}
			}

			// During betting, surface the human's estimated win equity (their
			// own card is hidden), mirroring the web equity meter.
			if ip.GetPhase() == domain.IndianPokerPhaseBetting && player.GetIsHuman() && !player.GetFolded() {
				b.WriteString(i18n.Tf("indianpoker.equityLine",
					"pct", strconv.Itoa(ip.GetEstimatedStrength(i))) + "\n")

				// On the human's turn, spell out the amount to call, the minimum
				// raise, and the max bet so the decision needs no mental math
				// (mirrors the web BettingControls inputs).
				if ip.GetCurrentTurn() == i {
					maxBet := ip.GetMaxBetAmount()
					toCall := ip.GetLastBet() - player.GetCurrentBet()
					if toCall <= 0 {
						b.WriteString(i18n.Tf("indianpoker.checkAvailableLine",
							"max", strconv.Itoa(maxBet)) + "\n")
					} else {
						b.WriteString(i18n.Tf("indianpoker.betInfoLine",
							"call", strconv.Itoa(toCall),
							"minraise", strconv.Itoa(ip.GetMinRaise()),
							"max", strconv.Itoa(maxBet)) + "\n")
					}
					if cfg.BettingLimit == domain.BettingLimitFixed {
						b.WriteString(i18n.Tf("holdem.fixedBet", "amount", strconv.Itoa(ip.GetFixedBetAmount())) + "\n")
					}
				}
			}
		}

		cpuActions := ip.GetCpuActions()
		if len(cpuActions) > 0 {
			b.WriteString("----------\n")
			b.WriteString(color.Bold(i18n.T("indianpoker.cpuActionsHeader")) + "\n")
			for _, action := range cpuActions {
				b.WriteString(i18n.Tf("indianpoker.cpuActionLine",
					"idx", strconv.Itoa(action.PlayerIdx),
					"action", cuiBettingActionName(action.Action)))
				if action.Amount > 0 {
					b.WriteString(i18n.Tf("indianpoker.cpuActionAmount", "amount", strconv.Itoa(action.Amount)))
				}
				b.WriteString("\n")
			}
		}

		results := ip.GetRoundResults()
		if len(results) > 0 && isShowdown {
			b.WriteString("==========\n")
			b.WriteString(color.Bold(i18n.T("indianpoker.resultsHeader")) + "\n")
			for _, r := range results {
				name := cuiPlayerName(ip.GetPlayer(r.PlayerIdx), r.PlayerIdx)
				if r.Card != nil {
					b.WriteString(i18n.Tf("indianpoker.resultCard",
						"name", name,
						"card", cuiCardStrEmoji(r.Card)))
				} else {
					b.WriteString(i18n.Tf("indianpoker.resultName", "name", name))
				}
				if r.WonAmount > 0 {
					b.WriteString(i18n.Tf("indianpoker.wonAmount", "total", strconv.Itoa(r.WonAmount)))
				}
				b.WriteString("\n")
			}
		}

		cuiErrorBlock(b, lastErr)

		if ip.GetGameEndFlag() {
			b.WriteString(i18n.T("indianpoker.gameEnd") + "\n")
		}
	})
}
