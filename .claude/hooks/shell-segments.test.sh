#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
python3 -I -B - "$SCRIPT_DIR/lib/shell_segments.py" <<'PY'
import importlib.util
import os
import sys
import tempfile

spec = importlib.util.spec_from_file_location("shell_segments", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
cwd = os.getcwd()

assert module.commands('git restore ' + chr(92) + '\n README.md', cwd) == [('git', ['restore', 'README.md'], cwd)]
assert module.commands('echo $((1<<2))\ngit restore x', cwd) == [
    ('echo', ['$((1<<2))'], cwd), ('git', ['restore', 'x'], cwd)]
assert module.commands('cat <<< "hi"\ngit restore x', cwd)[-1] == ('git', ['restore', 'x'], cwd)
assert module.commands("cat <<'EOF'\ngit restore x\nEOF\ngit status", cwd) == [
    ('cat', [], cwd), ('git', ['status'], cwd)]
assert module.commands('git restore x 2>&1 | tail -3', cwd) == [
    ('git', ['restore', 'x'], cwd), ('tail', ['-3'], cwd)]
assert module.commands("git commit -m $'don\\'t' # comment", cwd) == [
    ('git', ['commit', '-m', "don't"], cwd)]
assert module.commands('echo ${#x} a#b', cwd) == [('echo', ['${#x}', 'a#b'], cwd)]
try:
    module.commands('git restore "x', cwd)
except ValueError:
    pass
else:
    raise AssertionError('unclosed quote did not raise ValueError')

pairs = [
    ('git -C $(pwd) push', 'git -C "$(pwd)" push'),
    ('git -C `pwd` push', 'git -C "`pwd`" push'),
    ('git -C a$(pwd)b push', 'git -C a"$(pwd)"b push'),
    ('git -C $(pwd)/b push', 'git -C "$(pwd)"/b push'),
    ('git -C $(echo $(pwd)) push', 'git -C "$(echo $(pwd))" push'),
    ('git log $(git merge-base a b)..HEAD', 'git log "$(git merge-base a b)"..HEAD'),
    ('git push $(echo x) && ls', 'git push "$(echo x)" && ls'),
    ('git -C $(echo ")") push', 'git -C "$(echo ")")" push'),
]
for plain, quoted in pairs:
    assert module.commands(plain, cwd) == module.commands(quoted, cwd), plain
assert module.commands(pairs[0][0], cwd) == [('git', ['-C', '$(pwd)', 'push'], cwd), ('pwd', [], cwd)]
for source in ['echo $(case $x in a) git push;; esac)', 'echo "$(case $x in (a) ls;; b) git push;; esac)"',
               'echo $(echo case in) $(git push)', 'echo $(git push)', 'echo `git push`', 'x=$(git push)',
               'x=$(pwd) git push', 'for f in $(ls); do git push; done',
               '$(( $(git push) ))', r'echo `echo \`git push\``']:
    assert ('git', ['push'], cwd) in module.commands(source, cwd), source
assert ('git', ['push'], cwd) in module.commands("echo $(echo x # don't\n git push\n)", cwd)
for marker in ["'EOF'", '"EOF"', r'\EOF']:
    assert ('git', ['push'], cwd) not in module.commands('cat <<' + marker + '\n$(git push)\nEOF', cwd)
assert ('git', ['push'], cwd) in module.commands('cat <<EOF\n$(git push)\nEOF', cwd)
assert ('git', ['push'], cwd) in module.commands('cat <<EOF\n`git push`\nEOF', cwd)
assert ('git', ['push'], cwd) in module.commands('cat <<EOF\n\'"$(git push)"\'\nEOF', cwd)
assert ('git', ['push'], cwd) in module.commands('cat <<EOF\n$(( $(git push) ))\nEOF', cwd)
assert module.commands(r'echo `echo \`git push\``', cwd) == module.commands(r'echo "`echo \`git push\``"', cwd)

assert ('git', ['push'], cwd) not in module.commands(r'cat <<EOF' + '\n' + r'\$(git push)' + '\nEOF', cwd)
for source in ['cat <<EOF\n$(git push\nEOF', 'cat <<EOF\n`git push\nEOF']:
    try:
        module.commands(source, cwd)
    except ValueError:
        pass
    else:
        raise AssertionError(source)
for source in ['<(git push)', 'a=(git push)', '(cd .; git push)', 'f() { git push; }']:
    assert ('git', ['push'], cwd) in module.commands(source, cwd), source
assert module.commands('echo $((1+2))', cwd) == [('echo', ['$((1+2))'], cwd)]
with tempfile.TemporaryDirectory(dir=cwd) as subdir:
    assert ('git', ['push'], cwd) in module.commands('cd $(git rev-parse --show-toplevel) && git push', subdir)

with tempfile.TemporaryDirectory(dir=cwd) as subdir:
    assert module.commands('cd ' + subdir + ' && git push', cwd) == [('git', ['push'], subdir)]
assert module.commands('git push>/dev/null', cwd) == [('git', ['push'], cwd)]
assert module.commands("bash -c 'git commit -am x'", cwd) == [('git', ['commit', '-am', 'x'], cwd)]
PY
echo 'shell-segments: all cases passed'
