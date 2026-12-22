// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = readFileSync('public/legacy/hub-app.js', 'utf8');
const summary = readFileSync('public/legacy/hub-summary.js', 'utf8');
const line = (prefix: string) => {
  const found = app.split('\n').find(x => x.startsWith(prefix));
  if (!found) throw new Error(`Missing ${prefix}`);
  return found;
};

describe('Workbook viewing controls', () => {
  for (const locked of [false, true]) {
    it(`navigates to Main while form lock is ${locked}`, () => {
      const markup = app.match(/<a[^>]*>Tax on Main<\/a>/)?.[0];
      if (!markup) throw new Error('Missing Tax on Main');
      document.body.innerHTML = `<fieldset ${locked ? 'disabled' : ''}>${markup}<input></fieldset>`;
      const link = document.querySelector('a')!;
      let target = '';
      new Function('event', 'go', link.getAttribute('onclick')!)({ preventDefault() {} }, (t: string) => { target = t; });
      expect(link.matches(':disabled')).toBe(false);
      expect(target).toBe('main');
      expect(document.querySelector('input')!.matches(':disabled')).toBe(locked);
    });
    it(`hides only empty rows while form lock is ${locked}`, () => {
      const state = { hideEmpty: false };
      const api = new Function('S', 'ico', `${line('const hideToggle = ')}\n${line('const usedRows = ')}\nreturn {hideToggle,usedRows};`)(state, () => '');
      document.body.innerHTML = `<fieldset ${locked ? 'disabled' : ''}>${api.hideToggle()}<input></fieldset>`;
      const link = document.querySelector('a')!;
      let renders = 0;
      new Function('event', 'S', 'render', link.getAttribute('onclick')!)({ preventDefault() {} }, state, () => { renders++; });
      expect(link.matches(':disabled')).toBe(false);
      expect(api.usedRows([{q:0},{q:2}])).toEqual([{q:2}]);
      expect(renders).toBe(1);
      expect(document.querySelector('input')!.matches(':disabled')).toBe(locked);
    });
  }
  for (const locked of [false, true]) {
    it(`flooring reset ${locked ? 'explains the lock without changing tax' : 'returns to the show city'}`, () => {
      const w = {floorTaxSet:true};
      let saved = 0, prompted = 0;
      const reset = new Function('W', 'lock', 'canReopen', 'lockNext', 'lockAsk', 'toast', 'commit', `${line('function resetFloorTax()')}\nreturn resetFloorTax;`)(w, () => locked, () => true, () => false, () => {prompted++;}, () => {}, () => {saved++;});
      reset();
      expect(w.floorTaxSet).toBe(locked);
      expect(saved).toBe(locked ? 0 : 1);
      expect(prompted).toBe(locked ? 1 : 0);
    });
  }
  it('explains a reference-only version without saving or resetting tax', () => {
    const w = {floorTaxSet:true};
    let message = '';
    const reset = new Function('W', 'lock', 'canReopen', 'lockNext', 'lockAsk', 'toast', 'commit', `${line('function resetFloorTax()')}\nreturn resetFloorTax;`)(w, () => true, () => false, () => false, () => {throw Error('Cannot reopen');}, (t: string) => {message=t;}, () => {throw Error('Cannot save');});
    reset();
    expect(w.floorTaxSet).toBe(true);
    expect(message).toContain('read only');
  });
  it('keeps the actions menu open and on screen after scroll', () => {
    document.body.innerHTML = '<div id="hdr"><button class="moreb"></button></div><div id="wbmenu"></div>';
    const btn = document.querySelector('button')!;
    btn.getBoundingClientRect = () => ({bottom:790,right:600} as DOMRect);
    const menu = document.getElementById('wbmenu')!;
    Object.defineProperties(menu, {offsetHeight:{value:200},offsetWidth:{value:300}});
    const state = {wbm:'hd'};
    const code = summary.slice(summary.indexOf('function wbMenuPosition()'), summary.indexOf("document.addEventListener('click'"));
    const listeners: Record<string, () => void> = {};
    new Function('document','window','S','innerWidth','innerHeight',code)(document,{addEventListener:(k: string, fn: () => void) => {listeners[k]=fn;}},state,1280,800);
    listeners['scroll']!();
    expect(state.wbm).toBe('hd');
    expect(document.getElementById('wbmenu')).toBe(menu);
    expect(menu.style.top).toBe('588px');
    expect(menu.style.left).toBe('300px');
  });
});

describe('Fast Lane compare link', () => {
  for (const locked of [false, true]) {
    it(`opens Compare against the Fast Lane ballpark while form lock is ${locked}`, () => {
      const markup = app.match(/<a[^>]*>compare<\/a>/)?.[0];
      if (!markup) throw new Error('Missing compare link');
      document.body.innerHTML = `<fieldset ${locked ? 'disabled' : ''}>${markup}<input></fieldset>`;
      const link = document.querySelector('a')!;
      const state: { cmpWith: string | null } = { cmpWith: null };
      let target = '';
      new Function('event', 'S', 'go', link.getAttribute('onclick')!)({ preventDefault() {} }, state, (t: string) => { target = t; });
      expect(link.matches(':disabled')).toBe(false);
      expect(state.cmpWith).toBe('fl');
      expect(target).toBe('compare');
      expect(document.querySelector('input')!.matches(':disabled')).toBe(locked);
    });
  }
  it('leaves the Compare step, which holds no prices to edit, unlocked on issued versions', () => {
    const keep = line('  const keepOpen = ');
    expect(new Function('T', `${keep}\nreturn keepOpen;`)(['compare'])).toBe(true);
    expect(new Function('T', `${keep}\nreturn keepOpen;`)(['main'])).toBe(false);
  });
});
