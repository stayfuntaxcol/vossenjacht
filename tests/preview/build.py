"""Build the separate browser-only demo. Never modifies docs or production config."""
from pathlib import Path
import os, shutil, sys
from PIL import Image
root=Path(__file__).resolve().parents[2]
src=root/'docs'
dest=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'preview-dist'
if dest.exists() and any(dest.iterdir()):
    raise SystemExit('Choose an empty output directory; no existing files will be overwritten.')
dest.mkdir(parents=True,exist_ok=True)
game=dest/'game'; game.mkdir()
for name in ['js','css','host.css','host.html','player.html']:
    p=src/name
    if p.is_dir():shutil.copytree(p,game/name)
    else:shutil.copy2(p,game/name)
(game/'assets').mkdir()
for p in (src/'assets').glob('*.png'):
    with Image.open(p) as im:
        im.thumbnail((1000,1000));im.save(game/'assets'/(p.stem+'.webp'),format='WEBP',quality=84,method=4)
for p in game.rglob('*'):
    if p.suffix not in ('.js','.css','.html'):continue
    s=p.read_text()
    if p.suffix=='.js':
        rel=os.path.relpath(game/'preview-firestore.mjs',p.parent).replace(os.sep,'/')
        if not rel.startswith('.'):rel='./'+rel
        s=s.replace('https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js',rel)
    s=s.replace('.png','.webp')
    if p.suffix=='.html':
        s=s.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>','')
        s=s.replace('<head>',"""<head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:;"><style>#newRaidBtn,#qrJoinToggleBtn,#addBotBtn{display:none!important}</style>""")
    p.write_text(s)
(game/'js/firebase.js').write_text('export function initAuth(cb){queueMicrotask(()=>cb({uid:"preview-human"}));}\n')
here=Path(__file__).resolve().parent
shutil.copy2(here/'preview-firestore.mjs',game/'preview-firestore.mjs')
for name in ['index.html','preview.mjs']:shutil.copy2(here/name,dest/name)
for p in (game/'js').rglob('*.js'):
    assert not any(h in p.read_text() for h in ['gstatic.com','firebaseapp.com','firebaseio.com']),f"Unexpected external Firebase endpoint in {p}"
print(f"Built isolated preview: {dest}")
