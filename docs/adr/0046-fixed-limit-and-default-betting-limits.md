# ADR-0046: Fixed Limit の額を固定し、既定のリミットをゲームごとに決める

## Status

Accepted

## Date

2026-12-27

## Context

Issue #12218。`BettingLimitFixed` は名前だけで、縛っていたのはレイズ回数 (1 ラウンド 4 回) だけだった。額に上限は無く、オールインは額も回数も見ない。6 席で 1 ハンド打つと誰かが飛ぶ割合は Fixed 50% / Pot Limit 50% / No Limit 48% で、リミットの違いが遊びに現れていなかった。

`BettingLimitFixed` は Go のゼロ値なので、リミットを指定しない設定は全て Fixed になる。設定なしの `reset` を 21 ゲームで確かめると、20 ゲームが Fixed だった (例外は Indian Poker)。額だけを固定すると、設定を触っていない人の Hold'em がリミットホールデムに変わる。オマハ・Big O・Courchevel のマニュアルは、以前から Pot Limit を既定と書いていた。

代替案:

- (a) 額を固定し、既定は Fixed のまま — 既定の Hold'em の遊び方が大きく変わる。
- (b) 額を固定し、既定をゲームに合うリミットへ変える — 採用。
- (c) H.O.R.S.E. と Eight-Game の中だけ固定する — 単体ゲームで Fixed を選んでも額が自由なままで、名前と動きの食い違いが残る。

## Decision

### 規則

- ベット額とレイズ幅は、前半のラウンドがスモールベット、後半がビッグベット (2 倍) に固定する。Hold'em 系とオマハ系はビッグブラインドを基準に、ターンとリバーを 2 倍にする。
- レイズは 1 ラウンド 4 回まで (従来どおり)。
- オールインは、残りチップがコール額または固定額のレイズに足りないときだけ認める。

規則は domain の 1 か所に置く。人間の違法な手は拒否し、CPU の違法な手は合法な手に直す。サーバーは固定額とオールインの可否を返し、画面・ヒント・CLI はそれを使う ([ADR-0045](0045-legal-moves-as-server-data.md) と同じ方針)。

### 既定のリミット

| 系統 | 既定 |
|------|------|
| Hold'em・Short Deck・Pineapple・Crazy Pineapple・Irish Poker | No Limit |
| Omaha・Big O・Courchevel (それぞれの Hi-Lo を含む)・Dramaha | Pot Limit |
| スタッド系・ドロー系 | Fixed (変更なし) |

H.O.R.S.E. と Eight-Game は、既定に頼らず種目ごとにリミットを明示する。

### 段階

1. Hold'em とオマハのエンジン、既定の変更、H.O.R.S.E. / Eight-Game の H と O
2. スタッド系と、H.O.R.S.E. / Eight-Game の R・S・E
3. Short Deck・Pineapple・Dramaha
4. ドロー系と Indian Poker

## Consequences

- 設定を触らずに遊ぶ人にとって、Hold'em 系はレイズ 4 回の上限がなくなる。オマハ系は 4 回の上限が残り、ベットとレイズの額にポットの上限が付く。
- 保存済みの卓は、保存されたリミットのまま再開する。以前の既定で始めた卓は Fixed なので、更新後に再開すると額が固定される。
- 段階が終わるまで、まだ直していないゲームの Fixed は額を縛らない。
- Pot Limit のオールインがポットの上限を超えられる点は残る。この ADR の範囲外とする。
