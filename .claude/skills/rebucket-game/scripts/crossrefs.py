#!/usr/bin/env python3
"""Report package-level symbols that would cross a bucket boundary after a move.

Usage: crossrefs.py <target> <game> [<game> ...]

Rebucketing is not just retagging: a game's files may declare package-level
symbols that games left behind still use, or use symbols declared in files that
stay. Go reports these as `undefined: X` -- but only after a 3.5-minute TinyGo
build, one symbol batch at a time. This does the same check statically in about
a second, in both directions, before anything is edited.

The classic example is GameResult: a core enum used across the whole casino
bucket that happens to be declared in BlackJack.go. Moving blackjack out
therefore breaks every casino game that reports a result -- nothing about the
game's own code hints at that.

Read the counts as an upper bound, not a tally. References are matched
lexically, so a package-level symbol sharing a name with a struct field
somewhere (`dealerIdx` is both a func in BlackJackBasicStrategy.go and a field
on a dozen games) is credited with users that never call it. The compiler is
still the authority; this only tells you where to look before paying for a
3.5-minute TinyGo build.
"""

from __future__ import annotations

import collections
import importlib.util
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("mg", HERE / "move-game.py")
mg = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mg)

KEYWORDS = {
    "break", "case", "chan", "const", "continue", "default", "defer", "else",
    "fallthrough", "for", "func", "go", "goto", "if", "import", "interface",
    "map", "package", "range", "return", "select", "struct", "switch", "type", "var",
}
FUNC = re.compile(r"^func\s+([A-Za-z_]\w*)\s*[\(\[]")
TYPE = re.compile(r"^type\s+([A-Za-z_]\w*)")
SINGLE = re.compile(r"^(?:var|const)\s+([A-Za-z_]\w*)")
OPEN = re.compile(r"^(?:var|const)\s*\($")
INBLOCK = re.compile(r"^\t([A-Za-z_]\w*)")
REF = re.compile(r"(?<![.\w])([A-Za-z_]\w*)")
# REF skips anything after a dot, so methods and fields do not count as references.
# This adds back the names qualified by one of the packages a move touches.
QUALIFIED = re.compile(r"(?<![.\w])(?:domain|interfaces|usecase|presenter|controller)\.([A-Za-z_]\w*)")


def package_decls(text: str) -> set[str]:
    """Package-level declarations only: no methods, no locals.

    Methods are excluded deliberately -- `func (h *Holdem) Reset()` is reached
    through its receiver's type, so it never becomes an undefined package-level
    symbol when files move. Counting them makes every game look connected to
    every other via common method names like Reset or Output.
    """
    out: set[str] = set()
    inblock = False
    for line in text.split("\n"):
        if inblock:
            if line.startswith(")"):
                inblock = False
            else:
                m = INBLOCK.match(line)
                if m and m.group(1) not in KEYWORDS:
                    out.add(m.group(1))
            continue
        if OPEN.match(line):
            inblock = True
            continue
        for pat in (FUNC, TYPE, SINGLE):
            m = pat.match(line)
            if m:
                out.add(m.group(1))
                break
    return out - KEYWORDS


