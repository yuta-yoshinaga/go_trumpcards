//go:build !js || !wasm || casino

package domain

import (
	"fmt"
	"math"
	"math/rand"
)

// runCpuActions CPUプレイヤーのアクションを実行
func (s *SevenCardStud) runCpuActions() error {
	if s.gameEndFlag {
		return nil
	}
	const maxIterations = 500
	iterations := 0
	for !s.gameEndFlag && s.phase >= SevenCardStudPhaseThirdStreet && s.phase <= SevenCardStudPhaseSeventhStreet {
		iterations++
		if iterations > maxIterations {
			return fmt.Errorf("maxIterations reached in runCpuActions, possible infinite loop")
		}
		if s.players[s.currentTurn].GetIsHuman() {
			return nil
		}
		if s.players[s.currentTurn].GetFolded() || s.players[s.currentTurn].GetAllIn() {
			s.advanceTurn()
			continue
		}
		action, amount := s.cpuDecide(s.currentTurn)
		s.cpuActions = append(s.cpuActions, SevenCardStudCpuAction{
			PlayerIdx: s.currentTurn,
			Action:    action,
			Amount:    amount,
		})
		err := s.executeAction(s.currentTurn, action, amount)
		if err != nil {
			s.handleCpuActionError(s.currentTurn, action, err)
		}
		if s.gameEndFlag {
			return nil
		}
		s.advanceTurn()
	}
	return nil
}

// handleCpuActionError CPUアクション失敗時のフォールバック処理
func (s *SevenCardStud) handleCpuActionError(playerIdx, action int, err error) {
	s.lastCpuError = fmt.Errorf("CPU player %d action %d failed: %w", playerIdx, action, err)
	callAmt := s.lastBet - s.players[playerIdx].GetCurrentBet()
	if callAmt > 0 {
		_ = s.executeAction(playerIdx, SevenCardStudActionFold, 0)
	} else {
		_ = s.executeAction(playerIdx, SevenCardStudActionCheck, 0)
	}
}

// cpuDecide CPUプレイヤーの意思決定
func (s *SevenCardStud) cpuDecide(idx int) (int, int) {
	action, amount := s.cpuDecideRaw(idx)
	if s.config.BettingLimit != BettingLimitFixed {
		return action, amount
	}
	p := s.players[idx]
	return correctFixedCPU(action, amount, p.GetChips(), s.lastBet, p.GetCurrentBet(), s.GetFixedBetAmount(), s.raiseCount)
}

func (s *SevenCardStud) cpuDecideRaw(idx int) (int, int) {
	p := s.players[idx]
	style := p.GetPlayStyle()
	callAmount := s.lastBet - p.GetCurrentBet()

	// GTO: 混合戦略
	if style == HoldemStyleGTO {
		var action, amount int
		if s.phase == SevenCardStudPhaseThirdStreet {
			action, amount = s.cpuDecideThirdStreetGTO(idx, callAmount)
		} else {
			action, amount = s.cpuDecidePostThirdGTO(idx, callAmount)
		}
		maxRaises, maxBetAmount := s.bettingLimits()
		if maxBetAmount > 0 && amount > maxBetAmount {
			amount = maxBetAmount
		}
		if maxRaises > 0 && s.raiseCount >= maxRaises {
			if action == SevenCardStudActionRaise || action == SevenCardStudActionBet {
				if callAmount > 0 {
					return SevenCardStudActionCall, 0
				}
				return SevenCardStudActionCheck, 0
			}
		}
		return action, amount
	}

	params, ok := holdemStyleParamsMap[style]
	if !ok {
		return CpuCallOrCheck(callAmount)
	}

	// メタAI
	if s.config.CpuMetaAI && s.humanProfile != nil {
		adjusted := s.humanProfile.AdjustedBluffChance(float64(params.bluffRate))
		params.bluffRate = int(math.Round(adjusted))
	}

	var action, amount int
	if s.phase == SevenCardStudPhaseThirdStreet {
		action, amount = s.cpuDecideThirdStreet(idx, params, callAmount)
	} else {
		action, amount = s.cpuDecidePostThird(idx, params, callAmount)
	}

	// メタAI: コール確率調整
	if s.config.CpuMetaAI && s.humanProfile != nil && s.lastHumanPlayMs > 0 {
		if action == SevenCardStudActionFold && callAmount > 0 {
			var handRank int
			if s.lowball {
				handRank = p.EvalBestHandRazz()
				handRank = invertRazzRank(handRank)
			} else {
				handRank = p.EvalBestHand()
			}
			bracket := bettingHandBracket(handRank)
			adjustedCall := s.humanProfile.AdjustedCallChance(0.0, bracket, s.lastHumanPlayMs)
			if adjustedCall > 0 && rand.Float64() < adjustedCall { //nolint:gosec // non-crypto random for game AI
				action = SevenCardStudActionCall
				amount = 0
			}
		}
	}

	maxRaises, maxBetAmount := s.bettingLimits()
	if maxBetAmount > 0 && amount > maxBetAmount {
		amount = maxBetAmount
	}
	if maxRaises > 0 && s.raiseCount >= maxRaises {
		if action == SevenCardStudActionRaise || action == SevenCardStudActionBet {
			if callAmount > 0 {
				return SevenCardStudActionCall, 0
			}
			return SevenCardStudActionCheck, 0
		}
	}
	return action, amount
}

