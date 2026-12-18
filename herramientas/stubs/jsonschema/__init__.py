"""Validador JSON Schema mínimo (borrador 2020-12, solo las palabras clave usadas por pikepdf.pdfa)."""
import re
from .exceptions import ValidationError

def _is_type(v, t):
    if t == 'object': return isinstance(v, dict)
    if t == 'array': return isinstance(v, list)
    if t == 'string': return isinstance(v, str)
    if t == 'boolean': return isinstance(v, bool)
    if t == 'null': return v is None
    if t == 'integer': return (isinstance(v, int) and not isinstance(v, bool)) or (isinstance(v, float) and v.is_integer())
    if t == 'number': return isinstance(v, (int, float)) and not isinstance(v, bool)
    return False

class Draft202012Validator:
    def __init__(self, schema, registry=None, **kw):
        self.schema = schema; self.registry = registry

    def iter_errors(self, instance):
        resolver = self.registry.resolver() if self.registry else None
        yield from self._eval(self.schema, instance, resolver)

    def is_valid(self, instance, schema, resolver):
        return not any(True for _ in self._eval(schema, instance, resolver))

    def _eval(self, schema, inst, resolver):
        if schema is True or schema is None: return
        if schema is False:
            yield ValidationError(f'{inst!r} no es válido (esquema false)', None, False, inst); return
        for k, val in schema.items():
            fn = getattr(self, 'k_' + k.replace('$', 'S_'), None)
            if fn is None: continue
            for e in fn(val, inst, schema, resolver):
                if e.validator is None: e.validator = k; e.validator_value = val
                if k not in ('if', '$ref'): e.relative_schema_path.appendleft(k)
                yield e

    def _sub(self, schema, inst, resolver, path=None, spath=None):
        for e in self._eval(schema, inst, resolver):
            if path is not None: e.relative_path.appendleft(path)
            if spath is not None: e.relative_schema_path.appendleft(spath)
            yield e

    # --- palabras clave
    def k_S_ref(self, ref, inst, schema, resolver):
        r = resolver.lookup(ref)
        yield from self._eval(r.contents, inst, r.resolver)
    def k_type(self, t, inst, schema, resolver):
        ts = t if isinstance(t, list) else [t]
        if not any(_is_type(inst, x) for x in ts): yield ValidationError(f'{inst!r} no es de tipo {t!r}')
    def k_const(self, c, inst, schema, resolver):
        if inst != c or type(inst) != type(c) and not (isinstance(inst, (int, float)) and isinstance(c, (int, float))): yield ValidationError(f'{c!r} era esperado')
    def k_enum(self, en, inst, schema, resolver):
        if not any(inst == x and (type(inst) == type(x) or (isinstance(inst, (int, float)) and isinstance(x, (int, float)) and not isinstance(inst, bool) and not isinstance(x, bool))) for x in en):
            yield ValidationError(f'{inst!r} no está entre los valores permitidos {en!r}')
    def k_required(self, req, inst, schema, resolver):
        if isinstance(inst, dict):
            for r in req:
                if r not in inst: yield ValidationError(f'{r!r} es una propiedad obligatoria')
    def k_properties(self, props, inst, schema, resolver):
        if isinstance(inst, dict):
            for p, sub in props.items():
                if p in inst: yield from self._sub(sub, inst[p], resolver, path=p, spath=p)
    def k_patternProperties(self, pp, inst, schema, resolver):
        if isinstance(inst, dict):
            for pat, sub in pp.items():
                for k, v in inst.items():
                    if re.search(pat, k): yield from self._sub(sub, v, resolver, path=k, spath=pat)
    def _extras(self, schema, inst):
        pats = list(schema.get('patternProperties', {}))
        return [k for k in inst if k not in schema.get('properties', {}) and not any(re.search(p, k) for p in pats)]
    def k_additionalProperties(self, ap, inst, schema, resolver):
        if not isinstance(inst, dict): return
        extras = self._extras(schema, inst)
        if ap is False:
            if extras:
                yield ValidationError('Additional properties are not allowed (%s %s unexpected)' % (', '.join(repr(e) for e in extras), 'was' if len(extras) == 1 else 'were'))
        else:
            for x in extras: yield from self._sub(ap, inst[x], resolver, path=x)
    def _evaluated(self, schema, inst, resolver):
        ev = set()
        if not isinstance(inst, dict) or not isinstance(schema, dict): return ev
        ev |= set(schema.get('properties', {})) & set(inst)
        for pat in schema.get('patternProperties', {}):
            ev |= {k for k in inst if re.search(pat, k)}
        if 'additionalProperties' in schema: ev |= set(self._extras(schema, inst))
        if '$ref' in schema:
            r = resolver.lookup(schema['$ref']); ev |= self._evaluated(r.contents, inst, r.resolver)
        for s in schema.get('allOf', []): ev |= self._evaluated(s, inst, resolver)
        for key in ('anyOf', 'oneOf'):
            for s in schema.get(key, []):
                if self.is_valid(inst, s, resolver): ev |= self._evaluated(s, inst, resolver)
        if 'if' in schema:
            if self.is_valid(inst, schema['if'], resolver):
                ev |= self._evaluated(schema['if'], inst, resolver); ev |= self._evaluated(schema.get('then', {}), inst, resolver)
            else: ev |= self._evaluated(schema.get('else', {}), inst, resolver)
        return ev
    def k_unevaluatedProperties(self, up, inst, schema, resolver):
        if not isinstance(inst, dict): return
        extras = [k for k in inst if k not in self._evaluated(schema, inst, resolver)]
        if up is False:
            if extras:
                yield ValidationError('Unevaluated properties are not allowed (%s %s unexpected)' % (', '.join(repr(e) for e in extras), 'was' if len(extras) == 1 else 'were'))
        else:
            for x in extras: yield from self._sub(up, inst[x], resolver, path=x)
    def k_items(self, items, inst, schema, resolver):
        if isinstance(inst, list):
            start = len(schema.get('prefixItems', []))
            for i, v in enumerate(inst[start:], start): yield from self._sub(items, v, resolver, path=i)
    def k_prefixItems(self, pre, inst, schema, resolver):
        if isinstance(inst, list):
            for i, (sub, v) in enumerate(zip(pre, inst)): yield from self._sub(sub, v, resolver, path=i, spath=i)
    def k_minItems(self, n, inst, schema, resolver):
        if isinstance(inst, list) and len(inst) < n: yield ValidationError(f'{inst!r} es demasiado corto')
    def k_maxItems(self, n, inst, schema, resolver):
        if isinstance(inst, list) and len(inst) > n: yield ValidationError(f'{inst!r} es demasiado largo')
    def k_pattern(self, pat, inst, schema, resolver):
        if isinstance(inst, str) and not re.search(pat, inst): yield ValidationError(f'{inst!r} no cumple el patrón {pat!r}')
    def k_minimum(self, m, inst, schema, resolver):
        if _is_type(inst, 'number') and inst < m: yield ValidationError(f'{inst!r} es menor que el mínimo {m!r}')
    def k_maximum(self, m, inst, schema, resolver):
        if _is_type(inst, 'number') and inst > m: yield ValidationError(f'{inst!r} es mayor que el máximo {m!r}')
    def k_multipleOf(self, m, inst, schema, resolver):
        if _is_type(inst, 'number') and abs(round(inst / m) * m - inst) > 1e-9: yield ValidationError(f'{inst!r} no es múltiplo de {m!r}')
    def k_contains(self, sub, inst, schema, resolver):
        if isinstance(inst, list) and not any(self.is_valid(v, sub, resolver) for v in inst): yield ValidationError(f'{inst!r} no contiene ningún elemento válido')
    def k_allOf(self, subs, inst, schema, resolver):
        for i, s in enumerate(subs): yield from self._sub(s, inst, resolver, spath=i)
    def k_anyOf(self, subs, inst, schema, resolver):
        if not any(self.is_valid(inst, s, resolver) for s in subs): yield ValidationError(f'{inst!r} no es válido bajo ninguno de los esquemas dados')
    def k_oneOf(self, subs, inst, schema, resolver):
        n = sum(1 for s in subs if self.is_valid(inst, s, resolver))
        if n != 1: yield ValidationError(f'{inst!r} debe cumplir exactamente un esquema (cumple {n})')
    def k_not(self, sub, inst, schema, resolver):
        if self.is_valid(inst, sub, resolver): yield ValidationError(f'{inst!r} no debería ser válido bajo {sub!r}')
    def k_if(self, cond, inst, schema, resolver):
        if self.is_valid(inst, cond, resolver):
            if 'then' in schema: yield from self._sub(schema['then'], inst, resolver, spath='then')
        elif 'else' in schema: yield from self._sub(schema['else'], inst, resolver, spath='else')
