//go:build !js || !wasm || casino

package domain

import "strconv"

// fixedBetSize はそのラウンドのベット額・レイズ幅を返す。後半のラウンドは 2 倍。
func fixedBetSize(bigBlind int, lateStreet bool) int {
	if lateStreet {
		return bigBlind * 2
	}
	return bigBlind
}

// fixedStudRaise returns the completion increment when a bring-in is below the fixed bet.
func fixedStudRaise(size, lastBet int) int {
	if lastBet > 0 && lastBet < size {
		return size - lastBet
	}
	return size
}

// fixedAllInAllowed は、残りチップがコール額か固定額のレイズを超えないときだけ true を返す。
func fixedAllInAllowed(chips, callAmount, size, raiseCount int) bool {
	callAmount = max(0, callAmount)
	return chips <= callAmount || (raiseCount < bettingMaxRaisesPerRound && chips <= callAmount+size)
}

// validateFixedAction は固定額に合わない人間の手を拒否する。
func validateFixedAction(action, amount, chips, callAmount, size, raiseCount int) error {
	if (action == bettingActionBet || action == bettingActionRaise) && amount != size {
		return NewDomainErrorCode(ErrInvalidAmount, "holdem.fixedAmount", map[string]string{"amount": strconv.Itoa(size)})
	}
	if action == bettingActionAllIn && !fixedAllInAllowed(chips, callAmount, size, raiseCount) {
		return NewDomainErrorCode(ErrInvalidPlay, "holdem.fixedAllIn", map[string]string{"amount": strconv.Itoa(size)})
	}
	return nil
}

// correctFixedCPU は CPU の手を固定額の規則に合う手へ直す。
//
// ベットかレイズかはコール額ではなく**場にベットがあるか**で決まる。プリフロップの
// ビッグブラインドはコール額が 0 でも、場にベットがあるのでレイズになる。
func correctFixedCPU(action, amount, chips, lastBet, currentBet, size, raiseCount int) (int, int) {
	callAmount := max(0, lastBet-currentBet)
	passive := func() (int, int) {
		if callAmount > 0 {
			return bettingActionCall, 0
		}
		return bettingActionCheck, 0
	}
	if action == bettingActionAllIn && fixedAllInAllowed(chips, callAmount, size, raiseCount) {
		return action, amount
	}
	if action != bettingActionBet && action != bettingActionRaise && action != bettingActionAllIn {
		return action, amount
	}
	if raiseCount >= bettingMaxRaisesPerRound {
		return passive()
	}
	if chips <= callAmount+size {
		return bettingActionAllIn, 0
	}
	if lastBet > 0 {
		return bettingActionRaise, size
	}
	return bettingActionBet, size
}
