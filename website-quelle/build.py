r=lambda p:open('src/'+p).read()
h=r('page.html').replace('/*FONTS*/','\n'.join(l for l in r('fonts.css').splitlines() if 'B612' not in l))
for k,*f in [('/*DATA*/','data.js'),('/*LAND*/','land.js'),('/*NET*/','netdata.js','net.js'),('/*HOW*/','how.js'),('/*APP*/','app.js')]: h=h.replace(k,''.join(map(r,f)))
import re
open('dist/index.html','w').write(h);print(len(h))
