# ADR-0047: 安全 hook を SHA 固定で配布する

## Status

Accepted

## Date

2026-12-29

## Context

複数のリポジトリで共通の安全 hook を使う。手で写すと版がずれ、修正した穴が戻った。プラグインとして配る案は reversigo#102 で見送った。submodule は約 130 MB のリポジトリ全体を必要とする一方、必要なのは約 20 ファイルだけ。タグは付け替えられる。取り込み先で手元の変更を許すと差が残り続ける。

## Decision

go_trumpcards を配布元とし、コミット SHA で固定して manifest に記された必要なファイルだけを取得する。取り込み先の差は CI の失敗にする。手順は [安全 hook の配布](../shared-hooks.md) に記す。

## Consequences

- 配布元の変更は取り込み側が SHA を上げるまで届かない。
- `check` は GitHub に届かないと失敗する。