// evalThirdStreetStrength サードストリートのハンド強度評価 (0-100)
func (s *SevenCardStud) evalThirdStreetStrength(idx int) int {
	if s.lowball {
		return s.evalThirdStreetStrengthRazz(idx)
	}
	p := s.players[idx]
	all := p.GetAllCards()
	if len(all) < 3 {
		return 0
	}

	score := 0

	// ペア判定
	freq := make(map[int]int)
	for _, c := range all {
		v := c.GetValue()
		if v == 1 {
			v = 14
		}
		freq[v]++
	}
	hasPair := false
	hasTrips := false
	maxVal := 0
	for v, cnt := range freq {
		if cnt >= 3 {
			hasTrips = true
		}
		if cnt >= 2 {
			hasPair = true
		}
		if v > maxVal {
			maxVal = v
		}
	}

	if hasTrips {
		score = 90
	} else if hasPair {
		// ペアの値によってスコア調整
		for v, cnt := range freq {
			if cnt >= 2 {
				score = 40 + v*3
				break
			}
		}
	} else {
		// ハイカード値
		score = maxVal * 2
	}

	// スーテッド (3枚同スート) ボーナス
	suitCnt := make(map[int]int)
	for _, c := range all {
		suitCnt[c.GetDesign()]++
	}
	for _, cnt := range suitCnt {
		if cnt >= 3 {
			score += 15
			break
		}
	}

	// コネクタボーナス
	vals := make([]int, 0, len(all))
	for _, c := range all {
		v := c.GetValue()
		if v == 1 {
			v = 14
		}
		vals = append(vals, v)
	}
	connected := false
	for i := 0; i < len(vals); i++ {
		for j := i + 1; j < len(vals); j++ {
			diff := vals[i] - vals[j]
			if diff < 0 {
				diff = -diff
			}
			if diff <= 2 {
				connected = true
				break
			}
		}
		if connected {
			break
		}
	}
	if connected && !hasPair {
		score += 10
	}

	return clamp(score, 100)
}

// evalThirdStreetStrengthRazz Razz用サードストリート強度評価 (0-100)
// 低いカード=良い、ペア=悪い、Ace=1(最良)
func (s *SevenCardStud) evalThirdStreetStrengthRazz(idx int) int {
	p := s.players[idx]
	all := p.GetAllCards()
	if len(all) < 3 {
		return 0
	}

	score := 0

	// ペア判定 (ペアは悪い)
	freq := make(map[int]int)
	for _, c := range all {
		freq[c.GetValue()]++ // Ace=1 (low, good)
	}
	hasPair := false
	for _, cnt := range freq {
		if cnt >= 2 {
			hasPair = true
			break
		}
	}

	if hasPair {
		// ペアがある = 弱い (10-25)
		score = 15
	} else {
		// 全カードの値で強度判定 (低いほど良い)
		maxVal := 0
		sumVal := 0
		for _, c := range all {
			v := c.GetValue()
			if v > maxVal {
				maxVal = v
			}
			sumVal += v
		}
		// 最高カードが低いほど良い: A-2-3 => maxVal=3, score=90
		// 8以下 = プレミアム(70-90), 9-10 = 中程度(40-60), J以上 = 弱い(10-30)
		if maxVal <= 5 {
			score = 90
		} else if maxVal <= 8 {
			score = 70 - (maxVal-5)*5
		} else if maxVal <= 10 {
			score = 50 - (maxVal-8)*10
		} else {
			score = 25 - (maxVal-10)*5
		}
		// 平均値ボーナス (低いほどボーナス)
		avg := sumVal / len(all)
		if avg <= 4 {
			score += 10
		}
	}

	return clamp(score, 100)
}

// cpuDecideThirdStreet サードストリートのCPU意思決定
func (s *SevenCardStud) cpuDecideThirdStreet(idx int, params cpuStyleParams, callAmount int) (int, int) {
	p := s.players[idx]
	strength := s.evalThirdStreetStrength(idx)

	if strength < params.preFlopFoldThreshold {
		if params.preFlopFoldCompound {
			if callAmount > s.config.SmallBet*params.preFlopFoldCallMult {
				return SevenCardStudActionFold, 0
			}
		} else {
			return CpuFoldOrCheck(callAmount)
		}
	}

	if params.aggressive {
		if strength >= params.preFlopRaiseThreshold || rand.Intn(100) < params.bluffRate { //nolint:gosec
			return CpuRaiseOrBet(p.GetChips(), callAmount, s.cpuPotBet(params.preFlopRaisePotPct))
		}
		return CpuCallOrCheck(callAmount)
	}

	if callAmount > 0 {
		return SevenCardStudActionCall, 0
	}
	if rand.Intn(100) < params.bluffRate { //nolint:gosec
		betAmt := s.cpuPotBet(params.preFlopBluffPotPct)
		if betAmt > p.GetChips() {
			return SevenCardStudActionAllIn, 0
		}
		return SevenCardStudActionBet, betAmt
	}
	return SevenCardStudActionCheck, 0
}

