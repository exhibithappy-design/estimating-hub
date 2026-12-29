// Explicitly enabled read/dry-run checks only. No live project or workbook writes.
import { readFileSync, writeFileSync } from 'node:fs';
import {it,expect} from 'vitest';
import type {ToolContext} from '@lovable.dev/mcp-js';
import {openHub} from '../lib/mcp/hub';
import { runPastImport,runPastList,runPastPreview,runPastStart } from '../lib/mcp/past';
it.skipIf(!process.env['PAST_MCP_CHECK'])('all four MCP paths run as Liz, preview only, and replay arguments are checked',async()=>{
 const session=JSON.parse(readFileSync('/root/.cache/lovable-auth/session.json','utf8'));
 const ctx={isAuthenticated:()=>true,getUserId:()=>session.user_id,getToken:()=>session.access_token} as unknown as ToolContext;
 const files=['10534_ISC_West_-_Pricing_Tool.xlsx','10534_ISC_West_-_Pricing_Tool_-_R1.xlsx'].map(filename=>({filename,base64:readFileSync('/mnt/user-uploads/project/'+filename).toString('base64'),outcome:'Signed' as const}));
 const read=(r:Awaited<ReturnType<typeof runPastImport>>)=>{expect('isError' in r?r.isError:false).not.toBe(true);return JSON.parse(r.content[0]!.text);};
 const imported=read(await runPastImport(ctx,files));expect(imported.rows.map((r:{status:string})=>r.status)).toEqual(['Already in the Hub','Already in the Hub']);
 const hub=await openHub(ctx);expect(JSON.stringify(hub.engine.queue({}))).not.toContain('past-10534');expect(JSON.stringify(hub.engine.capacity())).not.toContain('past-10534');
 const listed=read(await runPastList(ctx,'Salto Systems','10534'));expect(listed.past_jobs).toHaveLength(1);
 const preview=read(await runPastPreview(ctx,'past-10534-r1'));expect(preview.thenTotal).toBe(281110.17);
 const start=read(await runPastStart(ctx,'past-10534-r1',{jobno:'Reprice test, ignore',show:'Reprice test, ignore',client:'Salto Systems',city:'Las Vegas, NV',w:30,d:50,showOpen:'2027-04-01',installStart:'2027-03-28',due:'2027-03-01',est:'Liz Tran'}));expect(start.dry_run).toBe(true);expect(start.copied_lines.version.status).toBe('Draft');
 // Alex, Dec 29: issued subtotals and totals to the cent, no Deal check, no signed date taken from Date Created.
 const sums=[];for(const [id,sub,total] of [['past-10534-r0',250004.37,258745.08],['past-10534-r1',271802.97,281110.17]] as const){const s=hub.engine.summary({workbook:id}) as any,f=JSON.stringify(hub.engine.flags({workbook:id}));
  expect(s.totals.price).toBe(sub);expect(s.totals.price_with_tax).toBe(total);expect(s.deal.manager_ok_needed).toBe(false);expect(s.deal.status).toBe('Past job, priced January 2026. No Deal check.');expect(s.signed).toBeNull();expect(s.signed_date).toBe('Signed date not recorded');expect(s.priced).toBe('2026-01-15');
  // The Deal block's list price is named so it cannot be read as the quoted total (Alex, Dec 29).
  expect(s.deal.workbook_price).toBeUndefined();expect(s.deal.list_price_before_discounts-s.deal.discount).toBeCloseTo(sub,2);if(id==='past-10534-r1'){expect(s.deal.list_price_before_discounts).toBe(304922.71);expect(s.deal.discount).toBe(33119.74);}
  for(const bad of ['Below the lowest price','manager approval','Below margin floor'])expect(JSON.stringify(s)+f).not.toContain(bad);
  sums.push({id,version:s.version_no,status:s.status,priced:s.priced,signed_date:s.signed_date,price:s.totals.price,tax:s.totals.tax,price_with_tax:s.totals.price_with_tax,discount:s.totals.discount,deal:s.deal,sections:s.proposal_sections.map((x:any)=>[x.section,x.price])});}
 writeFileSync('/tmp/past-summary.json',JSON.stringify(sums,null,1));
 writeFileSync('/tmp/past-mcp-result.json',JSON.stringify({importPreview:imported.preview_id,startPreview:start.preview_id,nowTotal:preview.nowTotal,passed:true}));
},60000);
