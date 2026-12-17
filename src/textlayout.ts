/**
 * Diseño de párrafos multilingüe: segmentación, selección de fuente, shaping,
 * corte de líneas y reordenamiento bidireccional.
 */
import { TtfFont } from "./ttf.js";
import { OutGlyph, ScriptKey, scriptOf, shapeRun } from "./shape.js";
import { mirrorChar, resolveBidi, visualOrder } from "./bidi.js";
import type { Color } from "./color.js";

export type FontKey = "regular" | "bold" | "italic" | "bolditalic";

export interface Style {
  font: FontKey;
  size: number;
  color: Color;
  underline?: boolean;
  strike?: boolean;
  /** Desplazamiento de línea base en puntos (superíndice > 0, subíndice < 0). */
  shift?: number;
  /** Código de idioma BCP-47 ("ar", "ur", "hi", "ja"…). */
  lang?: string;
  /** Familia de fuente pedida (latina, asiática oriental, escrituras complejas). */
  family?: string; familyEa?: string; familyCs?: string;
  /** Color de fondo del texto (resaltado). */
  bg?: Color;
}
export interface Span { text: string; style: Style }

export interface ResolvedFont { ttf: TtfFont; fauxBold: boolean; fauxItalic: boolean }
export interface FontProvider { pick(cp: number, key: FontKey, lang?: string, family?: string): ResolvedFont }

export interface Token {
  glyphs: OutGlyph[];
  rf: ResolvedFont;
  style: Style;
  /** Ancho en puntos. */
  width: number;
  level: number;
  kind: "word" | "space" | "tab" | "break";
  text: string;
  script: ScriptKey;
  /** Espacio final colgante (no cuenta para alinear). */
  hang?: boolean;
  /** Carácter de relleno de una tabulación (puntos, guiones…). */
  leader?: string;
}

export interface Line {
  tokens: Token[]; // orden visual
  /** Ancho visible (sin espacios finales). */
  width: number;
  trailing: number;
  ascent: number;
  descent: number;
  height: number;
  rtl: boolean;
  last: boolean;
  /** El espacio extra de interlineado va encima del texto (Word). */
  natural?: boolean;
}

export interface LayoutOptions {
  width: number;
  rtl?: boolean;
  /** Multiplicador de interlineado. */
  lineHeight?: number;
  tabSize?: number;
  /** Sangría adicional de la primera línea (puede ser negativa = sangría francesa). */
  firstLine?: number;
  lineExact?: number;
  lineAtLeast?: number;
  /** El interlineado se mide sobre la altura natural de la fuente (como Word): 1 = sencillo. */
  natural?: boolean;
  /** Tabulaciones personalizadas (posición en pt desde el margen izquierdo del texto). */
  tabs?: { pos: number; align: "left" | "center" | "right" | "decimal"; leader?: string }[];
}

