import {buildPastSummary} from './past-summary';
// One historical import/reprice model shared by browser and MCP. Pricing stays in the Hub engine.
import { parseV25, reconcileV25, V25_BLOCKED, V25_FUTURE_SHOW, v25IsFutureShow, type V25Engine, type V25Parsed } from './v25';
export { V25_FUTURE_SHOW };
export type PastDoc = Record<string, any>;
export type Outcome = ''|'Signed'|'Lost'|'Archived';
export const FORMULA_ERROR = 'Workbook formula error: entered ST and OT day charges ($2,400 and $2,880) were left out of the onsite subtotal. Issued $4,392.96 below the Hub\'s math. Corrected in R1.';
export const roundMoney=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
// Cents the way Excel shows them: 15 significant digits, then half up (37,396.515 is $37,396.52).
export const excelCents=(n:number)=>Math.round(Number((n*100).toPrecision(15)))/100;
export const SIGNED_NOT_RECORDED='Signed date not recorded';
export const SECTIONS=['Rental','Client Purchase','Graphics','AV','Flooring','Furniture','Transportation','I&D'] as const;
export const PAST_RATES_REVIEW='rates-to-review';
export function pastMissingDetails(d:PastDoc,month=''){return [!String(d['jobNumber']||'').trim()?'jobNumber':'',!String(d['client']||'').trim()?'client':'',!(Number(d['width'])>0&&Number(d['depth'])>0)?'size':'',!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||String(d['pricedMonth']||''))?'pricedMonth':''].filter(Boolean);}
export const pastRole=(role:string)=>role==='Admin'||role==='Estimator';
export function issuedV25(p:V25Parsed,engine:V25Engine,today?:string) {
  const w=engine.clone(p.workbook), card=engine.clone(p.card);
  const math=reconcileV25(p,engine);
  const onsite=p.lines.find(l=>l.path==='labor.onsiteSubtotal'), odc=p.lines.find(l=>l.path==='misc.odc');
  // Exact issued values are attached to their source lines, never to a balancing category.
  // Each proposal section, the subtotal, tax and total investment stand as the Proposal PDF tab issued them.
  const t=p.targets,sections:Record<string,number>={};for(const k of SECTIONS)if(Number.isFinite(t[k]))sections[k]=excelCents(t[k]!);
  w['issuedValues']={...(onsite?.workbook!=null?{onsite:roundMoney(onsite.workbook)}:{}),...(odc?.workbook!=null?{odc:roundMoney(odc.workbook)}:{}),sections,subtotal:excelCents(t['Subtotal']??0),discounts:excelCents(t['Discounts']??0),tax:excelCents(t['Tax']??0),investment:excelCents(t['Investment']??0)};
  const onsiteDiff=math.lineDifferences.find(l=>l['path']==='labor.onsiteSubtotal');
  const formulaFlag=onsiteDiff ? (p.details['jobNumber']==='10534'&&p.revision===0?FORMULA_ERROR:`Workbook formula error: onsite subtotal as issued differs from the entered day charges by $${onsiteDiff['difference']}. Repricing uses the Hub's math.`):'';
  w['past']={revision:p.revision,filename:p.filename,pricedMonth:p.details['pricedMonth'],pricedDate:p.details['pricedDate']||'',signedDate:'',formulaFlag,outcome:'',ratesToReview:Math.abs(math.categories.find(c=>c.category==='Investment')?.difference||0)/(p.targets['Investment']||1)>0.05};
  // Raw cells remain in the private source XLSX; keep commercial rows and source line evidence on the version.
  delete card['referenceSheets']; w['frozenCard']=card; w['rcv']=card['name'];
  w['v25Source']={filename:p.filename,revision:p.revision,details:p.details,lines:p.lines};
  const report=reconcileV25({...p,workbook:w,card},engine);
  const futureShow=v25IsFutureShow(String(p.details['showOpen']||''),today);
  // Whether the file read properly is judged on the Hub's own math, before any issued value is attached.
  return {workbook:w,card,report:{...report,hubMath:math.categories,formulaFlag,blocked:math.blocked,futureShow,futureNotice:futureShow?V25_FUTURE_SHOW:'',status:math.status}};
}
/** The total row of a review: as issued, or the Hub's own math when the file did not read properly, so the reason and the numbers agree. */
export function pastTotals(report:ReturnType<typeof issuedV25>['report']){const pick=(list:{category:string;workbook:number;hub:number;difference:number}[])=>list.find(c=>c.category==='Investment');const t=pick(report.hubMath);return {workbookTotal:t?.workbook,hubTotal:t?.hub,difference:t?.difference};}
export function parsePastFile(bytes:Uint8Array,filename:string,engine:V25Engine,today?:string) {
  const parsed=parseV25(bytes,filename,engine);const issued=issuedV25(parsed,engine,today);
  return {parsed,...issued,engine};
}
export function historicalProject(p:V25Parsed,id:string,estimator='',month=''):PastDoc {
  const d=p.details; const date=month?month+'-01':d['pricedDate'];
  return {id,client:d['client'],show:d['show'],city:d['city']==='Las Vegas'?'Las Vegas, NV':d['city'],venue:d['venue'],w:d['width'],d:d['depth'],jobno:d['jobNumber'],est:estimator||'Estimator not recorded',brandRep:d['brandRep'],rep:d['brandRep'],showOpen:p.workbook['job']['showOpen']||date,installStart:p.workbook['job']['installStart']||date,due:date,status:'archived',statusNote:'Past job imported from V2.5',outcome:'',wbs:[],signed:null,past:{pricedMonth:month||d['pricedMonth']},p2e:{status:'done',date},bigIdea:{kind:'workbook'},ra:2};
}
export function makePastRecord(file:ReturnType<typeof parsePastFile>,id:string,wid:string,outcome:Outcome='',estimator='',month='',signedDate='',today?:string) {
  if(file.report.blocked)throw new Error(`${V25_BLOCKED}. ${file.report.blocked}`);
  if(!['','Signed','Lost','Archived'].includes(outcome))throw new Error('Invalid past job outcome.');
  if((file.report.futureShow||v25IsFutureShow(String(file.parsed.details['showOpen']||''),today))&&outcome==='Signed')throw new Error(`${V25_FUTURE_SHOW} Future shows can only be imported as Lost or Archived, never Signed.`);
  if(pastMissingDetails(file.parsed.details,month).length)throw new Error('Add job number, client, booth size and priced month.');
  if(!/^\d{4}-\d{2}$/.test(month||file.parsed.details['pricedMonth']))throw new Error('Pick the priced month and year.');
  if(signedDate&&!/^\d{4}-\d{2}-\d{2}$/.test(signedDate))throw new Error('Enter the signed date as a full date, or leave it empty.');
  const p=historicalProject(file.parsed,id,estimator,month),w=structuredClone(file.workbook);
  p['wbs']=[wid];p['outcome']=outcome.toLowerCase(); w['id']=wid;w['pid']=id;
  const pricedMonth=month||file.parsed.details['pricedMonth'],pricedDate=String(file.parsed.details['pricedDate']||'');
  // Date Created is the priced date only. A signed date is the one a person entered or the workbook records, never a guess.
  const signed=outcome==='Signed'?(signedDate||String(file.parsed.details['signedDate']||'')):'';
  Object.assign(w['past'],{outcome,pricedMonth,pricedDate:pricedDate.startsWith(pricedMonth)?pricedDate:'',signedDate:signed});
  w['version']['status']='Issued';delete w['signedAt'];if(signed)w['signedAt']=signed;if(outcome==='Signed')p['signed']={wid,date:signed||null};
  w['importDifferences']=[...(file.report.formulaFlag?[{key:'formula',reason:file.report.formulaFlag,reviewed:false}]:[]),...file.report.unmapped.map((x,i)=>({...x,key:'unmapped-'+i,reviewed:false})),...file.report.lineDifferences.map((x,i)=>({...x,key:'line-'+i,reason:`${x['name']}: issued ${x['workbook']}, Hub ${x['hub']}`,reviewed:false}))];
  w['importNotes']=structuredClone(file.report.notes);w['pastSummary']=buildPastSummary(w,file.engine);
  return {project:p,workbook:w};
}
export function repriceWorkbook(source:PastDoc,card:PastDoc,version:string,engine:V25Engine) {
  if(source['past']?.['ratesToReview'])throw new Error('Clear Rates to review on the past job before repricing.');
  const w=engine.clone(source);delete w['past'];delete w['frozenCard'];delete w['issuedValues'];delete w['priced'];delete w['signedAt'];delete w['issuedAt'];delete w['importDifferences'];
  w['rcv']=version;w['version']={phase:'C&C',round:1,status:'Draft'};
  for(const row of w['items']||[]) {
    const flags=row['rateSource']||{};
    if(!(flags['manualCost']||flags['manualTotal']))delete row['uc'];
    if(!(flags['manualRetail']||flags['manualTotal']))delete row['ur'];
    // Install hours from the current catalog unless the workbook explicitly entered them.
    if(!row['manualHours'])delete row['uh'];
  }
  const flags=w['sourceRateFlags']||{};
  if(!flags['idST'])delete w['idOv']['st'];if(!flags['idOT'])delete w['idOv']['ot'];
  return w;
}
const categories=(r:PastDoc)=>{
  const map:Record<string,string>={cp:'Client Purchase',rental:'Rental',graphics:'Graphics',av:'AV',floor:'Flooring',furn:'Furniture',freight:'Transportation',id:'I&D'};
  const sums:Record<string,number>={};for(const row of r['main']['rows']){const k=map[row['gr']]||row['n'];sums[k]=(sums[k]||0)+row['disc'];}sums['GC']=r['gc']['total'];return sums;
};
export function priceLines(r:PastDoc) {
  const out:PastDoc[]=[];
  for(const [category,group,field] of [['Rental','items','lines'],['Rental','nb','rows'],['Rental','labor','roles'],['Rental','labor','onsite'],['Rental','misc','rows'],['Client Purchase','cp','rows'],['Client Purchase','cp','lab'],['Graphics','gfx','bySub'],['Graphics','gfx','hang'],['Graphics','gfx','fees'],['AV','av','rows'],['Flooring','floor','rows'],['Furniture','furn','rows'],['Transportation','freight','lvRows'],['Transportation','freight','outRows'],['Graphics','logos','groups'],['GC','gc','rows']] as const) {
    for(const [i,row] of (r[group]?.[field]||[]).entries()){if(row.hdr)continue;const name=row.sku||row.n||row.name||row.desc||row.role||row.item||row.cat||row.svc||`${group} ${i+1}`;const qty=row.qty??row.q??row.h??row.sqft??1;const total=row.price??row.total??0;if(qty||total)out.push({key:`${group}.${field}:${name}:${i}`,category,name,quantity:qty,rate:qty?total/qty:0,total});}
  }
  out.push({key:'odc',category:'Rental',name:'Rental ODC',quantity:1,rate:r['misc']['odcP'],total:r['misc']['odcP']});
  out.push({key:'id',category:'I&D',name:'I&D schedule',quantity:r['id']['ph'],rate:r['id']['ph']?r['id']['price']/r['id']['ph']:0,total:r['id']['price']});
  return out;
}
export function pastPreview(source:PastDoc,card:PastDoc,version:string,engine:V25Engine) {
  const nowWorkbook=repriceWorkbook(source,card,version,engine),then=engine.compute(engine.clone(source)),now=engine.compute(nowWorkbook,card);
  const a=categories(then),b=categories(now),thenTotal=roundMoney(then['main']['withTax']+then['gc']['total']),nowTotal=roundMoney(now['main']['withTax']+now['gc']['total']);
  const oldLines=priceLines(then).filter(l=>l['key']!=='id'),newLines=priceLines(now).filter(l=>l['key']!=='id');
  const dayLines=(w:PastDoc,rc:PastDoc,list:PastDoc[])=>{for(const [i,day] of (w['idd']['days']||[]).entries()){const one=engine.clone(w);one['idd']['days']=[day];one['idd']['genie']=i===0?w['idd']['genie']:0;const priced=engine.compute(one,rc);const quantity=day['stP']*day['stH']+day['otP']*day['otH'];list.push({key:'id-day-'+i,category:'I&D',name:day['kind']+' '+day['date'],quantity,rate:quantity?priced['id']['price']/quantity:0,total:priced['id']['price']});}};dayLines(source,then['RC'],oldLines);dayLines(nowWorkbook,card,newLines);
  if(source['past']&&source['issuedValues']?.['onsite']!=null){oldLines.splice(0,oldLines.length,...oldLines.filter(l=>!l['key'].startsWith('labor.onsite:')));oldLines.push({key:'onsite-issued',category:'Rental',name:'Onsite subtotal as issued',quantity:1,rate:source['issuedValues']['onsite'],total:source['issuedValues']['onsite']});newLines.push({key:'onsite-issued',category:'Rental',name:'Onsite subtotal corrected',quantity:1,rate:now['labor']['onsite'].reduce((s:number,x:PastDoc)=>s+x['price'],0),total:now['labor']['onsite'].reduce((s:number,x:PastDoc)=>s+x['price'],0)});}
  const lines=oldLines.map(l=>{const n=newLines.find(x=>x['key']===l['key']);return {...l,thenRate:roundMoney(l['rate']),nowRate:roundMoney(n?.['rate']||0),thenTotal:roundMoney(l['total']),nowTotal:roundMoney(n?.['total']||0),difference:roundMoney((n?.['total']||0)-l['total'])};});
  const inventory=new Map((card['inventory']||[]).map((x:PastDoc)=>[String(x['sku']).toLowerCase(),x]));
  const noLonger:PastDoc[]=[],needsPrice:PastDoc[]=[],handEntered:PastDoc[]=[];
  for(const row of source['items']||[]){if(row['hdr']||!row['qty'])continue;const item=inventory.get(String(row['sku']).toLowerCase()) as PastDoc|undefined;if(!item||item['gone'])noLonger.push({sku:row['sku'],quantity:row['qty']});if(!item||!item['retail'])needsPrice.push({sku:row['sku'],quantity:row['qty']});const flags=row['rateSource']||{};if(flags['manualRetail']||flags['manualCost']||flags['manualTotal'])handEntered.push({name:row['sku'],quantity:row['qty'],cost:row['uc'],rate:row['ur']});}
  for(const name of ['avCx','floorCx','miscCustom','rand','furn'])for(const row of source[name]||[]){if(row['qty']||row['cost'])handEntered.push({name:row['desc']||name,quantity:row['qty'],cost:row['cost'],markup:row['mu']});}
  return {thenTotal,nowTotal,difference:roundMoney(nowTotal-thenTotal),percent:thenTotal?roundMoney((nowTotal/thenTotal-1)*100):0,thenCard:source['rcv'],nowCard:version,categories:[...new Set([...Object.keys(a),...Object.keys(b)])].map(category=>({category,then:roundMoney(a[category]||0),now:roundMoney(b[category]||0),difference:roundMoney((b[category]||0)-(a[category]||0))})).sort((x,y)=>Math.abs(y.difference)-Math.abs(x.difference)),lines,noLonger,needsPrice,handEntered,workbook:nowWorkbook};
}
/** New-work carry only; repricing keeps the historical deal's parameters. */
export function pastStartCarry(source:PastDoc) {
  const lowered=Object.keys(source['lowmu']||{}).filter(k=>source['lowmu'][k]).map(category=>({category,value:source['muVal']?.[category]}));
  const hanging=(source['hanging']||[]).flatMap((original:PastDoc)=>{
    const row=structuredClone(original),l=Number(row['l'])||0,w=Number(row['w'])||0,h=Number(row['hgt'])||0;
    const area=row['sides']===4?2*(l+w)*h:(l+w)*h,typed=Number(row['sourceSqft']);
    delete row['sourceSqft'];
    if(!Number.isFinite(typed)||typed<=0)return [row];
    const count=area>0?typed/area:0;
    if(count>=1&&Math.abs(count-Math.round(count))<1e-8)return Array.from({length:Math.round(count)},()=>structuredClone(row));
    row['signReview']={typed,area};
    if(area<=0)row['typedSqft']=typed;
    return [row];
  });
  const needsPrice=(source['items']||[]).filter((r:PastDoc)=>Number(r['uc'])>0&&!(Number(r['ur'])>0)).map((r:PastDoc)=>({name:r['sku'],cost:Number(r['uc'])*Number(r['qty']||1)}));return {hanging,lowered,needsPrice};
}
export function derivedProject(source:PastDoc,old:PastDoc,details:PastDoc,card:PastDoc,version:string,engine:V25Engine,id:string,wid:string,today:string) {
  for(const k of ['jobno','show','showOpen','installStart','est'])if(!details[k])throw new Error('Enter the new job number, show, dates and estimator.');
  details={...details,w:details['w']??old['w']??source['job']?.['w'],d:details['d']??old['d']??source['job']?.['d']};
  const p:PastDoc={...historicalProject({details:old,workbook:source} as V25Parsed,id),...details,id,status:'active',outcome:null,signed:null,wbs:[wid],p2e:{status:'done',date:today},basedOn:{project:old['id'],workbook:source['id'],jobno:old['jobno'],pricedMonth:source['past']?.['pricedMonth']||source['created']?.slice(0,7)}};delete (p as PastDoc)['past'];
  const w=repriceWorkbook(source,card,version,engine),carry=pastStartCarry(source);w['hanging']=carry.hanging;w['pastPriceChecks']=(w['items']||[]).filter((r:PastDoc)=>Number(r['uc'])>0&&!(Number(r['ur'])>0)).map((r:PastDoc)=>({sku:r['sku'],cost:r['uc'],quantity:r['qty']}));w['lowmu']={};w['muVal']={};delete w['v25Source'];delete w['pastSummary'];delete w['_summary'];Object.assign(w,{id:wid,pid:id,vno:1,created:today,basedOn:p['basedOn'],meetings:[],deck:'',reviewed:{}});Object.assign(w['job'],{client:p['client'],show:p['show'],showOpen:p['showOpen'],installStart:p['installStart'],city:p['city'],venue:p['venue'],w:p['w'],d:p['d'],jobno:p['jobno']});return {project:p,workbook:w};
}
