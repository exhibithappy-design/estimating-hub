// Past jobs: the workbook's issued values are the totals everywhere; the Hub's recalculation is kept apart (Alex, Dec 30 2026).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { startEngine } from '../lib/mcp/engine';
import { parsePastFile, makePastRecord, pastPreview } from '../lib/past-jobs';
import type { V25Engine } from '../lib/v25';

type Doc = Record<string, any>;
const cents = (n: number) => Math.round(n * 100) / 100;
/** A sample version turned into a past job whose workbook issued other figures than the Hub works out. */
async function pastCase(shift: number) {
  const engine = (await startEngine('2026-12-29', {})) as unknown as V25Engine & { pastIssued(doc: Doc): Doc | null; makeW(p: Doc): Doc };
  const live = engine.makeW({ id: 'issued-test', client: 'Test', show: 'Test', city: 'Las Vegas, NV', w: 20, d: 20, showOpen: '2026-10-13', installStart: '2026-10-11', jobno: '1' }); live['gc'] = []; live['floor'] = { ...live['floor'], 'SQFT - Standard 32oz carpet': 400 };
  // The Hub's own math for a past job: the same workbook, marked as history, before any issued value is attached.
  const marked = engine.clone(live); marked['past'] = { revision: 5, filename: 'job R5.xlsx', pricedMonth: '2026-08', outcome: 'Archived' }; marked['idOv'] = marked['idOv'] || {};
  const before = engine.compute(engine.clone(marked)), names: Record<string, string> = { cp: 'Client Purchase', rental: 'Rental', graphics: 'Graphics', av: 'AV', floor: 'Flooring', furn: 'Furniture', freight: 'Transportation', id: 'I&D' };
  const sections: Record<string, number> = {}; for (const r of before['main']['rows']) { const k = names[r['gr']]; if (k) sections[k] = cents((sections[k] ?? 0) + r['disc']); }
  sections['Flooring'] = cents((sections['Flooring'] ?? 0) + shift);
  const subtotal = cents(Object.values(sections).reduce((a, b) => a + b, 0)), tax = cents(before['main']['tax'] + shift * 0.08375);
  const past = engine.clone(marked);
  past['issuedValues'] = { sections, subtotal, tax, investment: cents(subtotal + tax) };
  return { engine, live, past, before, sections, subtotal, tax };
}

describe('issued values govern a past job', () => {
  it('totals, sections, tax and margin are the issued ones; the recalculation and the difference sit apart', async () => {
    const { engine, past, before, subtotal, tax } = await pastCase(-120), R = engine.compute(engine.clone(past)), M = R['main'];
    expect(M['issued']).toBe(true); expect(M['notCaptured']).toBe(false);
    expect(cents(M['sub'])).toBe(subtotal); expect(cents(M['tax'])).toBe(tax); expect(cents(M['withTax'])).toBe(cents(subtotal + tax));
    expect(cents(M['rows'].filter((r: Doc) => r['gr'] === 'floor').reduce((a: number, r: Doc) => a + r['disc'], 0))).toBe(cents(before['floor']['price'] - 120));
    // Margin works from the issued price, not the recalculated one.
    expect(M['margin']).toBeCloseTo((subtotal - M['cost']) / subtotal, 10);
    expect(M['hub']['investment']).toBe(cents(before['main']['withTax'])); expect(M['hub']['diff']).toBe(cents(cents(before['main']['withTax']) - cents(subtotal + tax)));
    expect(M['hub']['sections'].find((s: Doc) => s['name'] === 'Flooring')['diff']).toBe(120);
  });
  it('a live project calculates exactly as before: the same workbook without the past mark ignores issued values', async () => {
    const { engine, live, past } = await pastCase(-120), copy = engine.clone(past); delete copy['past'];
    const R = engine.compute(copy), plain = engine.compute(engine.clone(live)), before = { main: plain['main'] };
    expect(R['main']['withTax']).toBe(before['main']['withTax']); expect(R['main']['sub']).toBe(before['main']['sub']); expect(R['main']['issued']).toBe(false); expect(R['main']['hub']).toBeNull(); expect(R['main']['notCaptured']).toBe(false);
    expect(engine.compute(engine.clone(live))['main']['withTax']).toBe(before['main']['withTax']);
  });
  it('never falls back silently: without issued values the job says so and shows the recalculation as such', async () => {
    const { engine, past, before } = await pastCase(-120); delete past['issuedValues'];
    const R = engine.compute(engine.clone(past)); expect(R['main']['notCaptured']).toBe(true); expect(R['main']['issued']).toBe(false);
    const out = engine.pastIssued(past)!;
    expect(out['issued_values_captured']).toBe(false); expect(out['issued']).toBeNull(); expect(out['note']).toContain("Issued values not captured, showing the Hub's recalculation");
    expect(out['hub_recalculation']['total_investment']).toBe(cents(before['main']['withTax']));
  });
  it("Claude's tools report the issued values, with hub_recalculation and the difference apart", async () => {
    const { engine, past, before, subtotal, tax, sections } = await pastCase(-120), out = engine.pastIssued(past)!;
    expect(out['issued_values_captured']).toBe(true);
    expect(out['issued']).toMatchObject({ subtotal, tax, total_investment: cents(subtotal + tax) });
    expect(out['issued']['by_section'].find((s: Doc) => s['section'] === 'Flooring')['price']).toBe(sections['Flooring']);
    expect(out['hub_recalculation']['total_investment']).toBe(cents(before['main']['withTax']));
    expect(out['hub_recalculation']['difference']).toBe(cents(cents(before['main']['withTax']) - cents(subtotal + tax))); expect(out['hub_recalculation']['matches_issued']).toBe(false);
    expect(engine.pastIssued({ ...past, past: undefined })).toBeNull();
  });
  it('the reprice preview starts from the issued total', async () => {
    const { engine, past, subtotal, tax } = await pastCase(-120);
    const card = (engine as unknown as { published(): Doc }).published();
    expect(pastPreview(past, card, 'today', engine).thenTotal).toBe(cents(subtotal + tax));
  });
});

