#!/usr/bin/env python3
"""Give every tracked file and directory an mtime derived from its content.

Go reuses a cached test result only when the files the test opened have the same
size and mtime as before. A checkout stamps everything with the current time, so
on CI a test that reads a repository file would never hit the cache. Deriving the
time from the git hash makes equal content look unchanged and any edit look new.
A fixed time would not do: an edit that keeps the size would go unnoticed.

Run it on a clean checkout, before `go test`. See ADR-0050.
"""

import os
import subprocess
import sys

# 2001-09-09 to about 2017: always in the past, because Go refuses to cache a
# test that read a file modified moments ago.
EPOCH = 1_000_000_000
SPAN = 500_000_000


def mtime_ns(object_id: str) -> int:
    """Map a git object id to a time, using 29 bits for seconds and 30 for nanoseconds."""
    bits = int(object_id[:16], 16)
    return (EPOCH + (bits >> 30) % SPAN) * 1_000_000_000 + (bits & 0x3FFFFFFF) % 1_000_000_000


def main() -> None:
    """Stamp the tree of HEAD in the current repository."""
    root = subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True).rstrip("\n")
    listing = subprocess.check_output(["git", "ls-tree", "-r", "-t", "-z", "HEAD"], cwd=root, text=True)
    dirty = subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"], cwd=root, text=True)
    if dirty:
        # The hash describes HEAD, not what is on disk.
        sys.exit("content-mtimes: the working tree has changes; refusing to stamp it")
    count = 0
    for entry in listing.split("\0"):
        if not entry:
            continue
        meta, path = entry.split("\t", 1)
        if meta.split()[1] == "commit":
            # A gitlink records a submodule commit but does not create a path
            # in this checkout for os.utime to stamp.
            continue
        stamp = mtime_ns(meta.split()[2])
        os.utime(os.path.join(root, path), ns=(stamp, stamp), follow_symlinks=False)
        count += 1
    print(f"content-mtimes: stamped {count} paths")


if __name__ == "__main__":
    main()
