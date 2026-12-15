// Rules that live in the prototype's own script (public/legacy/hub-app.js), run from the
// committed file so the test and the app can never disagree.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const source = readFileSync("public/legacy/hub-app.js", "utf8");

function lineStarting(start: string): string {
  const line = source.split("\n").find((l) => l.startsWith(start));
  if (!line) throw new Error(`Not in hub-app.js: ${start}`);
  return line;
}

function between(start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error(`Not in hub-app.js: ${start}`);
  return source.slice(from, to);
}

type Label = (key: string, markup: string) => string;
const pieces = [
  lineStarting("const esc = "),
  lineStarting("const unesc = "),
  between("const nmLabel = ", "const nm = "),
].join("\n");
const made = new Function(`${pieces}\nreturn { nmLabel, esc };`)() as {
  nmLabel: Label;
  esc: (s: string) => string;
};

const select = (picked: string) =>
  `<select class="in" data-k="nb.0.mats.2.mat" aria-label="nb.0.mats.2.mat" onchange="x">` +
  [
    ["", "Pick a material"],
    ['Black - 1/2" - 4x8 - Acrylic', 'Black - 1/2" - 4x8 - Acrylic  $337.68'],
    ["Plywood & Co", "Plywood & Co  $67.20"],
  ]
    .map(
      ([v, l]) =>
        `<option value="${made.esc(v ?? "")}" ${v === picked ? "selected" : ""}>${made.esc(l ?? "")}</option>`,
    )
    .join("") +
  `</select>`;

describe("a line's note label", () => {
  it("is only the picked option of a dropdown, never the whole list", () => {
    expect(made.nmLabel("o:nb.0.mats.2", select("Plywood & Co"))).toBe("Plywood & Co $67.20");
    expect(made.nmLabel("o:nb.0.mats.2", select('Black - 1/2" - 4x8 - Acrylic'))).toBe(
      'Black - 1/2" - 4x8 - Acrylic $337.68',
    );
  });

  it('is "Material line" and the row number when nothing is picked', () => {
    expect(made.nmLabel("o:nb.0.mats.2", select(""))).toBe("Material line 3");
    expect(made.nmLabel("o:cp.1.mats.0", select(""))).toBe("Material line 1");
  });

  it("is a text box's value, or its placeholder when empty", () => {
    const box = (value: string) =>
      `<input class="cell" data-k="nb.0.misc.0.desc" value="${made.esc(value)}" placeholder="Misc item" onchange="x">`;
    expect(made.nmLabel("o:nb.0.misc.0", box("Hardware & fasteners"))).toBe("Hardware & fasteners");
    expect(made.nmLabel("o:nb.0.misc.0", box("  "))).toBe("Misc item");
    expect(made.nmLabel("o:x", `<textarea placeholder="Describe it">Two\nlines</textarea>`)).toBe(
      "Two lines",
    );
  });

  it("is the text of anything else, as before", () => {
    expect(
      made.nmLabel("main:x", `<button class="linkbtn" onclick="go('av')">AV &amp; power</button>`),
    ).toBe("AV & power");
  });

  it("is trimmed and never longer than 80 characters", () => {
    const long = made.nmLabel("o:x", `<input value="${"wide board ".repeat(20)}" placeholder="x">`);
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith("…")).toBe(true);
    expect(made.nmLabel("o:x", "  Counter  ")).toBe("Counter");
  });
});

describe("the public capacity link", () => {
  it("is one permanent address with no code, and old links are sent on to it", () => {
    expect(source).toContain("const capUrl = src => `${capBase()}/capacity${src==='sample'?'?sample=true':''}`;");
    expect(source).toContain("location.replace('/capacity')");
    expect(source).not.toContain("#capacity-${");
    expect(source).not.toContain("capTok");
    expect(source).not.toContain(".token");
  });

  it("can never be remade: there is no Make a new link", () => {
    expect(source).not.toContain("Make a new link");
    expect(source).not.toContain("capreset");
  });

  it("shows client and show names from the start", () => {
    expect(lineStarting("const capCfg = ")).toContain("{on:true, names:true}");
  });

  it("has its switches on live data only, so practice settings never look like the page's", () => {
    expect(lineStarting("function capSet(")).toContain("if (DMODE!=='clean') return;");
  });
});

describe("Reset next to the Sample data switch", () => {
  const bar = lineStarting('    <div class="tright">');

  it("has no Clear, and shows nothing beside the switch on live data", () => {
    expect(source).not.toContain("'Clear'");
    expect(source).not.toContain("Clear everything on the clean slate");
    expect(source).not.toContain("Clean slate cleared");
    expect(bar).toContain("${on?`<button class=\"seedrst\"");
    expect(bar).toContain("</button>`:''}</span>");
  });

  it("is an icon with the tooltip, asks first, and only loads the stored set again", () => {
    expect(bar).toContain('title="Put the practice shows back the way they started"');
    const reset = lineStarting("function resetAll()");
    expect(reset).toContain("if (DMODE!=='sample') return;");
    expect(reset).toContain("title:'Put the practice shows back?'");
    expect(reset).toContain("<p>Changes you made in sample data will be lost.</p>");
    const go = lineStarting("function resetGo()");
    expect(go).toBe("function resetGo(){ clearTimeout(SAVE.t); location.reload(); }");
    expect(source).not.toContain("RESET_ARMED");
  });

  it("never stops this browser saving a data set", () => {
    const adapter = readFileSync("src/legacy/storage.ts", "utf8");
    expect(adapter).not.toContain("frozen");
  });
});

describe("sign-in", () => {
  it("has no Bypass login and no shared prototype password", () => {
    expect(source).not.toContain("authBypass");
    expect(source).not.toContain("Bypass login</button>");
    expect(source).not.toContain("AUTH_PASSWORD");
    expect(source).not.toContain('class="bynote"');
  });
});

describe("switching Sample data", () => {
  const fn=between("function setDataMode(mode)", "function flushSave()");
  const run=(initial: Record<string,unknown>, next:Record<string,unknown>, state:Record<string,unknown>)=>new Function('initial','next','state',`
    let DMODE='sample', PROJ=initial.PROJ, WBK=initial.WBK, NOTES=[], MARKS=null, ALT=next, W=WBK[state.wbId], S=state;
    const PC={clear(){}}; function flushSave(){} function scheduleSave(){} function toast(){} function seedNotes(){return []} function setHash(){throw new Error('Switch navigated')}
    ${fn}
    setDataMode('clean'); return {S,W,DMODE};
  `)(initial,next,state) as {S:Record<string,unknown>; W:unknown; DMODE:string};
  it("keeps the page, settings tab, queue view and workbook step",()=>{
    const state={page:'settings',stab:'notifications',qview:'calendar',layer:'home',wbId:null,projId:null};
    const result=run({PROJ:[],WBK:{}},{PROJ:[],WBK:{},NOTES:[],MARKS:null},state);
    expect(result.S['page']).toBe('settings');expect(result.S['stab']).toBe('notifications');expect(result.S['qview']).toBe('calendar');
  });
  it("keeps a missing workbook's location rather than sending it to Dashboard",()=>{
    const state={page:'projects',layer:'wb',wbId:'w33',projId:'p101',tab:'deal'};
    const result=run({PROJ:[{id:'p101'}],WBK:{w33:{id:'w33'}}},{PROJ:[],WBK:{},NOTES:[],MARKS:null},state);
    expect(result.W).toBeNull();expect(result.S['layer']).toBe('wb');expect(result.S['wbId']).toBe('w33');expect(result.S['tab']).toBe('deal');expect(result.S['projId']).toBe('p101');
  });
});
