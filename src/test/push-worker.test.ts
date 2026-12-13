// @vitest-environment node
import {readFileSync} from 'node:fs';
import {describe,expect,it,vi} from 'vitest';
const source=readFileSync('public/push-worker.js','utf8');
function worker(){const handlers:Record<string,(event:any)=>void>={};const show=vi.fn(async()=>undefined),open=vi.fn(async()=>undefined),navigate=vi.fn(async()=>undefined),focus=vi.fn(async()=>undefined);
 const self={location:{origin:'https://estimating.exhibithappy.com'},registration:{showNotification:show},clients:{matchAll:async()=>[{url:'https://estimating.exhibithappy.com/',navigate,focus}],openWindow:open},addEventListener:(type:string,handler:any)=>{handlers[type]=handler;}};
 new Function('self',source)(self);return {handlers,show,open,navigate,focus};}
describe('messaging worker',()=>{
 it('shows Chip and focuses the exact Deal step without exposing auth',async()=>{const w=worker();let work=Promise.resolve();w.handlers['push']!({data:{json:()=>({title:'Needs your approval',body:'CES · Sony',url:'/#wb-w33-deal',tag:'event'})},waitUntil:(p:Promise<void>)=>{work=p;}});await work;expect(w.show).toHaveBeenCalledWith('Needs your approval',expect.objectContaining({icon:'/icons/chip-192.png?v=sized-chip-1',data:{url:'/#wb-w33-deal'}}));w.handlers['notificationclick']!({notification:{close(){},data:{url:'/#wb-w33-deal'}},waitUntil:(p:Promise<void>)=>{work=p;}});await work;expect(w.navigate).toHaveBeenCalledWith('https://estimating.exhibithappy.com/#wb-w33-deal');expect(w.focus).toHaveBeenCalledTimes(1);expect(w.open).not.toHaveBeenCalled();});
 it('never opens an outside link from a payload',async()=>{const w=worker();let work=Promise.resolve();w.handlers['notificationclick']!({notification:{close(){},data:{url:'https://evil.test/'}},waitUntil:(p:Promise<void>)=>{work=p;}});await work;expect(w.navigate).toHaveBeenCalledWith('https://estimating.exhibithappy.com/#settings-notifications');});
});
