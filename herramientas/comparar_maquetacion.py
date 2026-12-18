import subprocess, re, sys
A,B=sys.argv[1],sys.argv[2]
def lines(pdf, page):
    out=subprocess.run(['pdftotext','-f',str(page),'-l',str(page),'-bbox-layout',pdf,'-'],capture_output=True,text=True).stdout
    return [(float(m.group(2)),float(m.group(1)),' '.join(re.findall(r'>([^<]+)</word>',m.group(5)))) for m in re.finditer(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</line>',out,re.S)]
npg=lambda f: int(re.search(r'Pages:\s+(\d+)',subprocess.run(['pdfinfo',f],capture_output=True,text=True).stdout).group(1))
na,nb=npg(A),npg(B); print('páginas: mío',na,'| referencia',nb)
tot=0; same=0
for pg in range(1,min(na,nb)+1):
    a=sorted(lines(A,pg)); b=sorted(lines(B,pg))   # orden por posición, no por orden de extracción
    ta=[(round(y),round(x/4),t[:20]) for y,x,t in a]; tb=[(round(y),round(x/4),t[:20]) for y,x,t in b]
    sa=set(t for _,_,t in ta); sb=set(t for _,_,t in tb)
    eq=len(sa&sb); n=max(len(sa),len(sb)); tot+=n; same+=eq
    print(f'  p{pg}: líneas {len(a):2d}/{len(b):2d}  mismo comienzo de línea en ambos: {eq}/{n}')
print(f'TOTAL: {same}/{tot} ({100*same/max(tot,1):.0f} %)')