describe('past job page labels', () => {
  const hub = () => { const store = new Map<string, string>(), node = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, appendChild() {}, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, insertAdjacentHTML() {} });
    const ctx = createContext({ console, setTimeout, clearTimeout, setInterval() { return 0; }, clearInterval() {}, navigator: { userAgent: '' }, location: { hash: '', href: '', search: '' }, matchMedia: () => ({ matches: false, addEventListener() {} }),
      localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
      document: { readyState: 'loading', addEventListener() {}, getElementById: node, querySelector: node, querySelectorAll: () => [], createElement: node, body: node(), documentElement: node() }, addEventListener() {}, removeEventListener() {} });
    (ctx as Record<string, unknown>)['window'] = ctx; runInContext(readFileSync('public/legacy/hub-app.js', 'utf8'), ctx); return (src: string) => runInContext(src, ctx); };
  it('a version is called Original, R1 or R5, never v6, and missing earlier revisions are named', () => {
    const run = hub();
    expect(run("pastRevLabel({vno:6,past:{revision:5}})")).toBe('R5'); expect(run("pastRevLabel({vno:1,past:{revision:0}})")).toBe('Original');
    run("WBK={a:{id:'a',vno:6,past:{revision:5}},b:{id:'b',vno:1,past:{revision:0}},c:{id:'c',vno:3,past:{revision:2}}}");
    expect(run("pastMissing({wbs:['a']})")).toBe("Original and R1 to R4 aren't in the Hub yet.");
    expect(run("pastMissing({wbs:['a','b']})")).toBe("R1 to R4 aren't in the Hub yet.");
    expect(run("pastMissing({wbs:['b','c']})")).toBe("R1 isn't in the Hub yet.");
    expect(run("pastMissing({wbs:['b']})")).toBe('');
  });
  it('Save changes is offered only when something really differs', () => {
    const run = hub();
    expect(run("pastDetailsChanged({ids:['p'],fields:{outcome:'Archived'},orig:{outcome:'Archived'},values:{outcome:'Archived'}}).length")).toBe(0);
    expect(run("pastDetailsChanged({ids:['p'],fields:{outcome:'Lost'},orig:{outcome:'Archived'},values:{outcome:'Lost'}}).join()")).toBe('outcome');
  });
  it('no drawn booth: without an upload the render is the neutral placeholder', () => {
    const svg = decodeURIComponent(hub()("boothSVG({job:{w:20,d:20},version:{phase:'C&C'}})"));
    expect(svg).toContain('Add a render'); expect(svg).toContain('stroke-dasharray'); expect(svg).not.toMatch(/SAMPLE|UPLOAD THE REAL ONE/);
  });
});

// Real workbooks stay private: point V25_FIXTURE_DIR at a folder that holds them.
const dir = process.env['V25_FIXTURE_DIR'];
const real = (start: string) => dir && existsSync(dir) ? readdirSync(dir).find(f => f.startsWith(start) && f.endsWith('.xlsx')) : undefined;
describe.skipIf(!real('11182'))('11182 R5: the $268.23 was two misread cells', () => {
  it('a $0 ticked AV service line adds no delivery fee, a typed 0 for carpet recycling is kept, and the job reads $113,767.72 to the cent', async () => {
    const engine = (await startEngine('2026-12-29', {})) as unknown as V25Engine & { pastIssued(doc: Doc): Doc | null }, name = real('11182')!;
    const file = parsePastFile(new Uint8Array(readFileSync(`${dir}/${name}`)), name, engine, '2026-12-29');
    const math = Object.fromEntries(file.report.hubMath.map(c => [c.category, c]));
    expect(math['AV']).toMatchObject({ workbook: 0, hub: 0 }); expect(math['Flooring']).toMatchObject({ workbook: 1633.4, hub: 1633.4 });
    expect(math['Investment']).toMatchObject({ workbook: 113767.72, hub: 113767.72, difference: 0 }); expect(file.report.status).toBe('Ready');
    const rec = makePastRecord(file, 'past-11182', 'past-11182-r5', 'Archived', 'Liz Tran', '', '', '2026-12-29'), out = engine.pastIssued(rec.workbook)!;
    expect(out['issued']['total_investment']).toBe(113767.72); expect(out['hub_recalculation']).toMatchObject({ total_investment: 113767.72, difference: 0, matches_issued: true });
  });
});
describe.skipIf(!real('10534_ISC_West_-_Pricing_Tool.xlsx'))('10534 original: a real difference keeps the issued total', () => {
  it('issued $258,745.08 stands; the recalculation is $4,392.96 higher and reported apart', async () => {
    const engine = (await startEngine('2026-12-29', {})) as unknown as V25Engine & { pastIssued(doc: Doc): Doc | null }, name = real('10534_ISC_West_-_Pricing_Tool.xlsx')!;
    const file = parsePastFile(new Uint8Array(readFileSync(`${dir}/${name}`)), name, engine, '2026-12-29'), rec = makePastRecord(file, 'p', 'w', 'Signed', '', '', '', '2026-12-29'), out = engine.pastIssued(rec.workbook)!;
    expect(out['issued']['total_investment']).toBe(258745.08); expect(out['issued']['subtotal']).toBe(250004.37);
    expect(out['hub_recalculation']['matches_issued']).toBe(false); expect(out['hub_recalculation']['total_investment']).toBe(263138.04);
    expect(engine.compute(engine.clone(rec.workbook))['main']['withTax']).toBe(258745.08);
  });
});
