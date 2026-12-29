"""Small, deliberately non-executing shell lexer for command guard hooks."""

import os
import re
import shlex


_DELIMS = ";&|()\n"
_SHELLS = {"bash", "sh", "dash", "zsh", "ksh", "su"}
_SHELL = r"(?:\S*/)?(?:bash|sh|dash|zsh|ksh)(?:\s+-\S+)*\s*"
_READS_HEREDOC = re.compile(rf"(?:^|[;&|(\s]){_SHELL}$")
_PIPES_TO_SHELL = re.compile(rf"\|\s*{_SHELL}(?:$|[;&|)])")
_OPEN_CASE = re.compile(r"(?:^|[;&|(\s])case\s+\S+\s+in\s(?!.*\besac\b)", re.DOTALL)
# Operators inside quotes are text. They get these stand-ins until the words are split.
_HIDDEN = {ord(c): 0xE010 + i for i, c in enumerate(_DELIMS + "<>")}
_SHOWN = {stand_in: c for c, stand_in in _HIDDEN.items()}


def _heredocs(source, scripts):
    """Remove the texts of heredocs. Collect those that a shell runs."""
    lines = source.splitlines(keepends=True)
    out = []
    i = 0
    declaration = re.compile(r"(?<!<)<<(-?)\s*(?:'([^']+)'|\"([^\"]+)\"|([^\s;&|()<>]+))")
    while i < len(lines):
        line = lines[i]
        i += 1
        out.append(line)
        for m in declaration.finditer(line):
            before = line[:m.start()]
            if before.count("((") > before.count("))"):
                continue  # a shift in arithmetic
            tabs, marker = bool(m.group(1)), m.group(2) or m.group(3) or m.group(4).replace("\\", "")
            end = next((j for j in range(i, len(lines)) if (lines[j].lstrip("\t") if tabs else lines[j]).rstrip("\r\n") == marker), None)
            if end is not None:
                if _READS_HEREDOC.search(before) or _PIPES_TO_SHELL.search(line[m.end():]):
                    scripts.append("".join(lines[i:end]))
                if m.group(4) and "\\" not in m.group(4):
                    # The marker is not quoted, so the shell runs the substitutions in the text.
                    body = "".join(lines[i:end])
                    j = 0
                    while j < len(body):
                        if body[j] == "\\" and j + 1 < len(body) and body[j + 1] in "$`\\":
                            j += 2
                        elif body[j] == "`" or (body.startswith("$(", j) and not body.startswith("$((", j)):
                            j, _ = _substitution(body, j, scripts)
                        else:
                            j += 1
                out.extend("\n" if lines[j].endswith("\n") else "" for j in range(i, end))
                out.append("\n" if lines[end].endswith("\n") else "")
                i = end + 1
    return "".join(out)


def _closing(source, start):
    """Return the position of the parenthesis that closes a substitution."""
    depth = 1
    quote = None
    i = start
    word = False
    while i < len(source):
        c = source[i]
        if c == "\\" and quote != "'":
            i += 1
        elif quote:
            if c == quote:
                quote = None
        elif c == "#" and not word:
            while i < len(source) and source[i] != "\n":
                i += 1
            word = False
            continue
        elif c in "'\"":
            quote = c
        elif c == "(":
            depth += 1
        elif c == ")":
            if depth == 1 and _OPEN_CASE.search(source[start:i]) and re.search(r"\besac\b", source[i:]):
                i += 1
                word = False
                continue  # the end of a case pattern
            depth -= 1
            if not depth:
                return i
        if not quote:
            word = c not in " \t\r\n;&|()"
        i += 1
    raise ValueError("unclosed substitution")


def _substitution(source, index, texts):
    """Collect the command text of the substitution at index.

    Return the position after it, and the substitution as text for a double quoted word.
    """
    backtick = source[index] == "`"
    start = index + (1 if backtick else 2)
    if backtick:
        end = start
        inner = []
        while end < len(source) and source[end] != "`":
            if source[end] == "\\" and end + 1 < len(source) and source[end + 1] in "`$\\":
                end += 1
            inner.append(source[end])
            end += 1
        if end == len(source):
            raise ValueError("unclosed substitution")
        texts.append("".join(inner))
    else:
        end = _closing(source, start)
        texts.append(source[start:end])
    text = source[index:end + 1].translate(_HIDDEN).replace("\\", "\\\\").replace('"', '\\"')
    return end + 1, text