def main() -> None:
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    target, names = sys.argv[1], sys.argv[2:]
    types, buckets = mg.load_games()
    all_types = list(types.values())
    moving_types = {types[g] for g in names}
    by_type = collections.defaultdict(list)
    for g, t in types.items():
        by_type[t].append(g)

    decls: dict[str, set[str]] = {}
    refs: dict[str, set[str]] = {}
    # (owner, buckets, declarations, references) of every tagged game file.
    tagged: list[tuple[str, set[str], set[str], set[str]]] = []
    files = mg.files_by_type(all_types)
    for t in by_type:
        d, r = set(), set()
        for p in files.get(t, []):
            s = p.read_text(encoding="utf-8")
            # Only files that actually carry a bucket tag can strand anything.
            # An untagged file compiles into every worker, so its symbols stay
            # reachable no matter which bucket the game lands in -- move-game.py
            # leaves them alone for exactly that reason. Counting them made this
            # report claim the PokerHand* enums would strand when moving `poker`;
            # they live in the untagged poker_hand_rank.go and never move.
            first = s.split("\n", 1)[0]
            file_refs = set(REF.findall(s))
            if first.startswith("//go:build") and mg.TAG_RE.search(first):
                file_decls = package_decls(s)
                d |= file_decls
                tagged.append((t, set(mg.TAG_RE.findall(first)), file_decls, file_refs))
            r |= file_refs
        decls[t], refs[t] = d, r

    src_buckets = {buckets[by_type[t][0]] for t in moving_types}
    stay = [t for t in by_type if buckets[by_type[t][0]] in src_buckets and t not in moving_types]
    move = sorted(moving_types)

    # Files no game owns. move-game.py never retags these, so they stay in the old bucket.
    owned = {p.resolve() for ps in files.values() for p in ps}
    unowned: list[tuple[Path, set[str], str]] = []
    for d in mg.SRC_DIRS:
        for p in sorted((mg.ROOT / d).rglob("*.go")):
            if p.name.endswith("_test.go") or p.resolve() in owned:
                continue
            s = p.read_text(encoding="utf-8")
            first = s.split("\n", 1)[0]
            if not first.startswith("//go:build"):
                continue  # untagged: compiled into every worker, always available
            tags = set(mg.TAG_RE.findall(first))
            if tags:
                unowned.append((p, tags, s))

    # `_` is the blank identifier, never a real dependency.
    # A file tagged for several buckets is owned by one unit, which may live in a
    # different bucket from the games using it, so what matters is the file's own
    # tags, not its owner's bucket (#12199).
    staying = [f for f in tagged if f[0] not in moving_types]
    # Some unowned files do belong to a moving game under another name, such as
    # interfaces/freebet.go for FreeBetBlackjack. They reach it only as `domain.X`.
    leftover = [
        (str(p.relative_to(mg.ROOT)), tags, set(REF.findall(s)) | set(QUALIFIED.findall(s)))
        for p, tags, s in unowned
    ]
    broken_old: dict[str, set[str]] = collections.defaultdict(set)
    for t in move:
        src = buckets[by_type[t][0]]
        for u in stay:
            for sym in (decls[t] & refs[u]) - {"_"}:
                broken_old[sym].add(u)
        for u, tags, file_refs in [(u, tags, r) for u, tags, _, r in staying] + leftover:
            if src in tags:
                for sym in (decls[t] & file_refs) - {"_"}:
                    broken_old[sym].add(u)
    broken_new: dict[str, set[str]] = collections.defaultdict(set)
    for t in move:
        src = buckets[by_type[t][0]]
        for _, tags, file_decls, _ in staying:
            if src in tags and target not in tags:
                for sym in (file_decls & refs[t]) - {"_"}:
                    broken_new[sym].add(t)

    print(f"moving {len(names)} games ({len(move)} units) out of {', '.join(sorted(src_buckets))} -> {target}\n")
    print(f"[1] symbols the OLD bucket would lose ({len(broken_old)}):")
    for sym, us in sorted(broken_old.items(), key=lambda kv: -len(kv[1]))[:25]:
        print(f"    {sym:32s} used by {len(us):2d} staying units or files e.g. {', '.join(sorted(us)[:3])}")
    print(f"\n[2] symbols the NEW bucket would lack ({len(broken_new)}):")
    for sym, ts in sorted(broken_new.items(), key=lambda kv: -len(kv[1]))[:25]:
        print(f"    {sym:32s} needed by {len(ts):2d} moving units e.g. {', '.join(sorted(ts)[:3])}")
    # Shared helper files belong to no game, so the unit-to-unit comparison above
    # cannot see them. They are the other way a move fails: betting.go is tagged
    # casino-only and solitaire_output_helper.go was `solo || extra`, so a game
    # moving elsewhere loses them. Reported separately because the fix differs --
    # widen the helper's tag rather than reconsider the move.
    helpers = [(p, tags, package_decls(s)) for p, tags, s in unowned if target not in tags]

    missing: dict[str, set[str]] = collections.defaultdict(set)
    for p, ok, d in helpers:
        for t in move:
            used = d & refs[t]
            if used:
                missing[f"{p.relative_to(mg.ROOT)}  [{'|'.join(sorted(ok))}]"] |= used

    print(f"\n[3] shared helpers not tagged for {target} ({len(missing)}):")
    for f, syms in sorted(missing.items()):
        shown = ", ".join(sorted(syms)[:4])
        print(f"    {f}\n        needs || {target}  (uses {shown}{', ...' if len(syms) > 4 else ''})")

    if not broken_old and not broken_new and not missing:
        print("\nclean: no package-level symbol crosses the boundary")


if __name__ == "__main__":
    main()
