# 安全 hook の配布

コマンドの誤操作を防ぐ共通 hook は go_trumpcards から配る。対象は [manifest](../.claude/hooks/shared-hooks.manifest) を正とする。配布の判断は [ADR-0047](adr/0047-shared-hooks-distribution.md) を参照。

## 初回の取り込み

Python 3、curl、jq と Git を用意する。取り込み先のリポジトリのルートで、まず配布元の `develop` に入ったコミットの 40 桁 SHA を選び、その SHA のスクリプトを配置する。

```sh
SHA=<developに入った40桁のコミットSHA>
mkdir -p scripts
curl -fsSL "https://raw.githubusercontent.com/yuta-yoshinaga/go_trumpcards/$SHA/scripts/shared-hooks.sh" -o scripts/shared-hooks.sh
bash scripts/shared-hooks.sh sync "$SHA"
```

GitHub はフォークのコミットも同じ URL で返すため、SHA が配布元の `develop` に入っていることを別途確認する。`sync` は manifest のファイルを置き、SHA を `scripts/shared-hooks.conf` に記録する。生成されたファイルと設定を取り込み先で管理する。

Claude Code の `.claude/settings.json` には、次の形で、配られた `.claude/hooks/*.sh` を 1 つずつ登録する。登録しない hook は動かない。既存の設定があれば `PreToolUse` に追加する。`.agents/hooks/git-safety-guard.sh` は委譲先のツール用で、`.agents/hooks.json` に登録する。

```json
{
  "hooks": {
    "PreToolUse": [{
      "matcher": "Bash",
      "hooks": [{"type": "command", "command": "bash \"${CLAUDE_PROJECT_DIR:-.}/.claude/hooks/bulk-add-guard.sh\""}]
    }]
  }
}
```

CI では checkout の後に、固定した版との差を検査し、配られたテストも動かす。

```yaml
- name: Check shared hooks
  run: bash scripts/shared-hooks.sh check
- name: Run hook tests
  run: |
    set -e
    for t in .claude/hooks/*.test.sh .agents/hooks/*.test.sh; do bash "$t"; done
```

同じ名前の hook が既にあるリポジトリでは、`sync` が中身を置き換える。言語固有の検査が入っていれば、先に別の hook へ移す。置き換えたあとに `git diff` で、消えた検査が無いかを読む。

`check` は GitHub から固定 SHA の内容を取得するため、GitHub に届かないと失敗する。`SHARED_HOOKS_SOURCE` に配布元の作業ツリーのパスを指定すると、取得の代わりにそこを読む。配布元の変更を試すためのもので、CI では設定しない。

## 更新と変更

配布元の `develop` に入った新しい SHA で `bash scripts/shared-hooks.sh sync <SHA>` を実行し、`bash scripts/shared-hooks.sh check` と配布されたテストを実行する。SHA を変える差分では設定値だけでなく、取得されたファイルの中身の差分も読む。不要になったファイルは `obsolete:` と表示されるので、内容と利用状況を確認して扱う。

手元で共通 hook を変えたい場合は配布元を修正し、取り込み側の SHA を上げる。言語固有の検査は別の hook に置く。このリポジトリでは `.claude/hooks/go-format-guard.sh` がその例。

`shell_segments.py` だけを新しくし、hook が呼ぶ関数を消すと、hook が黙ってすべてを通すことがある。`check` は hook の関数参照も調べるので、ファイルを個別に更新せず一緒に同期する。

## 拒否の維持

[拒否コマンド一覧](../.claude/hooks/denied-commands.json) に `guard` と `command` の組を追加し、`bash .github/scripts/denied-commands.test.sh` で実際に拒否されることを確認する。`bash .github/scripts/denied-commands-kept.sh <base-ref>` は基準版から項目が減っていないか調べ、CI でも実行する。項目を取り下げると CI は必ず失敗するので、理由を PR に書き、所有者が判断する。