def _prepare(source, texts):
    """Make the source readable for shlex. Collect the texts inside it that run as commands."""
    source = _heredocs(source, texts)
    out = []
    state = None
    word = False
    number = False  # the word so far is a number, which may name a file descriptor
    i = 0
    while i < len(source):
        c = source[i]
        if state == "single":
            out.append(c.translate(_HIDDEN))
            if c == "'":
                state = None
            i += 1
            continue
        if state == "double":
            if c == "\\" and i + 1 < len(source) and source[i + 1] == "\n":
                i += 2
                continue
            if c == "\\" and i + 1 < len(source):
                # An escaped quote does not end the string. shlex would keep the backslash before $ and `.
                out.append(source[i + 1] if source[i + 1] in "$`" else source[i:i + 2].translate(_HIDDEN))
                i += 2
                continue
            if c == "`" or (source.startswith("$(", i) and not source.startswith("$((", i)):
                i, text = _substitution(source, i, texts)
                out.append(text)
                continue
            out.append(c.translate(_HIDDEN))
            if c == '"':
                state = None
            i += 1
            continue
        if c == "\\" and i + 1 < len(source) and source[i + 1] == "\n":
            i += 2
            continue
        if c == "\\" and i + 1 < len(source):
            # An escaped quote or # outside quotes is an ordinary character.
            out.append(source[i:i + 2].translate(_HIDDEN))
            word = True
            number = False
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
            out.append('"' + "".join(quoted).translate(_HIDDEN).replace("\\", "\\\\").replace('"', '\\"') + '"')
            word = True
            number = False
            continue
        if c == "`" or (source.startswith("$(", i) and not source.startswith("$((", i)):
            i, text = _substitution(source, i, texts)
            out.append('"' + text + '"')
            word = True
            number = False
            continue
        if c in "<>" and word and not number and source[i - 1] not in "<>":
            # A redirection ends the word before it: `push>log` is `push >log`.
            out.append(" ")
        number = c.isdigit() and (number or not word)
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


def _lex(source, texts):
    """Return shell words and delimiter tokens in source order."""
    source = _prepare(source, texts)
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
    redirect = re.compile(r"^(?:\d*>>?|\d*<<<|\d*<<-?|\d*<|&>>?)")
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


# Words that may stand before a command, with their options that take a value.
_PREFIXES = {
    "sudo": {"-u", "-g", "-h", "-p", "-C", "-T", "-U", "-D", "-R", "-r", "-t"},
    "env": {"-u", "-C", "-S", "--unset", "--chdir"},
    "nice": {"-n"},
    "timeout": {"-k", "-s", "--kill-after", "--signal"},
    "time": {"-f", "-o"},
    "exec": {"-a"},
    "stdbuf": {"-i", "-o", "-e"},
    "ionice": {"-c", "-n", "-p"},
    "flock": {"-w", "-E"},
    "xargs": {"-a", "-d", "-E", "-I", "-L", "-n", "-P", "-s"},
    "nohup": set(),
    "setsid": set(),
    "command": set(),
}
_KEYWORDS = {"!", "{", "if", "then", "else", "elif", "while", "until", "do"}


def _without_prefix(words):
    i = 0
    while i < len(words):
        name = os.path.basename(words[i])
        if words[i] in _KEYWORDS or ("=" in words[i] and not words[i].startswith("-")):
            i += 1
        elif name in _PREFIXES:
            i += 1
            while i < len(words) and words[i].startswith("-"):
                if name == "command" and words[i] in {"-v", "-V"}:
                    return []  # only looks for the command
                i += 2 if words[i] in _PREFIXES[name] else 1
            if name in {"timeout", "flock"}:
                i += 1  # the duration, or the lock file
        else:
            break
    return words[i:]


def _shell_command(args):
    """Return the text that `bash -c` and the like run, or None for a script file."""
    runs_text = False
    i = 0
    while i < len(args):
        if args[i] in {"--rcfile", "--init-file"}:
            i += 2
        elif args[i].startswith("--"):
            i += 1
        elif args[i][:1] in {"-", "+"}:
            runs_text = runs_text or (args[i][0] == "-" and "c" in args[i])
            i += 2 if "o" in args[i] or "O" in args[i] else 1
        else:
            return args[i] if runs_text else None
    return None


