#!/usr/bin/env python3
"""Stamp version numbers onto the app's files in index.html.

Browsers keep copies of CSS and JS files. Each file's address gets ?v=<hash of
its contents>, so a changed file has a new address and is fetched again.

Run after changing anything in css/ or js/:   python3 tools/stamp.py
"""
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / 'index.html'


def versioned(path):
    digest = hashlib.sha256((ROOT / path).read_bytes()).hexdigest()[:8]
    return f'{path}?v={digest}'


html = INDEX.read_text(encoding='utf-8')

# The import map redirects every `import './x.js'` to its versioned address,
# so the JS files themselves never need editing.
modules = sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / 'js').glob('*.js'))
import_map = json.dumps({'imports': {f'./{m}': f'./{versioned(m)}' for m in modules}}, indent=2)
block = f'<script type="importmap">\n{import_map}\n</script>'

if '<script type="importmap">' in html:
    html = re.sub(r'<script type="importmap">.*?</script>', lambda _: block, html, flags=re.S)
else:  # the map must come before the first module script
    html = html.replace('<script type="module"', f'{block}\n<script type="module"', 1)

for attr, path in (('href', 'css/styles.css'), ('src', 'js/app.js')):
    html = re.sub(rf'{attr}="{re.escape(path)}(\?v=\w+)?"', f'{attr}="{versioned(path)}"', html)

INDEX.write_text(html, encoding='utf-8')
print('Stamped', len(modules), 'modules and the stylesheet.')
