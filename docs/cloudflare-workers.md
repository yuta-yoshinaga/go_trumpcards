# Cloudflare Workers (WASM)

Games are deployed to Cloudflare Workers as WASM binaries via TinyGo. The compressed-size limit was removed on 2026-09-04; the current limit is 64 MiB uncompressed Total Upload for every plan, with gzip shown as a reference value. **Fourteen** workers remain split into size buckets; they were added under the former 1 MB gzip limit. See ADR-0049 for why the split remains and its measurements. The `Category` is purely a binary-size bucket, **not** a user-facing taxonomy. A new game goes into the Worker with the smallest measured Total Upload; games are not assigned by genre. Size-based rebucketing is now very unlikely to be needed.

Each row lists the games' **registry keys** verbatim, so the table can be checked
mechanically -- `TestDocsMatchRegistry` in `internal/infrastructure/games` fails if
this table and `registry.go` disagree. It is generated, not curated: the previous
hand-written prose drifted repeatedly (it still named three workers after the fourth
shipped), which is why the lists are now flat and guarded.

A bucket is chosen by measured Total Upload. Nothing about a game's genre puts it in a
particular worker.

| Worker | Entry point | Games | Registry keys |
|--------|-------------|-------|---------------|
| **casino** | `cmd/workers/casino/main.go` | 36 | `poker`, `holdem`, `omaha`, `omahahilo`, `bigo`, `bigohilo`, `courchevel`, `shortdeck`, `pineapple`, `crazypineapple`, `irishpoker`, `threecard`, `indianpoker`, `sevencardstud`, `texasholdembonus`, `badugi`, `deucetoseven`, `razz`, `sevencardstudhilo`, `ultimatetexasholdem`, `casinoholdem`, `chinesepoker`, `threecardbrag`, `teenpatti`, `fivecardstud`, `openfacechinese`, `soko`, `cincinnati`, `ironcross`, `baseballpoker`, `horse`, `followthequeen`, `dramaha`, `chicago`, `eightgame`, `courchevelhilo` |
| **classic** | `cmd/workers/classic/main.go` | 29 | `oldmaid`, `sevens`, `spades`, `crazyeights`, `ginrummy`, `ohhell`, `ninetynine`, `durak`, `twotenjack`, `whist`, `catchten`, `pageone`, `president`, `shithead`, `slapjack`, `egyptianratscrew`, `tonk`, `callbreak`, `briscola`, `truco`, `marias`, `sedma`, `prsi`, `karnoffel`, `colorado`, `royalcotillion`, `cucumber`, `shamrocks`, `unsunkaruta` |
| **solo** | `cmd/workers/solo/main.go` | 34 | `klondike`, `freecell`, `cruel`, `spider`, `pyramid`, `tripeaks`, `golf`, `fortythieves`, `canfield`, `yukon`, `russiansolitaire`, `scorpion`, `wasp`, `accordion`, `calculation`, `bakersdozen`, `crescent`, `spiderette`, `oasispoker`, `beleagueredcastle`, `gaps`, `eightoff`, `acesup`, `osmosis`, `bristol`, `easthaven`, `bakersgame`, `fourseasons`, `crazyquilt`, `fortress`, `somerset`, `whitehead`, `citadel`, `willothewisp` |
| **extra** | `cmd/workers/extra/main.go` | 23 | `indianrummy`, `contractrummy`, `streetsandalleys`, `sultan`, `rummy500`, `ganjifa`, `kalooki`, `threethirteen`, `king`, `cinch`, `watten`, `carioca`, `machiavelli`, `pan`, `hachihachi`, `frenchtarot`, `koenigrufen`, `diplomat`, `zwanzigerrufen`, `troggu`, `sthelena`, `matrimony`, `tapptarock` |
| **extra2** | `cmd/workers/extra2/main.go` | 33 | `bigtwo`, `speed`, `gofish`, `pigtail`, `war`, `fiftyone`, `trash`, `sirtommy`, `bisley`, `napoleonssquare`, `grandfathersclock`, `missmilligan`, `duchess`, `windmill`, `americantoad`, `braid`, `loba`, `laughandliedown`, `sixcardgolf`, `kemps`, `pishti`, `cuarenta`, `doubleklondike`, `beggarmyneighbour`, `auldlangsyne`, `cribbagesquares`, `polignac`, `rams`, `slyfox`, `ristikontra`, `trappola`, `baccaratbanque`, `tehonbiki` |
| **extra3** | `cmd/workers/extra3/main.go` | 24 | `bridge`, `sevenbridge`, `congress`, `terrace`, `niuniu`, `bura`, `toepen`, `trex`, `skitgubbe`, `fortyandeight`, `basra`, `tablanet`, `koikoi`, `desmoche`, `popejoan`, `nainjaune`, `boston`, `vint`, `rollingstone`, `stealingbundles`, `sakura`, `saliclaw`, `bigben`, `madrasso` |
| **extra4** | `cmd/workers/extra4/main.go` | 29 | `letitride`, `dragontiger`, `flowergarden`, `highcardflush`, `gongzhu`, `preference`, `bezique`, `russianbank`, `trenteetquarante`, `michigan`, `scarto`, `literature`, `estimation`, `israeliwhist`, `mendikot`, `bhabhi`, `sergeantmajor`, `honeymoonbridge`, `lingerlonger`, `colourwhist`, `alaska`, `perseverance`, `fourteenout`, `narcotic`, `mrsmop`, `rankandfile`, `put`, `piedmontesetarot`, `basset` |
| **extra5** | `cmd/workers/extra5/main.go` | 24 | `doubt`, `pinochle`, `nertz`, `pitch`, `agnes`, `macau`, `ulti`, `loo`, `wizard`, `shelem`, `teendopaanch`, `hasenpfeffer`, `minibridge`, `goofspiel`, `speculation`, `gleek`, `dehlapakad`, `diloti`, `comet`, `continentalrummy`, `batak`, `binokel`, `omi`, `tongits` |
| **extra6** | `cmd/workers/extra6/main.go` | 26 | `cribbage`, `paigow`, `skat`, `mississippistud`, `belote`, `mighty`, `tarneeb`, `tressette`, `tichu`, `bourre`, `doppelkopf`, `mus`, `sueca`, `courtpiece`, `ecarte`, `spoons`, `faro`, `jass`, `klaberjass`, `tarabish`, `pig`, `ramsch`, `caribbeandraw`, `coinche`, `sutda`, `costlycolours` |
| **extra7** | `cmd/workers/extra7/main.go` | 26 | `hearts`, `canasta`, `bolivia`, `doudizhu`, `scopa`, `thirtyone`, `burraco`, `klaverjas`, `manille`, `scopone`, `escoba`, `handandfoot`, `conquian`, `chinchon`, `samba`, `minchiate`, `tarocchini`, `germanwhist`, `slobberhannes`, `hokm`, `pasur`, `andarbahar`, `crazyfourpoker`, `brusquembille`, `schafkopf`, `biriba` |
| **extra8** | `cmd/workers/extra8/main.go` | 31 | `blackjack`, `videopoker`, `deuceswild`, `jokerpoker`, `cassino`, `spanish21`, `blackjackswitch`, `piquet`, `fourcardpoker`, `russianpoker`, `barbu`, `solowhist`, `knockoutwhist`, `nap`, `spoilfive`, `labellelucie`, `simplesimon`, `allfours`, `ombre`, `anaconda`, `sixbidsolo`, `shengji`, `reversis`, `botifarra`, `chemindefer`, `doubleattack`, `freebet`, `banluck`, `curdsandwhey`, `threecardrummy`, `doubleexposure` |
| **extra9** | `cmd/workers/extra9/main.go` | 29 | `memory`, `seahaventowers`, `clocksolitaire`, `pokersquares`, `spiteandmalice`, `pontoon`, `settemezzo`, `sjavs`, `montecarlo`, `penguin`, `tienlen`, `schnapsen`, `yaniv`, `vira`, `blackhole`, `gaigel`, `tysiac`, `calabresella`, `aluette`, `zheng`, `zwicker`, `bideuchre`, `baloot`, `snap`, `rikken`, `stalactites`, `bauernschnapsen`, `julepe`, `quinze` |
| **extra10** | `cmd/workers/extra10/main.go` | 19 | `mao`, `bouillotte`, `primero`, `rook`, `poch`, `kille`, `kaiser`, `cirulla`, `napoleon`, `oichokabu`, `cego`, `kingo`, `tusac`, `quadrille`, `quodlibet`, `gostop`, `kingalbert`, `baccarat`, `caribbeanstud` |
| **extra11** | `cmd/workers/extra11/main.go` | 20 | `chineseten`, `cuckoo`, `daifugo`, `fortyfives`, `marjapussi`, `marriage`, `montebank`, `mushi`, `tute`, `twentynine`, `bidwhist`, `casinowar`, `germansolo`, `guandan`, `guts`, `reddog`, `seventwentyseven`, `sheepshead`, `euchre`, `fivehundred` |