def _cd(args, cwd):
    """Return the directory after a cd, or None when only the shell knows it."""
    if "-" in args:
        return None
    args = [arg for arg in args if not arg.startswith("-")]
    target = args[0] if args else "~"
    if target == "$(git rev-parse --show-toplevel)":
        top = cwd
        while not os.path.exists(os.path.join(top, ".git")):
            if top == os.path.dirname(top):
                return None
            top = os.path.dirname(top)
        return top
    path = os.path.abspath(os.path.join(cwd, os.path.expanduser(target)))
    return path if os.path.isdir(path) else None


def _inner_text(name, args, piped):
    """Return the text that a command runs as commands, or None. piped is the command that writes to it."""
    if name == "eval":
        return " ".join(args)
    if name == "trap":
        text = next((arg for arg in args if not arg.startswith("-")), None)
        return text if len(args) > 1 else None
    if name in _SHELLS:
        text = _shell_command(args)
        if text is None and piped and piped[0] in {"echo", "printf"} and all(arg.startswith("-") for arg in args):
            text = " ".join(piped[1])
        return text
    return None


def _find_runs(args):
    """Return the words of each command that find runs."""
    runs = []
    for i, arg in enumerate(args):
        if arg in {"-exec", "-execdir", "-ok", "-okdir"}:
            words = args[i + 1:]
            words = _without_prefix(words[:words.index(";")] if ";" in words else words)
            if words:
                runs.append(words)
    return runs


def _run_by_find(words, directory, depth):
    name, args = os.path.basename(words[0]), words[1:]
    text = _inner_text(name, args, None)
    return [(name, args, directory)] if text is None else commands(text, directory, depth + 1)


def commands(source, cwd, depth=0):
    """Return (name, arguments, directory) of each command, in the order of the source.

    It follows cd, and looks into subshells, `bash -c`, eval, trap, command
    substitutions, and texts that a shell reads from a heredoc or from echo.
    After a cd that it cannot follow, it returns the command once for each
    directory seen so far. It raises ValueError for a source that it cannot read.
    Known limits: aliases, functions, script files, other languages, and the
    paths that xargs or find add.
    """
    if depth > 4:
        raise ValueError("nested too deeply")
    texts = []
    found = []
    here = [cwd]  # where the next command may run
    seen = [cwd]
    outer = []  # the directories outside the open parentheses
    words = []
    piped = None
    for token in _lex(source, texts) + ["\n"]:
        if not token or any(c not in _DELIMS for c in token):
            words.append(token.translate(_SHOWN))
            continue
        words = _without_prefix(words)
        last = None
        if words:
            name, args = os.path.basename(words[0]), words[1:]
            last = (name, args)
            for run in _find_runs(args) if name == "find" else []:
                for directory in here:
                    found += _run_by_find(run, directory, depth)
            text = _inner_text(name, args, piped)
            if name == "cd":
                targets = [_cd(args, directory) for directory in here]
                here = list(seen) if None in targets else targets
                seen = list(dict.fromkeys(seen + here))
            elif text is not None:
                for directory in here:
                    found += commands(text, directory, depth + 1)
            else:
                found += [(name, args, directory) for directory in here]
        words = []
        piped = last if token == "|" else None
        # Adjacent delimiters arrive as one token.
        for c in token:
            if c == "(":
                outer.append(here)
            elif c == ")" and outer:
                here = outer.pop()
    # Where these texts stand is not known here, so take each directory.
    for text in texts:
        for directory in seen:
            found += commands(text, directory, depth + 1)
    return found


def git_call(args, cwd):
    """Return the directory, the subcommand and its arguments of a git command."""
    valued = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--exec-path"}
    i = 0
    while i < len(args) and args[i].startswith("-"):
        if args[i] == "-C" and i + 1 < len(args):
            cwd = os.path.abspath(os.path.join(cwd, os.path.expanduser(args[i + 1])))
        i += 2 if args[i] in valued else 1
    return cwd, args[i] if i < len(args) else "", args[i + 1:]


def takes_new_branch(arg):
    """Tell whether the word after this checkout option names a new branch, as after -b or -qb."""
    return arg == "--orphan" or re.fullmatch(r"-[a-zA-Z]*[bB]", arg) is not None
