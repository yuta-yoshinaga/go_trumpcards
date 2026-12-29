#!/usr/bin/env python3
"""
PreToolUse Hook for Git Safety Guard.
Intercepts run_command tool calls to prevent destructive or unauthorized git operations.
"""

import json
import os
import re
import subprocess
import sys
import importlib.util
sys.dont_write_bytecode = True

PARSER_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.claude/hooks/lib/shell_segments.py"))
PARSER_SPEC = importlib.util.spec_from_file_location("shell_segments", PARSER_PATH)
PARSER = importlib.util.module_from_spec(PARSER_SPEC) if PARSER_SPEC else None
try:
    if PARSER is None or PARSER_SPEC.loader is None:
        raise ImportError("shell parser unavailable")
    PARSER_SPEC.loader.exec_module(PARSER)
except Exception:
    PARSER = None


def check_git(args, cwd):
    """Inspects the arguments of one git command that runs in cwd.

    Returns (is_blocked, reason).
    """
    root, subcmd, subcmd_args = PARSER.git_call(args, cwd)
    if not subcmd:
        return False, None

    # 1. git commit
    if subcmd == "commit":
        return (
            True,
            "git commit は禁止されています。コミットは呼び出し側が行うため、作業ツリーに変更を残したまま報告してください。",
        )

    # 2. git reset
    if subcmd == "reset":
        return (
            True,
            "git reset は禁止されています。未コミット変更を破棄せず、作業ツリーに残したまま報告してください。",
        )

    # 3. git restore
    if subcmd == "restore":
        return (
            True,
            "git restore は禁止されています。未コミット変更を破棄せず、作業ツリーに残したまま報告してください。",
        )

    # 4. git stash
    if subcmd == "stash":
        return (
            True,
            "git stash は禁止されています。未コミット変更を退避せず、作業ツリーに残したまま報告してください。",
        )

    # 5. git push
    if subcmd == "push":
        return (
            True,
            "git push は禁止されています。リモートへのプッシュは呼び出し側が行います。",
        )

    # 6. git checkout (only tree-discarding variants)
    if subcmd == "checkout":
        discard_flags = {
            "--",
            ".",
            "-f",
            "--force",
            "--ours",
            "--theirs",
            "--merge",
            "-m",
            "--patch",
            "-p",
        }
        for arg in subcmd_args:
            if arg in discard_flags:
                return (
                    True,
                    "git checkout による作業ツリーの復元・変更破棄は禁止されています。変更は破棄せず作業ツリーに残したまま報告してください。",
                )
        positional = []
        skip_next = False
        for arg in subcmd_args:
            if skip_next:
                skip_next = False
                continue
            if PARSER.takes_new_branch(arg):
                skip_next = True
                continue
            if arg.startswith("-"):
                continue
            positional.append(arg)
        if len(positional) >= 2:
            return True, "git checkout による作業ツリーの復元・変更破棄は禁止されています。変更は破棄せず作業ツリーに残したまま報告してください。"
        if positional:
            path = positional[0]
            exists = os.path.exists(os.path.join(root, path))
            resolves = subprocess.run(["git", "-C", root, "rev-parse", "--verify", f"{path}^{{commit}}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
            if exists and not resolves:
                return True, "git checkout による作業ツリーの復元・変更破棄は禁止されています。変更は破棄せず作業ツリーに残したまま報告してください。"
        if len(subcmd_args) >= 2 and subcmd_args[0] == "HEAD":
            return (
                True,
                "git checkout による作業ツリーの復元・変更破棄は禁止されています。変更は破棄せず作業ツリーに残したまま報告してください。",
            )

    return False, None


def parse_and_check(command_line):
    """Checks each git command of a command line."""
    if not command_line.strip():
        return False, None
    if PARSER is None:
        if "git" not in command_line:
            return False, None
        return True, "git の操作を検査できません (.claude/hooks/lib/shell_segments.py が読めません)。"

    cwd = os.getcwd()
    try:
        commands = PARSER.commands(command_line, cwd)
    except ValueError:
        # Unbalanced quotes, often just an apostrophe in a comment. Fall back to a
        # crude split that still sees every line, so nothing hides behind it.
        commands = []
        for part in re.split(r"[;&|()\n]+", command_line):
            words = part.split()
            names = [os.path.basename(word) for word in words]
            if "git" in names:
                commands.append(("git", words[names.index("git") + 1 :], cwd))

    for name, args, directory in commands:
        if name == "git":
            blocked, reason = check_git(args, directory)
            if blocked:
                return True, reason
    return False, None


def main():
    try:
        input_data = sys.stdin.read()
        if not input_data.strip():
            print(json.dumps({"decision": "allow"}))
            return
        payload = json.loads(input_data)
    except Exception:
        print(json.dumps({"decision": "allow"}))
        return

    tool_call = payload.get("toolCall", {})
    if tool_call.get("name") != "run_command":
        print(json.dumps({"decision": "allow"}))
        return

    args = tool_call.get("args", {})
    command_line = (
        args.get("CommandLine")
        or args.get("commandLine")
        or args.get("command_line")
        or ""
    )

    blocked, reason = parse_and_check(command_line)
    if blocked:
        print(
            json.dumps(
                {"decision": "deny", "reason": reason}, ensure_ascii=False
            )
        )
    else:
        print(json.dumps({"decision": "allow"}, ensure_ascii=False))


if __name__ == "__main__":
    main()
