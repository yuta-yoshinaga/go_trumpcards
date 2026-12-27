//go:build !js || !wasm || casino

package presenter

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/color"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain/interfaces"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/i18n"
)

// pineappleTitleKey selects the CUI title for the shared presenter's variant:
// Irish Poker deals 4 hole cards, Crazy Pineapple discards after flop betting,
// and plain Pineapple discards before the flop.
func pineappleTitleKey(dealCount int, discardAfterFlop bool) string {
	switch {
	case dealCount >= 4:
		return "irishpoker.helpTitle"
	case discardAfterFlop:
		return "crazypineapple.helpTitle"
	default:
		return "pineapple.helpTitle"
	}
}

// PineappleCuiPresenter renders the Pineapple Poker CUI view.
type PineappleCuiPresenter struct{}

// ActionLogOutput emits the action-log transcript as plain text.
func (pp *PineappleCuiPresenter) ActionLogOutput(p interfaces.PineappleGame) string {
	return actionLogOutputTextForSeats[*domain.PineapplePlayer](p)
}

// Output renders the current game state for the active locale (#1699).
func (pp *PineappleCuiPresenter) Output(p interfaces.PineappleGame, lastErr error) string {
	titleKey := pineappleTitleKey(p.GetInitialDealCount(), p.IsDiscardAfterFlopBetting())
	return buildCuiOutput(i18n.T(titleKey), func(b *strings.Builder) {
		cfg := p.GetConfig()
		if cfg.TournamentMode {
			b.WriteString(i18n.Tf("pineapple.tournamentLine",
				"hand", strconv.Itoa(p.GetHandCount()),
				"sb", strconv.Itoa(cfg.SmallBlind),
				"bb", strconv.Itoa(cfg.BigBlind),
				"levelup", strconv.Itoa(cfg.BlindLevelHands)) + "\n")
			if cfg.RebuyEnabled {
				b.WriteString(i18n.Tf("pineapple.rebuyLine",
					"chips", strconv.Itoa(cfg.RebuyChips),
					"max", strconv.Itoa(cfg.RebuyMaxCount),
					"period", strconv.Itoa(cfg.RebuyPeriodHands)) + "\n")
			}
			if cfg.AddonEnabled {
				b.WriteString(i18n.Tf("pineapple.addonLine",
					"chips", strconv.Itoa(cfg.AddonChips),
					"after", strconv.Itoa(cfg.AddonAfterHand)) + "\n")
			}
		}

		b.WriteString(i18n.Tf("pineapple.tableMax", "n", strconv.Itoa(p.GetPlayerCnt())) + "\n")
		dealerIdx := p.GetDealerIdx()
		// **座席番号ではなく名前で呼ぶ。**同じ関数の他の行はすべて
		// `cuiPlayerName` を通しているのに、ディーラー行だけ生の添字を
		// 英語のまま埋めた文字列 ("ディーラー: Player 0") を出していた
		// (#6470)。Web は `findPlayerName` で実名を出している。
		b.WriteString(i18n.Tf("pineapple.dealerLine",
			"name", cuiPlayerName(p.GetPlayer(dealerIdx), dealerIdx)) + "\n")

		cc := p.GetCommunityCards()
		if len(cc) == 0 {
			b.WriteString(i18n.T("pineapple.communityNone") + "\n")
		} else {
			b.WriteString(i18n.Tf("pineapple.communityCards", "cards", cuiCardSliceStrEmoji(cc)) + "\n")
		}

		b.WriteString(i18n.Tf("pineapple.potLine", "pot", strconv.Itoa(p.GetPot())) + "\n")

		if int(cfg.BettingLimit) < len(domain.BettingLimitNames) {
			b.WriteString(i18n.Tf("pineapple.limitLine", "name", domain.BettingLimitNames[cfg.BettingLimit]) + "\n")
		}

		b.WriteString("----------\n")
		for i := 0; i < p.GetPlayerCnt(); i++ {
			player := p.GetPlayer(i)
			b.WriteString(cuiPlayerNameWithStyle(player, i))
			b.WriteString(i18n.Tf("pineapple.playerChips", "chips", strconv.Itoa(player.GetChips())))

			if player.GetTotalHands() > 0 {
				b.WriteString(i18n.Tf("pineapple.playerStats",
					"vpip", strconv.Itoa(player.GetVPIP()),
					"pfr", strconv.Itoa(player.GetPFR()),
					"tb", strconv.Itoa(player.GetThreeBet()),
					"af", player.GetAFDisplay()))
			}

			if player.GetFolded() {
				b.WriteString(color.BoldYellow(i18n.T("pineapple.playerFolded")))
			} else if player.GetAllIn() {
				b.WriteString(color.BoldYellow(i18n.T("pineapple.playerAllIn")))
			}

			if player.GetCurrentBet() > 0 {
				b.WriteString(i18n.Tf("pineapple.playerBet", "bet", strconv.Itoa(player.GetCurrentBet())))
			}
			b.WriteString("\n")

			if player.GetIsHuman() && !player.GetFolded() {
				cards := cuiCardListStrEmoji(player)
				// The discard prompt asks for a card number, so show an indexed
				// hand until the human has discarded.
				if p.GetPhase() == domain.PineapplePhaseDiscard {
					discardDone := p.GetDiscardDone()
					if i >= len(discardDone) || !discardDone[i] {
						cards = cuiIndexedCardListStrEmoji(player)
					}
				}
				b.WriteString(i18n.Tf("pineapple.humanHand", "cards", cards) + "\n")
				// **Omaha は暫定ベストを常時出しているのに Pineapple には無かった
				// (#5488)。** 3 枚配って 1 枚捨てる game なので、どの 2 枚を残すかの
				// 判断材料になる。PeekBestHand は状態を変えない。
				if rank, best := player.PeekBestHand(cc); len(best) > 0 {
					b.WriteString(i18n.Tf("pineapple.currentBestHand",
						"hand", cuiPokerHandName(rank),
						"cards", cuiCardSliceStrEmoji(best)) + "\n")
				}
			}
		}

		if p.IsHumanTurn() {
			if fixed := p.GetFixedBetAmount(); fixed > 0 {
				b.WriteString(i18n.Tf("holdem.fixedBet", "amount", strconv.Itoa(fixed)) + "\n")
			}
			if eq := p.GetEquity(); eq != nil {
				potOdds := p.GetPotOdds()
				b.WriteString("----------\n")
				b.WriteString(color.Bold(i18n.T("pineapple.learningHeader")) + "\n")
				b.WriteString(i18n.Tf("pineapple.learningLine",
					"equity", fmt.Sprintf("%.1f", eq.Equity*100),
					"potodds", fmt.Sprintf("%.1f", potOdds)) + "\n")
				if potOdds > 0 {
					if eq.Equity*100 > potOdds {
						b.WriteString(i18n.T("pineapple.learningEvPlus") + "\n")
					} else {
						b.WriteString(i18n.T("pineapple.learningEvMinus") + "\n")
					}
				}
			}
		}

		cpuActions := p.GetCpuActions()
		if len(cpuActions) > 0 {
			b.WriteString("----------\n")
			b.WriteString(color.Bold(i18n.T("pineapple.cpuActionsHeader")) + "\n")
			for _, action := range cpuActions {
				b.WriteString(i18n.Tf("pineapple.cpuActionLine",
					"idx", strconv.Itoa(action.PlayerIdx),
					"action", cuiBettingActionName(action.Action)))
				if action.Amount > 0 {
					b.WriteString(i18n.Tf("pineapple.cpuActionAmount", "amount", strconv.Itoa(action.Amount)))
				}
				b.WriteString("\n")
			}
		}

		// **Crazy Pineapple / Irish Poker は捨てるのがフロップベットの「後」。**
		// Web は cp-discard-upcoming-banner で事前告知しているのに CUI は無言で、
		// 捨てる前提を知らないままベット額を決めることになっていた (#4686)。
		if p.IsDiscardAfterFlopBetting() && p.GetPhase() == domain.PineapplePhaseFlop {
			b.WriteString("----------\n")
			b.WriteString(i18n.Tf("pineapple.discardUpcoming",
				"count", strconv.Itoa(p.GetInitialDealCount()-2)) + "\n")
		}

		if p.GetPhase() == domain.PineapplePhaseDiscard {
			b.WriteString("----------\n")
			b.WriteString(i18n.T("pineapple.discardHeader") + "\n")
			human := pineappleHumanPlayer(p)
			// The number of cards to discard is variant-dependent (Pineapple keeps
			// 2 of 3, Irish Poker keeps 2 of 4), so derive it from the deal count.
			discardCount := p.GetInitialDealCount() - 2
			b.WriteString(i18n.Tf("pineapple.discardPrompt", "count", strconv.Itoa(discardCount)) + "\n")

			// **ボードがあるかどうかで出す手掛かりが変わる。**フロップ後に捨てる
			// Crazy Pineapple では残る2枚の完成役を名指しできる (#4686) が、
			// フロップ前に捨てるプレーンな Pineapple ではまだ役が決まらないので、
			// スーテッド/コネクターといった性質を出すしかない (#4685)。
			// Web も variant でこの2つを出し分けている。
			// **4枚配り (Irish) は2枚まとめて捨てるので、候補は C(4,2)=6 通り。**
			// Web は1枚目を選んだ後の3択しか出せないが、CUI には選択途中という
			// 状態が無いので6通りを最初から並べる (#4687)。
			if pairs := p.GetHumanDiscardPairPreviews(); len(pairs) > 0 {
				for _, pv := range pairs {
					line := i18n.Tf("pineapple.discardCandidatePair",
						"idx0", strconv.Itoa(pv.DiscardIdx0),
						"card0", pineappleDiscardCardName(human, pv.DiscardIdx0),
						"idx1", strconv.Itoa(pv.DiscardIdx1),
						"card1", pineappleDiscardCardName(human, pv.DiscardIdx1),
						"hand", cuiPokerHandName(pv.HandRank))
					if pv.Recommended {
						line += color.BoldYellow(i18n.T("pineapple.discardRecommended"))
					}
					b.WriteString(line + "\n")
				}
			} else if previews := p.GetHumanDiscardPreviews(); len(previews) > 0 {
				for _, pv := range previews {
					line := i18n.Tf("pineapple.discardCandidate",
						"idx", strconv.Itoa(pv.CardIdx),
						"card", pineappleDiscardCardName(human, pv.CardIdx),
						"hand", cuiPokerHandName(pv.HandRank))
					if pv.Recommended {
						line += color.BoldYellow(i18n.T("pineapple.discardRecommended"))
					}
					b.WriteString(line + "\n")
				}
			} else if !p.IsDiscardAfterFlopBetting() {
				if human != nil {
					for _, line := range pineappleKeepFeatureLines(human) {
						b.WriteString(line + "\n")
					}
				}
			}
		}

		results := p.GetRoundResults()
		if len(results) > 0 && (p.GetPhase() == domain.PineapplePhaseEnd || p.GetPhase() == domain.PineapplePhaseShowdown) {
			b.WriteString("==========\n")
			b.WriteString(color.Bold(i18n.T("pineapple.resultsHeader")) + "\n")
			for _, r := range results {
				name := cuiPlayerName(p.GetPlayer(r.PlayerIdx), r.PlayerIdx)
				kickers := ""
				if ks := domain.FormatKickers(r.Kickers); ks != "" {
					kickers = i18n.Tf("pineapple.resultKickers", "kickers", ks)
				}
				switch {
				case r.Mucked:
					b.WriteString(i18n.Tf("pineapple.resultMucked", "name", name))
				case r.HandName != "":
					b.WriteString(i18n.Tf("pineapple.resultHand",
						"name", name,
						"hand", cuiPokerHandName(r.HandRank),
						"kickers", kickers))
				default:
					b.WriteString(i18n.Tf("pineapple.resultName", "name", name))
				}
				if r.WonAmount > 0 {
					b.WriteString(i18n.Tf("pineapple.wonAmount", "total", strconv.Itoa(r.WonAmount)))
				}
				b.WriteString("\n")
			}
		}

		if p.IsMuckAvailable() {
			b.WriteString("----------\n")
			b.WriteString(i18n.T("pineapple.muckPrompt") + "\n")
		}

		if p.GetPhase() == domain.PineapplePhaseRebuy {
			b.WriteString("----------\n")
			switch p.GetRebuyPhaseType() {
			case domain.PineappleRebuyPhaseRebuy:
				rebuyCounts := p.GetRebuyCounts()
				humanIdx := -1
				for i := 0; i < p.GetPlayerCnt(); i++ {
					if p.GetPlayer(i).GetIsHuman() {
						humanIdx = i
						break
					}
				}
				if humanIdx >= 0 {
					b.WriteString(i18n.Tf("pineapple.rebuyPrompt",
						"chips", strconv.Itoa(cfg.RebuyChips),
						"used", strconv.Itoa(rebuyCounts[humanIdx]),
						"max", strconv.Itoa(cfg.RebuyMaxCount)) + "\n")
				}
			case domain.PineappleRebuyPhaseAddon:
				b.WriteString(i18n.Tf("pineapple.addonPrompt", "chips", strconv.Itoa(cfg.AddonChips)) + "\n")
			}
		}

		cuiErrorBlock(b, lastErr)

		if p.GetGameEndFlag() {
			b.WriteString(i18n.T("pineapple.gameEnd") + "\n")
		}
	})
}