The worker entry points (`cmd/workers/{casino,classic,solo,extra,extra2,extra3,extra4,extra5,extra6,extra7,extra8,extra9,extra10,extra11}/main.go`) are thin shells that blank-import the matching `internal/infrastructure/games/<category>` sub-package and call `games.RegisterCategory(mux, games.Category…)`. The registry itself (`internal/infrastructure/games/registry.go`) stores `{Name, Category}` for each game; the human-readable descriptions live in a separate `descriptions.go` map (build-tagged `//go:build !js || !wasm` to keep them out of the WASM binaries). The Web-server factories live in `games_server.go` (excluded from WASM via build tags) and the Worker bindings live in per-category sub-packages — this split keeps each Worker binary small by letting TinyGo dead-code-eliminate the games from the other categories.

**When adding/modifying a game, always update:**
1. `internal/infrastructure/games/registry.go` — `{Name, Category}` entry (selects the worker), plus the matching CLI display title in `descriptions.go`
2. `internal/infrastructure/games/games_server.go` — `BindWebControllerFor("<name>", …)` for the HTTP server factory
3. `internal/infrastructure/games/{casino,classic,solo,extra,extra2,extra3,extra4,extra5,extra6,extra7,extra8,extra9,extra10,extra11}/<category>.go` — `games.RegisterKVGame("<name>", games.Category…, …)` for the KV-backed worker route (must match the `Category`)
4. `internal/infrastructure/ui/GameManager.go` — `gameRegistry` entry for the CLI wiring
5. `frontend/src/api/gameExec.ts` `workerUrl` (re-exported by `frontend/src/api/gameApi.ts`) — must match the `Category`

