"""Small, deliberately non-executing shell lexer for command guard hooks."""

import re
import shlex


_DELIMS = ";&|()\n"


def _heredocs(source):
    lines = source.splitlines(keepends=True)
    out = []
    i = 0
    declaration = re.compile(r"(?<!<)<<(-?)\s*(?:'([^']+)'|\"([^\"]+)\"|([^\s;&|()]+))")
    while i < len(lines):
        line = lines[i]
        i += 1
        out.append(line)
        specs = [(bool(m.group(1)), next(g for g in m.groups()[1:] if g is not None)) for m in declaration.finditer(line)]
        for tabs, marker in specs:
            end = next((j for j in range(i, len(lines)) if (lines[j].lstrip("\t") if tabs else lines[j]).rstrip("\r\n") == marker), None)
            if end is not None:
                out.extend("\n" if lines[j].endswith("\n") else "" for j in range(i, end))
                out.append("\n" if lines[end].endswith("\n") else "")
                i = end + 1
    return "".join(out)


def _prepare(source):
    source = _heredocs(source)
    out = []
    state = None
    word = False
    i = 0
    while i < len(source):
        c = source[i]
        if state == "single":
            out.append(c)
            if c == "'":
                state = None
            i += 1
            continue
        if state == "double":
            if c == "\\" and i + 1 < len(source) and source[i + 1] == "\n":
                i += 2
                continue
            if c == "\\" and i + 1 < len(source):
                # An escaped quote does not end the string.
                out.append(source[i:i + 2])
                i += 2
                continue
            out.append(c)
            if c == '"':
                state = None
            i += 1
            continue
        if c == "\\" and i + 1 < len(source) and source[i + 1] == "\n":
            i += 2
            continue
        if c == "\\" and i + 1 < len(source):
            # An escaped quote or # outside quotes is an ordinary character.
            out.append(source[i:i + 2])
            word = True
            i += 2
            continue
        if c == "$" and i + 1 < len(source) and source[i + 1] == "'":
            # Convert ANSI quoting to a regular double quoted word for shlex.
            i += 2
            quoted = []
            while i < len(source):
                if source[i] == "\\" and i + 1 < len(source):
                    quoted.append(source[i + 1])
                    i += 2
                elif source[i] == "'":
                    i += 1
                    break
                else:
                    quoted.append(source[i])
                    i += 1
            else:
                raise ValueError("unclosed ANSI quote")
            out.append('"' + "".join(quoted).replace('"', '\\"') + '"')
            word = True
            continue
        if c == "'":
            state = "single"
            word = True
        elif c == '"':
            state = "double"
            word = True
        elif c == "#" and not word:
            while i < len(source) and source[i] != "\n":
                i += 1
            continue
        elif c in " \t\r\n" or c in _DELIMS:
            word = False
        else:
            word = True
        out.append(c)
        i += 1
    if state:
        raise ValueError("unclosed quote")
    return "".join(out)


def _lex(source):
    source = _prepare(source)
    # Parentheses inside arithmetic expansions are part of a word, not shell
    # command-group delimiters. Hide just those punctuation characters.
    masked = []
    i = 0
    while i < len(source):
        if source.startswith("$((", i):
            end = source.find("))", i + 3)
            if end >= 0:
                masked.append(source[i:end + 2].replace("(", "\ue000").replace(")", "\ue001"))
                i = end + 2
                continue
        masked.append(source[i])
        i += 1
    source = "".join(masked)
    lexer = shlex.shlex(source, posix=True, punctuation_chars=";&|()\n")
    lexer.whitespace = " \t\r"
    lexer.commenters = ""
    lexer.whitespace_split = True
    raw = list(lexer)
    # Join redirection operators split by punctuation (&> and >&).
    joined = []
    i = 0
    while i < len(raw):
        if raw[i] == "&" and i + 1 < len(raw) and raw[i + 1].startswith(">"):
            joined.append("&" + raw[i + 1]); i += 2
        elif raw[i].endswith(">") and i + 2 < len(raw) and raw[i + 1] == "&":
            joined.append(raw[i] + "&" + raw[i + 2]); i += 3
        elif raw[i] == "&" and joined and joined[-1].isdigit() and i + 1 < len(raw) and raw[i + 1].isdigit():
            joined[-1] += "&" + raw[i + 1]; i += 2
        elif raw[i] == ">" and i + 1 < len(raw) and raw[i + 1] == "&" and i + 2 < len(raw):
            if joined and joined[-1].isdigit():
                joined[-1] += ">&" + raw[i + 2]
            else:
                joined.append(">&" + raw[i + 2])
            i += 3
        else:
            joined.append(raw[i]); i += 1
    # Remove redirect words and their separate targets, preserving separators.
    cleaned = []
    skip_target = False
    redirect = re.compile(r"^(?:\d*>>?|\d*<|&>)")
    for token in joined:
        if token and all(c in _DELIMS for c in token):
            cleaned.append(token); skip_target = False
        elif skip_target:
            skip_target = False
        elif redirect.match(token):
            suffix = token[redirect.match(token).end():]
            if not suffix:
                skip_target = True
        else:
            cleaned.append(token)
    return [token.replace("\ue000", "(").replace("\ue001", ")") for token in cleaned]


def tokens(source):
    """Return shell words and delimiter tokens in source order."""
    return _lex(source)


def segments(source):
    """Return command word lists, splitting on shell control delimiters."""
    result = []
    current = []
    for token in tokens(source):
        if token and all(c in _DELIMS for c in token):
            if current:
                result.append(current)
                current = []
        else:
            current.append(token)
    if current:
        result.append(current)
    return result
