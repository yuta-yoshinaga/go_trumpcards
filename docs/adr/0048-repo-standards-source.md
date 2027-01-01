# ADR-0048: 共有設定の配布元を repo-standards に移す

## Status

Accepted

## Date

2027-01-01

## Context

共有 hook の配布元がゲームのリポジトリ内にあり、hook を修正するたびにこのリポジトリの重い CI が終わるのを待つ必要があった。また、GitHub の設定の期待値や Renovate の共通設定には配布元がなかった。

## Decision

専用の公開リポジトリ [repo-standards](https://github.com/yuta-yoshinaga/repo-standards) に、共有 hook、GitHub の設定の期待値、Renovate の共通設定を置く。共有 hook は ADR-0047 と同じくコミット SHA で固定し、取り込み先との差は CI の失敗にする。

Renovate の共通設定は版を固定しない。これは設定だけでコードは動かず、版を固定すると 1 回の変更に 24 件の PR が必要になるためである。壊れた設定は repo-standards の CI が止める。

この ADR は ADR-0047 を置き換える。

## Consequences

- このリポジトリも repo-standards から取り込む側になる。
- 共有 hook をこのリポジトリで直すと CI が失敗する。
- repo-standards の main の変更は Renovate にすぐ反映される。
