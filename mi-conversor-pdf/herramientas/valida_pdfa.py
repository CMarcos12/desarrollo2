import sys, glob, pikepdf, pikepdf.pdfa as pa, collections
files = sys.argv[1:]
tot = collections.Counter()
for f in files:
    flav = '1b' if 'pdfa-1b' in f else '2b' if 'pdfa-2b' in f else '3b'
    rep = pa.check(pikepdf.open(f), flav)
    v = [x for x in rep.findings if x.kind == 'violation']
    u = [x for x in rep.findings if x.kind == 'unsupported']
    print(f"{f.split('/')[-1]:34s} PDF/A-{flav}  veredicto={rep.verdict}  violaciones={len(v)}  no-verificables={len(u)}")
    for x in v[:6]: print("     ✗", str(getattr(x, 'rule_id', '')), '|', (getattr(x, 'message', '') or '')[:170], '|', getattr(x, 'location', ''))
    tot[rep.verdict] += 1
print(dict(tot))