// pineappleHumanPlayer は人間プレイヤーを返す (見つからなければ nil)。
func pineappleHumanPlayer(p interfaces.PineappleGame) *domain.PineapplePlayer {
	for i := 0; i < p.GetPlayerCnt(); i++ {
		if pl := p.GetPlayer(i); pl != nil && pl.GetIsHuman() {
			return pl
		}
	}
	return nil
}

// pineappleDiscardCardName returns a face-labeled card name for a zero-based
// index in the human player's current hand.
func pineappleDiscardCardName(player *domain.PineapplePlayer, idx int) string {
	if player == nil || idx < 0 || idx >= player.GetCardsSize() {
		return "??"
	}
	return cuiCardStrEmojiRank(player.GetCard(idx))
}

// pineappleKeepFeatureLines は「この札を捨てたら残る2枚はどういう手か」を
// 候補ごとに1行で返す。手札が3枚でないときは何も返さない。
//
// **判定はフロントの pineappleKeepFeatures と同じ規則。**ペアなら即ペア、
// そうでなければスーテッド/コネクターを並べ、どちらでもなければハイカード。
// ここがずれると同じ手札で CUI と Web が違う助言を出す。
func pineappleKeepFeatureLines(pl *domain.PineapplePlayer) []string {
	n := pl.GetCardsSize()
	if n != 3 {
		// 捨てて2枚残る形でなければ助言できない (Irish は4枚から2枚捨て)。
		return nil
	}
	out := make([]string, 0, n)
	for i := 0; i < n; i++ {
		var keep []*domain.Card
		for j := 0; j < n; j++ {
			if j != i {
				keep = append(keep, pl.GetCard(j))
			}
		}
		out = append(out, i18n.Tf("pineapple.discardKeepFeature",
			"idx", strconv.Itoa(i),
			"card", cuiCardStrEmoji(pl.GetCard(i)),
			"keep", cuiCardSliceStrEmoji(keep),
			"feature", pineappleKeepFeatureLabel(keep[0], keep[1])))
	}
	return out
}