// cpuDecidePostThird 4th Street以降のCPU意思決定
func (s *SevenCardStud) cpuDecidePostThird(idx int, params cpuStyleParams, callAmount int) (int, int) {
	p := s.players[idx]
	var handRank int
	if s.lowball {
		handRank = p.EvalBestHandRazz()
		// Razz: ランクを反転 (HighCard=0 が最強 → 高い値に変換)
		handRank = invertRazzRank(handRank)
	} else {
		handRank = p.EvalBestHand()
	}

	if params.aggressive {
		if handRank >= params.postFlopRaiseRank || rand.Intn(100) < params.bluffRate { //nolint:gosec
			return CpuRaiseOrBet(p.GetChips(), callAmount, s.cpuPotBet(params.postFlopRaisePotPct))
		}
		if params.postFlopFallbackFold {
			if params.postFlopCondCallRank >= 0 && handRank >= params.postFlopCondCallRank && callAmount > 0 {
				return SevenCardStudActionCall, 0
			}
			return CpuFoldOrCheck(callAmount)
		}
		if callAmount > 0 {
			betSize := s.currentBetSize()
			if handRank <= params.postFlopAggrFoldRank && callAmount > betSize*params.postFlopAggrFoldMult {
				return SevenCardStudActionFold, 0
			}
			return SevenCardStudActionCall, 0
		}
		return SevenCardStudActionCheck, 0
	}

	// Passive
	if callAmount > 0 {
		betSize := s.currentBetSize()
		if handRank <= params.postFlopPassFoldRank {
			if params.postFlopPassFoldMult < 0 || callAmount > betSize*params.postFlopPassFoldMult {
				return SevenCardStudActionFold, 0
			}
		}
		return SevenCardStudActionCall, 0
	}
	if rand.Intn(100) < params.bluffRate { //nolint:gosec
		betAmt := s.cpuPotBet(params.postFlopBluffPotPct)
		if betAmt > p.GetChips() {
			return SevenCardStudActionAllIn, 0
		}
		return SevenCardStudActionBet, betAmt
	}
	return SevenCardStudActionCheck, 0
}

// cpuDecideThirdStreetGTO GTOサードストリート意思決定
func (s *SevenCardStud) cpuDecideThirdStreetGTO(idx, callAmount int) (int, int) {
	p := s.players[idx]
	strength := s.evalThirdStreetStrength(idx)
	dist := gtoPreFlopTable[gtoPreFlopIndex(strength)]
	decision := gtoRollAction(dist)

	switch decision {
	case 0:
		return CpuFoldOrCheck(callAmount)
	case 2:
		betAmt := s.cpuPotBet(gtoPreFlopBetPct)
		return CpuRaiseOrBet(p.GetChips(), callAmount, betAmt)
	default:
		return CpuCallOrCheck(callAmount)
	}
}

// cpuDecidePostThirdGTO GTO 4th Street以降意思決定
func (s *SevenCardStud) cpuDecidePostThirdGTO(idx, callAmount int) (int, int) {
	p := s.players[idx]
	var handRank int
	if s.lowball {
		handRank = p.EvalBestHandRazz()
		handRank = invertRazzRank(handRank)
	} else {
		handRank = p.EvalBestHand()
	}
	category := classifyGTOHand(handRank)

	// セブンカードスタッドにはコミュニティカードがないのでドライボード扱い
	dist := gtoPostFlopTable[category][0]
	decision := gtoRollAction(dist)

	potPct := gtoDryBoardBetPct

	switch decision {
	case 0:
		return CpuFoldOrCheck(callAmount)
	case 2:
		betAmt := s.cpuPotBet(potPct)
		return CpuRaiseOrBet(p.GetChips(), callAmount, betAmt)
	default:
		return CpuCallOrCheck(callAmount)
	}
}

// invertRazzRank Razzランクを通常ポーカー相当の強度に変換する
// HighCard(0)=最強→7(FourOfAKind相当), OnePair(1)=弱い→3(ThreeOfAKind相当)
func invertRazzRank(rank int) int {
	switch rank {
	case PokerHandHighCard:
		return PokerHandFourOfAKind // 最強
	case PokerHandOnePair:
		return PokerHandThreeOfAKind // 中程度
	case PokerHandTwoPair:
		return PokerHandOnePair // 弱い
	default:
		return PokerHandHighCard // 非常に弱い
	}
}

// cpuPotBet ポット比率ベースのベット額を計算
func (s *SevenCardStud) cpuPotBet(potPct int) int {
	bet := s.pot * potPct / 100
	betSize := s.currentBetSize()
	if bet < betSize {
		bet = betSize
	}
	if bet < s.minRaise {
		bet = s.minRaise
	}
	return bet
}