Build: `make build-worker-{solo,casino,classic,extra,extra2,extra3,extra4,extra5,extra6,extra7,extra8,extra9,extra10,extra11}` or `make build-workers` (requires TinyGo).

## ローカルでサイズを実測する

ADR-0032 の時点では TinyGo をローカルに持たず CI のレポート頼りだったが、いまは手元で測れる
（Go 1.27.5 + TinyGo 0.42.0、CI と同じ組み合わせ）。

```sh
export PATH="$HOME/sdk/go1.27.5/bin:$HOME/.local/opt/tinygo/bin:$PATH"
export GOTOOLCHAIN=local            # ← 必須
go install golang.org/dl/go1.27.5@latest && go1.27.5 download
mkdir -p workers/<w>/build
go run github.com/syumai/workers-go/cmd/workers-assets-gen -mode=tinygo -o workers/<w>/build
GOEXPERIMENT=nojsonv2 tinygo build -tags <w> -o workers/<w>/build/app.wasm -target wasm \
  -stack-size=128KB -no-debug -opt=z ./cmd/workers/<w>
wasm-opt --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
  -Oz workers/<w>/build/app.wasm -o workers/<w>/build/app.wasm
bun scripts/check-worker-size.ts workers/<w>
bun scripts/check-wasm-imports.ts workers/<w>/build
```

CI's "Check size limit" runs the same `check-worker-size.ts` command. The next step,
"Reset every game", starts each registered game in the worker's built WASM and sends one reset
request per game. Each game runs in its own child process with a 20-second limit; failures include
the game name and reason. For example, the size check reports
`casino total upload 2.85 MiB (4.46% of 64.00 MiB), gzip 945.74 KiB (reference)`; an overage
is reported as "EXCEEDS the Worker size limit".

- **`GOTOOLCHAIN=local` を忘れないこと。** PATH 上の Go 1.27.5 を固定し、CI と同じツールチェーンでビルドする。
  CI も同じ理由で明示している。
- **最適化後の値で見る。**
- `make` が無い環境では上のコマンドが Makefile レシピの展開そのもの。

Worker は `GOEXPERIMENT=nojsonv2` (json v1) でビルドする。json v2 は TinyGo が実装していない `reflect.SliceOf` を使い、文字列以外のキーの map を 2 要素以上マーシャルすると Worker が停止する (ADR-0043、[tinygo-org/tinygo#5740](https://github.com/tinygo-org/tinygo/issues/5740))。サイズ面では 14 Worker で json v2 も収まる（空 Worker 342,756 B、v2 はゲームコード量の約 19% 増）。
