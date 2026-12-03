"""Copy the staging home page to the live repo, removing the staging-only parts.
Usage: python3 tools/promote.py <staging repo> <live repo>"""
import re, sys
stg, live = sys.argv[1], sys.argv[2]
p = open(f'{stg}/index.html').read()
def rep(a, b):
    global p
    assert p.count(a) == 1, 'expected once: ' + a[:70]
    p = p.replace(a, b)
p, n = re.subn(r'<div class="staging">.*?</div>\n', '', p, count=1, flags=re.S); assert n == 1, 'staging banner not found'
rep('  .staging { background: #b3261e; color: #fff; font: 600 13px/1.4 var(--sans); text-align: center; padding: 6px 16px; }\n  .staging a { color: #fff; }\n', '')
rep('<meta name="robots" content="noindex, nofollow">\n', '')
rep('<title>[Staging] Kentucky Lineup Lab</title>', '<title>Kentucky Lineup Lab</title>')
rep('document.title = `[Staging] Kentucky Lineup Lab, ${s}`;', 'document.title = `Kentucky Lineup Lab, ${s}`;')
for bad in ['[Staging]', 'STAGING', 'noindex', 'class="staging"']:
    assert bad not in p, bad
open(f'{live}/index.html', 'w').write(p)
print('promoted index.html')