const LANG_TAG: Record<string, string> = {
  ar: "ARA ", ur: "URD ", fa: "FAR ", tr: "TRK ", vi: "VIT ", ro: "ROM ", hi: "HIN ", bn: "BEN ", ta: "TAM ", th: "THA ",
  ja: "JAN ", ko: "KOR ", zh: "ZHS ", he: "IWR ", el: "ELL ", ru: "RUS ", uk: "UKR ", pl: "PLK ", cs: "CSY ", id: "IND ",
};
const WS = /^[\s\u200b]+$/u;
const NON_STARTER = /^[\p{Pe}\p{Pf}\p{Po}\u3001\u3002\uff0c\uff0e\uff01\uff1f\uff1a\uff1b\u30fc\u3005]/u;
const OPENER = /[\p{Ps}\p{Pi}]$/u;
const OPEN_PUNCT_KEEP = /^[¿¡#@$]$/u;

function scriptsOf(chars: string[]): ScriptKey[] {
  const out: ScriptKey[] = chars.map(scriptOf);
  let last: ScriptKey = "common";
  for (let i = 0; i < out.length; i++) { if (out[i] === "common") out[i] = last; else last = out[i]; }
  for (let i = out.length - 1, nxt: ScriptKey = "common"; i >= 0; i--) { if (out[i] === "common") out[i] = nxt; else nxt = out[i]; }
  return out.map((s) => (s === "common" ? "latin" : s));
}

interface Piece { s: number; e: number; kind: Token["kind"] }

export interface LazyLayout { next(width: number, origin?: number): Line | null; readonly done: boolean; readonly rtl: boolean }

/** Prepara el párrafo; las líneas se piden de una en una con el ancho disponible en cada altura. */
export function prepareLayout(spans: Span[], fp: FontProvider, o: LayoutOptions): LazyLayout {
  const chars: string[] = [];
  const sidx: number[] = [];
  spans.forEach((sp, si) => {
    for (const c of sp.text.replace(/\r/g, "").normalize("NFC")) { chars.push(c); sidx.push(si); }
  });
  const defStyle = spans[0]?.style ?? ({ font: "regular", size: 11, color: "#000000" } as Style);
  const lhMul = o.lineHeight ?? 1.3;
  if (!chars.length) {
    const rf = fp.pick(32, defStyle.font);
    const asc = (rf.ttf.lineAscent / rf.ttf.unitsPerEm) * defStyle.size, desc = (rf.ttf.lineDescent / rf.ttf.unitsPerEm) * defStyle.size;
    let given = false;
    const empty: Line = { tokens: [], width: 0, trailing: 0, ascent: asc, descent: desc, height: o.lineExact ?? (o.natural ? ((rf.ttf.lineAscent + rf.ttf.lineDescent) / rf.ttf.unitsPerEm) * defStyle.size * lhMul : defStyle.size * lhMul), rtl: !!o.rtl, last: true, natural: !!o.natural };
    return { next: () => { if (given) return null; given = true; return empty; }, get done() { return given; }, rtl: !!o.rtl };
  }
  const bd = resolveBidi(chars, o.rtl);
  const paraRtl = bd.paragraphLevel === 1;
  const scripts = scriptsOf(chars);
  const text = chars.join("");

  // --- unidades de corte (word segmenter de Unicode)
  const u16ToCp: number[] = [];
  chars.forEach((c, i) => { for (let k = 0; k < c.length; k++) u16ToCp.push(i); });
  u16ToCp.push(chars.length);
  const lang = spans.find((s) => s.style.lang)?.style.lang;
  let bounds: number[] = [0];
  try {
    const seg = new Intl.Segmenter(lang ?? undefined, { granularity: "word" });
    for (const s of seg.segment(text)) bounds.push(u16ToCp[s.index + s.segment.length]);
  } catch { bounds = [0, chars.length]; }
  bounds = [...new Set(bounds)].sort((a, b) => a - b);

  const units: Piece[][] = [];
  const pushUnit = (s: number, e: number): void => {
    let cur: Piece[] = [];
    const flushCur = (): void => { if (cur.length) units.push(cur); cur = []; };
    let a = s;
    const addWord = (x: number, y: number): void => {
      if (y <= x) return;
      cur.push({ s: x, e: y, kind: WS.test(chars.slice(x, y).join("")) ? "space" : "word" });
    };
    for (let i = s; i < e; i++) {
      if (chars[i] === "\n" || chars[i] === "\t") {
        addWord(a, i);
        flushCur();
        units.push([{ s: i, e: i + 1, kind: chars[i] === "\n" ? "break" : "tab" }]);
        a = i + 1;
      }
    }
    addWord(a, e);
    flushCur();
  };
  for (let b = 0; b + 1 < bounds.length; b++) {
    const s = bounds[b], e = bounds[b + 1];
    const first = chars[s], prevLast = units.length ? chars[bounds[b] - 1] : "";
    const isSp = WS.test(chars.slice(s, e).join("")) || chars[s] === "\n" || chars[s] === "\t";
    // reglas simples de "no empezar línea" / "no terminar línea"
    if (units.length && !isSp && ((NON_STARTER.test(first) && !OPEN_PUNCT_KEEP.test(first)) || (prevLast && OPENER.test(prevLast)))) {
      const lastU = units[units.length - 1];
      const lp = lastU[lastU.length - 1];
      if (lp.kind === "word") { lp.e = e; continue; }
    }
    pushUnit(s, e);
  }

  // --- tokens (cortando por estilo, nivel, escritura y fuente)
  const tokensOfPiece = (p: Piece): Token[] => {
    const st0 = spans[sidx[p.s]].style;
    if (p.kind === "break" || p.kind === "tab") {
      const rf = fp.pick(32, st0.font);
      return [{ glyphs: [], rf, style: st0, width: 0, level: bd.levels[p.s], kind: p.kind, text: chars[p.s], script: "latin" }];
    }
    const out: Token[] = [];
    let a = p.s;
    const fontOf = (i: number): ResolvedFont => {
      const st = spans[sidx[i]].style, sc = scripts[i];
      const fam = sc === "han" || sc === "kana" || sc === "hangul" ? st.familyEa ?? st.family : sc === "arabic" || sc === "hebrew" || sc === "devanagari" || sc === "bengali" || sc === "tamil" || sc === "thai" ? st.familyCs ?? st.family : st.family;
      return fp.pick(chars[i].codePointAt(0)!, st.font, st.lang, fam);
    };
    let curRf = fontOf(a);
    const sameFont = (x: ResolvedFont, y: ResolvedFont): boolean => x.ttf === y.ttf && x.fauxBold === y.fauxBold && x.fauxItalic === y.fauxItalic;
    const flush = (end: number): void => {
      if (end <= a) return;
      const st = spans[sidx[a]].style, level = bd.levels[a], rtl = level % 2 === 1;
      let cs = chars.slice(a, end);
      if (rtl) cs = cs.map((c) => { const m = mirrorChar(c); return m !== c && curRf.ttf.hasGlyph(m.codePointAt(0)!) ? m : c; });
      const script = scripts[a];
      const glyphs = shapeRun(curRf.ttf, cs, { script, rtl, lang: st.lang ? LANG_TAG[st.lang.split("-")[0]] : undefined });
      // los clústeres se expresan respecto al texto del párrafo
      for (const g of glyphs) g.cluster += a;
      const tokenText = chars.slice(a, end).join("");
      let layoutGlyphs = glyphs;
      let w = glyphs.reduce((sum, glyph) => sum + glyph.xAdv, 0);
      if (tokenText === "\uE000" || tokenText === "\uE001") {
        // Reserve the width of four tabular-looking digits before line breaking.
        // The actual value is painted after pagination, once the final page
        // index and total are known; the placeholder glyphs are never emitted.
        layoutGlyphs = shapeRun(curRf.ttf, Array.from("8888"), { script, rtl, lang: st.lang ? LANG_TAG[st.lang.split("-")[0]] : undefined });
        w = layoutGlyphs.reduce((sum, glyph) => sum + glyph.xAdv, 0);
      }
      out.push({ glyphs: layoutGlyphs, rf: curRf, style: st, width: (w * st.size) / curRf.ttf.unitsPerEm, level, kind: p.kind === "space" ? "space" : "word", text: tokenText, script });
      a = end;
    };
    for (let i = a + 1; i < p.e; i++) {
      const nf = fontOf(i);
      const inherit = /^[\p{M}\u200c\u200d]$/u.test(chars[i]); // marcas y uniones heredan la fuente anterior
      const fontChange = !inherit && !sameFont(nf, curRf);
      if (sidx[i] !== sidx[a] || bd.levels[i] !== bd.levels[a] || scripts[i] !== scripts[a] || fontChange) {
        flush(i);
        if (!inherit) curRf = nf;
      }
    }
    flush(p.e);
    return out;
  };

  const unitTokens: Token[][] = units.map((u) => u.flatMap(tokensOfPiece));

  // --- corte de líneas perezoso: una línea por llamada
  let ui = 0, lineCount = 0, finished = false;
  let cur: Token[] = [], curW = 0;
  const tab = o.tabSize ?? 36;
  const finish = (last: boolean): Line => {
    let t = cur.length;
    while (t > 0 && (cur[t - 1].kind === "space" || cur[t - 1].kind === "break")) t--;
    const visible = cur.slice(0, t), trail = cur.slice(t);
    for (const x of trail) x.hang = true;
    const lv = [...visible.map((x) => x.level), ...trail.map(() => bd.paragraphLevel)];
    const order = visualOrder(lv);
    const all = [...visible, ...trail];
    const tokens = order.map((i) => all[i]);
    const width = visible.reduce((a, x) => a + x.width, 0);
    const trailing = trail.reduce((a, x) => a + x.width, 0);
    let asc = 0, desc = 0, h = 0;
    for (const k of all.length ? all : [{ rf: fp.pick(32, defStyle.font), style: defStyle } as Token]) {
      const a = (k.rf.ttf.lineAscent / k.rf.ttf.unitsPerEm) * k.style.size, dd = (k.rf.ttf.lineDescent / k.rf.ttf.unitsPerEm) * k.style.size;
      asc = Math.max(asc, a);
      desc = Math.max(desc, dd);
      h = Math.max(h, o.natural ? (a + dd) * lhMul : k.style.size * lhMul);
    }
    if (o.lineExact) h = o.lineExact; else if (o.lineAtLeast) h = Math.max(h, o.lineAtLeast);
    cur = []; curW = 0; lineCount++;
    return { tokens, width, trailing, ascent: asc, descent: desc, height: h, rtl: paraRtl, last, natural: !!o.natural };
  };

  const splitLong = (tk: Token, room: number): Token[] => {
    // Una palabra larga solo puede cortarse entre grafemas completos:
    // nunca se separan marcas combinantes, selectores ni secuencias emoji ZWJ.
    let clusters: string[];
    try {
      clusters = Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(tk.text), (part) => part.segment);
    } catch {
      // Compatibilidad defensiva: al menos conservar puntos de código completos.
      clusters = Array.from(tk.text);
    }
    const parts: Token[] = [];
    let a = 0;
    while (a < clusters.length) {
      let b = a + 1, best = a + 1;
      for (; b <= clusters.length; b++) {
        const candidate = Array.from(clusters.slice(a, b).join(""));
        const sub = shapeRun(tk.rf.ttf, candidate, { script: tk.script, rtl: tk.level % 2 === 1 });
        const w = (sub.reduce((s, g) => s + g.xAdv, 0) * tk.style.size) / tk.rf.ttf.unitsPerEm;
        if (w > room && b > a + 1) break;
        best = b;
      }
      const piece = Array.from(clusters.slice(a, best).join(""));
      const glyphs = shapeRun(tk.rf.ttf, piece, { script: tk.script, rtl: tk.level % 2 === 1 });
      const w = (glyphs.reduce((s, g) => s + g.xAdv, 0) * tk.style.size) / tk.rf.ttf.unitsPerEm;
      parts.push({ ...tk, glyphs, width: w, text: clusters.slice(a, best).join("") });
      a = best;
      room = Math.max(room, 1e9); // las demás partes se ajustan en la línea siguiente
    }
    return parts;
  };

  const next = (width: number, origin = 0): Line | null => {
    if (finished) return null;
    cur = []; curW = 0;
    while (ui < unitTokens.length) {
      const ut = unitTokens[ui];
      if (ut.length === 1 && ut[0].kind === "break") { cur.push(ut[0]); ui++; return finish(false); }
      if (ut.length === 1 && ut[0].kind === "tab") {
        const tk = ut[0];
        const abs = origin + curW;
        const custom = (o.tabs ?? []).filter((t) => t.pos > abs + 0.01).sort((a, b) => a.pos - b.pos)[0];
        let wTab: number;
        if (custom) {
          // el contenido que sigue (hasta la próxima tabulación) se alinea según el tipo de tope
          let seg = 0;
          for (let k = ui + 1; k < unitTokens.length; k++) {
            const nu = unitTokens[k];
            if (nu.length === 1 && (nu[0].kind === "tab" || nu[0].kind === "break")) break;
            for (const x of nu) seg += x.width;
          }
          while (seg > 0 && false) seg = 0;
          wTab = custom.pos - abs - (custom.align === "right" || custom.align === "decimal" ? seg : custom.align === "center" ? seg / 2 : 0);
          tk.leader = custom.leader;
        } else {
          let stop = Math.ceil((abs + 0.01) / tab) * tab;
          if (lineCount === 0 && (o.firstLine ?? 0) < 0 && -(o.firstLine ?? 0) + (origin - origin) > curW + 0.01) stop = Math.min(stop, -(o.firstLine ?? 0));
          wTab = stop - abs;
        }
        tk.width = Math.max(0, Math.min(wTab, Math.max(width - curW, 0)));
        cur.push(tk); curW += tk.width; ui++; continue;
      }
      const words = ut.filter((x) => x.kind === "word");
      const wordW = words.reduce((a, x) => a + x.width, 0);
      const hasContent = cur.some((x) => x.kind === "word");
      if (words.length && hasContent && curW + wordW > width + 0.01) return finish(false);
      if (words.length && wordW > width + 0.01) {
        // palabra más larga que la línea: se parte y el resto queda para la línea siguiente
        const tk = words[0];
        const parts = splitLong(tk, Math.max(width - curW, 1));
        cur.push(parts[0]); curW += parts[0].width;
        if (parts.length > 1) {
          unitTokens[ui] = [...parts.slice(1), ...ut.filter((x) => x !== tk)];
          return finish(false);
        }
        for (const x of ut) if (x !== tk) { cur.push(x); curW += x.width; }
        ui++;
        continue;
      }
      for (const x of ut) if (x.kind === "word") { cur.push(x); curW += x.width; }
      for (const x of ut) if (x.kind === "space") { cur.push(x); curW += x.width; }
      ui++;
    }
    finished = true;
    return finish(true);
  };
  return { next, get done() { return finished; }, rtl: paraRtl };
}

export function layoutParagraph(spans: Span[], fp: FontProvider, o: LayoutOptions): Line[] {
  const L = prepareLayout(spans, fp, o);
  const lines: Line[] = [];
  while (!L.done) {
    const ln = L.next(o.width - (lines.length === 0 ? o.firstLine ?? 0 : 0));
    if (!ln) break;
    lines.push(ln);
  }
  return lines;
}