// pineappleKeepFeatureLabel は残る2枚の性質ラベルを返す。
func pineappleKeepFeatureLabel(a, b *domain.Card) string {
	if a.GetValue() == b.GetValue() {
		return i18n.T("pineapple.keepFeaturePair")
	}
	labels := make([]string, 0, 2)
	if a.GetDesign() == b.GetDesign() {
		labels = append(labels, i18n.T("pineapple.keepFeatureSuited"))
	}
	if pineappleIsConnector(a.GetValue(), b.GetValue()) {
		labels = append(labels, i18n.T("pineapple.keepFeatureConnector"))
	}
	if len(labels) == 0 {
		return i18n.T("pineapple.keepFeatureHighCard")
	}
	return strings.Join(labels, "/")
}

// pineappleIsConnector は2枚が連番かを返す。
//
// **エースは 1 と 14 の両方で数える。**A-2 も A-K もコネクター。フロントの
// isConnector と同じ扱いで、片方だけ直すと助言が食い違う。
func pineappleIsConnector(v1, v2 int) bool {
	expand := func(v int) []int {
		if v == 1 {
			return []int{1, 14}
		}
		return []int{v}
	}
	for _, a := range expand(v1) {
		for _, b := range expand(v2) {
			if a-b == 1 || b-a == 1 {
				return true
			}
		}
	}
	return false
}
