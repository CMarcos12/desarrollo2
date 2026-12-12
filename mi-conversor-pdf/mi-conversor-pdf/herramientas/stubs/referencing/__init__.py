from urllib.parse import urljoin, urldefrag
class Resource:
    def __init__(self, contents): self.contents = contents
    @classmethod
    def from_contents(cls, contents, default_specification=None): return cls(contents)
class Resolved:
    def __init__(self, contents, resolver): self.contents = contents; self.resolver = resolver
class Resolver:
    def __init__(self, registry, base=''): self._r = registry; self._base = base
    def lookup(self, ref):
        full = urljoin(self._base, ref) if self._base else ref
        uri, frag = urldefrag(full)
        res = self._r._res.get(uri)
        if res is None: raise KeyError(f'recurso no registrado: {uri}')
        node = res.contents
        if frag:
            for part in frag.lstrip('/').split('/'):
                part = part.replace('~1', '/').replace('~0', '~')
                node = node[int(part)] if isinstance(node, list) else node[part]
        return Resolved(node, Resolver(self._r, uri))
class Registry:
    def __init__(self, res=None): self._res = dict(res or {})
    def with_resources(self, pairs):
        d = dict(self._res)
        for u, r in pairs: d[u] = r
        return Registry(d)
    def resolver(self, base_uri=''): return Resolver(self, base_uri)
