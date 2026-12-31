// Read-only V2.5 importer. Proposal/category totals are evidence, never price overrides.
// Explicitly hand-entered line totals are retained as line-only overrides, with original cells.
// Pass the engine in: browser/MCP can share this parser without a second pricing engine.
import * as XLSX from 'xlsx';
import { todayIn } from '../legacy/today';

type Doc = Record<string, any>;
export interface V25Issue { sheet: string; cell: string; line: string; reason: string; affectsPrice?: boolean }
export interface V25Line { sheet: string; cell: string; name: string; workbook: number | null; path: string; index: number }
export interface V25Parsed {
  filename: string; revision: number; version: number; details: Doc; source: Record<string, Doc>;
  card: Doc; workbook: Doc; targets: Record<string, number>; issues: V25Issue[]; lines: V25Line[];
  /** False when the Proposal PDF tab has no Total investment line at all. */
  totalFound: boolean;
}
export interface V25Engine { makeW(p: Doc, o?: Doc): Doc; clone<T>(v:T):T; compute(w:unknown,rc?:unknown):Doc; RC0:Doc; GFX_CUSTOM?:string }
const n = (v: unknown): number => typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'boolean' ? +v : 0;
const text = (v: unknown): string => v == null ? '' : String(v).trim();
export const v25Detail = (v: unknown): string => { const t=text(v);return /^(?:PO#\s*12345|12345|CLIENT NAME|SHOW NAME|y'\s*x\s*y'|name|email@email)$/i.test(t)?'':t; };
const key = (v: unknown): string => text(v).toLowerCase().replace(/[^a-z0-9]/g,'');
// Cents the way Excel shows them: 15 significant digits, then half up.
const cents = (v: number): number => Math.round(Number((v*100).toPrecision(15)))/100;
export const V25_BLOCKED = "Couldn't read this workbook";
export const V25_FUTURE_SHOW = "Show hasn't happened yet. This looks like a current estimate.";
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const validIso = (y: number, m: number, d: number): string => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
    ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
};
/** Resolve show opening date from Show Start Date, falling back to Show Date text (e.g. "March 25 - 27, 2026"). */
export function v25ShowDate(startDate: unknown, showDateText?: unknown): string {
  const direct = v25Date(startDate);
  if (direct) return direct;
  const raw = text(showDateText);
  if (!raw) return '';
  const iso = v25Date(raw);
  if (iso) return iso;
  const mFirst = raw.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(20\d{2}|19\d{2}))?\b/i);
  if (mFirst) {
    const m = MONTHS[mFirst[1]!.slice(0, 3).toLowerCase()] ?? 0, d = +mFirst[2]!;
    const y = +(mFirst[3] || raw.match(/\b(20\d{2}|19\d{2})\b/)?.[1] || 0);
    if (y) return validIso(y, m, d);
  }
  const dFirst = raw.match(/\b(\d{1,2})(?:st|nd|rd|th)?(?:\s*[-–—]\s*\d{1,2}(?:st|nd|rd|th)?)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?,?\s*(20\d{2}|19\d{2})\b/i);
  if (dFirst) {
    const d = +dFirst[1]!, m = MONTHS[dFirst[2]!.slice(0, 3).toLowerCase()] ?? 0, y = +dFirst[3]!;
    return validIso(y, m, d);
  }
  const numD = raw.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](20\d{2}|19\d{2}))?\b/);
  if (numD) {
    const m = +numD[1]!, d = +numD[2]!, y = +(numD[3] || raw.match(/\b(20\d{2}|19\d{2})\b/)?.[1] || 0);
    if (y) return validIso(y, m, d);
  }
  return '';
}
export function v25IsFutureShow(showOpen: string, today: string = todayIn(new Date())): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(showOpen) && /^\d{4}-\d{2}-\d{2}$/.test(today) && showOpen > today;
}
/** Schedule labels retain their time/note separately; infer only the date, near the show's opening day. */
export function v25ScheduleDate(label: string, showOpen: string): string {
  const direct = v25Date(label);
  if (direct) return direct;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(showOpen)) return '';
  const named = label.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
  const numeric = label.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  const month = named ? MONTHS[named[1]!.slice(0, 3).toLowerCase()] ?? 0 : +(numeric?.[1] ?? 0);
  const day = +(named?.[2] ?? numeric?.[2] ?? 0);
  const showMonth = +showOpen.slice(5, 7);
  let year = +showOpen.slice(0, 4);
  // December install before a January show, or January dismantle after a December show.
  if (month - showMonth > 6) year--;
  else if (showMonth - month > 6) year++;
  return validIso(year, month, day);
}
/** Only an absent issued total blocks a readable workbook; variance is a review tag. */
export function v25Blocked(workbookTotal: number, hubTotal: number, totalFound = true): string {
  if (!totalFound) return 'No Total investment line was found on the Proposal PDF tab.';
  if (!(workbookTotal > 0)) return 'Not a finished V2.5 workbook: its Proposal PDF tab shows no total investment.';
  void hubTotal;
  return '';
}
export function v25Revision(filename: string): number {
  return +(filename.replace(/\.xlsx$/i,'').match(/(?:^|[\s_-])R(\d+)(?=$|[\s_-])/i)?.[1] ?? 0);
}
export function v25Date(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0,10);
  if (typeof v === 'number') { const d=XLSX.SSF.parse_date_code(v); if(d) return `${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`; }
  return /^\d{4}-\d{2}-\d{2}$/.test(text(v)) ? text(v) : '';
}
export function v25Groups(files: { filename:string; jobNumber:string; fileDate?:number }[]) {
  const groups=new Map<string, typeof files>();
  files.forEach(f=>groups.set(f.jobNumber,[...(groups.get(f.jobNumber)??[]),f]));
  return [...groups].map(([jobNumber,versions])=>({jobNumber, versions:versions.sort((a,b)=>v25Revision(a.filename)-v25Revision(b.filename)||(a.fileDate??0)-(b.fileDate??0))}));
}
export function v25IsDuplicate(jobNumber:string, revision:number, existing:{jobNumber:string;revision:number}[]) {
  return existing.some(x=>x.jobNumber===jobNumber&&x.revision===revision);
}
const FLOOR_TYPED=new Set(["Wood Pallets - 4'x10'",'Shipping tube - holds vinyl floor up to 10x60','Recycling Carpet / Vinyl','Recycling Turf','Binding For Carpet (When vinyl & carpet mix)']);
export function parseV25(bytes: Uint8Array, filename: string, engine: V25Engine): V25Parsed {
  if (!/\.xlsx$/i.test(filename)) throw new Error('Not a V2.5 workbook');
  if (bytes.byteLength>15*1024*1024) throw new Error('Workbook exceeds 15 MB');
  let x:XLSX.WorkBook;try{x=XLSX.read(bytes,{type:'array',cellDates:true,cellFormula:true});}catch(e){const m=e instanceof Error?e.message:'';throw new Error(/password|encrypt/i.test(m)?'This file is password protected':'This file is damaged or could not be opened');}
  const required=['Milestones & Client Info','Main','Proposal PDF','SH - Items','Rental Labor'];
  if(required.some(s=>!x.Sheets[s])) throw new Error('Not a V2.5 workbook: '+required.filter(s=>!x.Sheets[s]).map(s=>'No '+s+' tab').join('; '));
  const source: Record<string,Doc>={};
  for(const name of x.SheetNames) {
    const sheet=x.Sheets[name]!; const cells:Doc={};
    for(const [a,c] of Object.entries(sheet)) if(!a.startsWith('!')) cells[a]={v:c.v instanceof Date?c.v.toISOString().slice(0,10):c.v,t:c.t,...(c.f?{f:c.f}:{}),...(c.l?{link:c.l.Target}:{})};
    source[name]=cells;
  }
  const val=(s:string,a:string):unknown=>{const c=x.Sheets[s]?.[a];return c?.t==='e'?undefined:c?.v;};
  const num=(s:string,a:string)=>n(val(s,a));
  const str=(s:string,a:string)=>text(val(s,a));
  const date=(s:string,a:string)=>v25Date(val(s,a));
  const max=(s:string)=>XLSX.utils.decode_range(x.Sheets[s]?.['!ref']??'A1').e.r+1;
  const col=(c:number)=>XLSX.utils.encode_col(c);
  // The V2.5 template moved columns and rows between jobs (a fuel surcharge column on Transportation, a longer
  // Proposal PDF tab). Columns are found by their heading and rows by their label; the old address is only the fallback.
  const moved:{sheet:string;what:string}[]=[];
  const head=(s:string,row:number,rx:RegExp,old:string,what=''):string=>{
    for(let c=0;c<60;c++)if(rx.test(str(s,col(c)+row)))return col(c);
    if(what&&x.Sheets[s])moved.push({sheet:s,what});
    return old;
  };
  const rowOf=(s:string,c:string,rx:RegExp,old:number,from=1,to=max(s)):number=>{
    for(let r=from;r<=to;r++)if(rx.test(str(s,c+r)))return r;
    return old;
  };
  const info='Milestones & Client Info';
  const field=(label:string):unknown=>{
    for(let r=1;r<=max(info);r++) if(key(val(info,'A'+r))===key(label))return val(info,'B'+r);
    return undefined;
  };
  const title=str('Main','T1').match(/^#?(\d+)[,\s]+(.+?)\s*@\s*(.+)$/);
  const jobNumber=v25Detail(field('PO#'))||title?.[1]||filename.match(/^(\d+)/)?.[1]||'';
  const template=!v25Detail(field('Client')) && /CLIENT NAME/i.test(text(field('Client')));
  const templateDate=/^March\s+1\s*[-–]\s*3\s*,\s*2026$/i.test(text(field('Show Date')));
  const templateSize=templateDate&&/^30['’]?\s*[x×]\s*30['’]?$/i.test(text(field('Booth Size')));
  let size=(templateSize?'':v25Detail(field('Booth Size'))).match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/);
  if(!size&&!templateSize)for(let r=1;r<=max('Proposal PDF');r++){const t=['A','B','C','D'].map(c=>str('Proposal PDF',c+r)).join(' ');if(/carpet|flooring|vinyl|turf/i.test(t)){size=t.match(/(\d+(?:\.\d+)?)['’]?\s*[x×]\s*(\d+(?:\.\d+)?)/i);if(size)break;}}

  const issues:V25Issue[]=[]; const lines:V25Line[]=[];
  const issue=(sheet:string,cell:string,line:string,reason:string,affectsPrice=true)=>issues.push({sheet,cell,line,reason,affectsPrice});
  const track=(sheet:string,cell:string,name:string,amount:unknown,path:string,index:number)=>{
    const workbook=typeof amount==='number'?amount:null;
    lines.push({sheet,cell,name,workbook,path,index});
    if(workbook===null)issue(sheet,cell,name,'Workbook has no numeric saved line total; retained inputs without guessing a price.');
  };
  let venue=''; const notes:{sheet:string;cell:string;text:string}[]=[];
  for(let r=1;r<=max('Main');r++)for(let c=0;c<26;c++) {
    const a=XLSX.utils.encode_cell({r:r-1,c}); const v=str('Main',a);
    if(/expo|convention center|convention centre/i.test(v)&&!x.Sheets['Main']?.[a]?.f) venue=v;
    if(r>=15&&v&&!x.Sheets['Main']?.[a]?.f)notes.push({sheet:'Main',cell:a,text:v});
  }
  const showOpen=template||templateDate?'':v25ShowDate(field('Show Start Date')??val(info,'B7'),field('Show Date'));
  const details:Doc={jobNumber,client:v25Detail(field('Client'))||title?.[2]||'',show:/^show$/i.test(v25Detail(field('Show Name'))||v25Detail(title?.[3]))?'':v25Detail(field('Show Name'))||v25Detail(title?.[3])||'',city:text(field('Show Location')),venue,
    width:+(size?.[1]||0),depth:+(size?.[2]||0),pricedDate:v25Date(field('Date Created')),pricedMonth:v25Date(field('Date Created')).slice(0,7),
    signedDate:v25Date(field('Signed Date')??field('Date Signed')??field('Signature Date')),
    fileModifiedDate:x.Props?.ModifiedDate?.toISOString()??'',fileLastEditor:text(x.Props?.LastAuthor),
    brandRep:v25Detail(field('Steelhead Rep')),repPhone:text(field('Rep Phone #')),repEmail:v25Detail(field('Rep Email')),
    contact:v25Detail(field('Client Contact')),contactEmail:v25Detail(field('Client Email')),showDates:templateDate?'':text(field('Show Date')),showOpen,
    clientPO:text(field('Client PO')),estimator:v25Detail(field('Estimator')),notes,
    milestones:Array.from({length:6},(_,i)=>({name:str(info,'A'+(i+2)),date:template?'':date(info,'B'+(i+2)),notes:str(info,'C'+(i+2))}))};
  if(!details['pricedDate'])issue(info,'B10','Date Created','No priced date: person must select month and year.',false);
  if(!details['estimator'])issue(info,'','Estimator','No named estimator found in Milestones & Client Info; assignment requires review.',false);
  const revision=v25Revision(filename);
  const w=engine.makeW({id:'v25-preview',client:details['client'],show:details['show'],city:details['city'],venue,w:details['width'],d:details['depth'],rep:details['brandRep'],jobno:jobNumber,showOpen,installStart:''},{id:'v25-preview',status:'Issued',created:details['pricedDate']});
  Object.assign(w,{items:[],nb:[],cp:[],furn:[],gfx:[],logos:[],hanging:[],rand:[],gc:[],misc:{},miscCustom:[],floor:{},av:{},avCx:[],floorCx:[],fees:{},edits:{},lowmu:{},muVal:{},taxOv:{},disc:{},preLoaded:false,gcT2:true,connMan:true, floorTaxSet:true,
    onsite:{st:0,ot:0,west:false,east:false,bonus:false}, cpLabor:{warehouse:0},
    labor:{ovr:{},adj:{},runner:false,tasks:{},draws:{}},
    idd:{complex:false,sqft:details['width']*details['depth'],days:[],genie:0,tax:0},
    floorX:{inlay:false,freight:false,ca:false,chi:false,cust:{desc:'',qty:0,cost:0}},
    avCustom:{desc:'',qty:0,cost:0},avTech:{out:false,lv:false},freight:{v2:true,lv:{},lvSet:true,quotes:[],extra:[],adv:'none',trucks:1}});
  w['v25Source']={filename,revision,details,steps:source};w['vno']=revision+1; w['job']['po']=details['clientPO']; w['job']['repEmail']=details['repEmail'];
  // RC0 supplies the engine's structural/settings schema only. Every used commercial row below comes from the file.
  const card=engine.clone(engine.RC0); card['inventory']=[];card['materials']=[];card['misc']=[];card['flooring']=[];card['av']=[];card['substrates']=[];card['letters']=[];card['freight_local']=[];
  card['global'].forEach((r:Doc)=>{if(['am_hrs','wh_always','afr_fee','av_service'].includes(r['k']))r['v']=0;});
  const setting=(k:string,v:number)=>{const r=card['global'].find((r:Doc)=>r['k']===k);if(r)r['v']=v;};
  card['name']=`From job ${jobNumber}, ${details['pricedMonth']||'date pending'}`;card['scope']='past-job';card['sourceFilename']=filename;
  // Retain all embedded reference cells, including errors/formulas and notes, outside code and without changing order.
  card['referenceSheets']=Object.fromEntries(['Raw Mat','Dictionary','NewDic','Time','Nth Labor Breakdown','Rental Labor','Rental Misc','Flooring','AV','Furniture','Transportation','I&D','Graphics - 3D Logos Worksheet','Graphics - Print & Hanging Sign'].filter(s=>source[s]).map(s=>[s,source[s]]));
  for(let r=1;r<=max('Dictionary');r++) {
    const sku=str('Dictionary','A'+r); if(!sku.startsWith('#'))continue;
    card['inventory'].push({sku,name:str('Dictionary','E'+r),cat:str('Dictionary','B'+r),cost:num('Dictionary','F'+r),retail:num('Dictionary','G'+r),hrs:num('Dictionary','H'+r)});
  }
  for(let r=1;r<=max('Raw Mat');r++)if(str('Raw Mat','C'+r)&&typeof val('Raw Mat','D'+r)==='number')card['materials'].push({item:str('Raw Mat','C'+r),cost:num('Raw Mat','D'+r)});
  if(x.Sheets['NewDic']) {
    card['inventory']=[];
    for(let r=2;r<=max('NewDic');r++){const sku=str('NewDic','D'+r);if(sku.startsWith('#'))card['inventory'].push({sku,name:str('NewDic','E'+r),cat:str('NewDic','B'+r),cost:num('NewDic','F'+r),retail:num('NewDic','G'+r),owned:num('NewDic','J'+r)});}
  }
  for(let r=3;r<=Math.min(max('SH - Items'),238);r++) {
    const qty=num('SH - Items','B'+r),sku=str('SH - Items','E'+r)||str('SH - Items','C'+r);if(!qty)continue;
    if(!sku){issue('SH - Items','B'+r,'Unnamed item','Positive quantity with no item number.');continue;}
    const pr=r-1, ps='Rental Item Price', inputQty=num(ps,'B'+pr), inputSku=str(ps,'C'+pr);
    const row:Doc={sku,qty,src:'v25',uh:num('SH - Items','J'+r),manualHours:!x.Sheets['SH - Items']?.['J'+r]?.f};
    const inv=card['inventory'].find((i:Doc)=>key(i['sku'])===key(sku));
    if(key(inputSku)!==key(sku)||inputQty!==qty)issue(ps,'C'+pr,sku,'Rental pricing row does not match the take-off quantity or item.');
    const cost=val(ps,'D'+pr),price=val(ps,'F'+pr);
    if(typeof cost==='number'&&typeof price==='number'&&typeof val(ps,'G'+pr)==='number'&&typeof val(ps,'H'+pr)==='number') {
      // D/F are extended cost/price columns (not unit rates); G/H are the actual totals used by Main.
      // A handwritten G/H is a line-total override. Keep its effective rate and its original input.
      row['uc']=num(ps,'G'+pr)/qty;
      row['ur']=num(ps,'H'+pr)/qty;
      row['sourceInput']={cost,price,totalCost:num(ps,'G'+pr),totalPrice:num(ps,'H'+pr),qty};
      row['rateSource']={cost:ps+'!D'+pr,retail:ps+'!F'+pr,manualCost:!x.Sheets[ps]?.['D'+pr]?.f,manualRetail:!x.Sheets[ps]?.['F'+pr]?.f,manualTotal:!x.Sheets[ps]?.['H'+pr]?.f};
    } else if(inv) {row['uc']=inv['cost'];row['ur']=inv['retail'];}
    else issue(ps,'F'+pr,sku,'No usable rental price or embedded inventory rate. No price substituted.');
    w['items'].push(row);track(ps,'H'+pr,sku,val(ps,'H'+pr),'items.lines',w['items'].length-1);
  }
  for(let r=2;r<=Math.min(max('Rental Item Price'),237);r++){
    const ps='Rental Item Price',qty=num(ps,'B'+r),sku=str(ps,'C'+r),cost=val(ps,'G'+r),price=val(ps,'H'+r);
    if(qty&&sku&&sku!=='0')continue;
    const typed=(typeof cost==='number'&&!x.Sheets[ps]?.['G'+r]?.f)||(typeof price==='number'&&!x.Sheets[ps]?.['H'+r]?.f);
    if(!typed||!n(cost)&&!n(price))continue;
    const name=str(ps,'I'+r)|| (sku&&sku!=='0'?sku:`Rental item [${ps}!G${r}]`);
    w['items'].push({sku:name,qty:1,uc:n(cost),ur:n(price),uh:0,manualHours:true,src:'v25',rateSource:{manualCost:true,manualRetail:true,manualTotal:true},sourceInput:{totalCost:n(cost),totalPrice:n(price),qty}});
    track(ps,'H'+r,name,price,'items.lines',w['items'].length-1);
  }
  setting('sqft_hrs',num('SH - Items','J2')); w['idd']['complex']=!!val('SH - Items','P3');
  // Repeated 21-row build blocks, material rows and the separate typed miscellaneous rows.
  const builds=(sheet:string,target:'cp'|'nb')=>{
    // Each block is anchored on its own QTY heading: the newer template has one more leading column and row.
    for(let h=5;h+15<=max(sheet);h++){
      const c0=[0,1,2].find(c=>/^qty$/i.test(str(sheet,col(c)+h)));if(c0==null)continue;
      const at=(d:number,r:number)=>col(c0+d)+r, top=h-4;
      const mats:Doc[]=[],misc:Doc[]=[];
      for(let r=h+1;r<=h+6;r++)if(num(sheet,at(0,r))) {
        const name=str(sheet,at(2,r)),cost=val(sheet,at(3,r)),mu=num(sheet,at(5,r));
        if(!name||typeof cost!=='number'){issue(sheet,at(2,r),name||'Material','Missing material name or nonnumeric source cost.');continue;}
        // Preserve job-entered rate at its own material key if it differs from Raw Mat.
        let m=card['materials'].find((m:Doc)=>m['item']===name);
        const matName=m&&m['cost']!==cost?`${name} [${sheet}!${at(3,r)}]`:name;
        if(!m||matName!==name)card['materials'].push({item:matName,cost});
        mats.push({mat:matName,qty:num(sheet,at(0,r)),mu});
      }
      for(let r=h+7;r<=h+11;r++)if(num(sheet,at(0,r)))misc.push({desc:str(sheet,at(1,r)),qty:num(sheet,at(0,r)),cost:num(sheet,at(3,r)),mu:num(sheet,at(5,r))});
      if(!mats.length&&!misc.length&&!num(sheet,at(0,h+15)))continue;
      const built=num(sheet,at(0,h+14));
      const row={id:`${target}-${top}`,name:str(sheet,at(0,top)),L:num(sheet,at(0,top+1)),W:num(sheet,at(0,top+2)),H:num(sheet,at(0,top+3)),mats,misc,built,prod:built?num(sheet,at(0,h+15))/built:0,det:num(sheet,at(0,h+13)),src:'v25'};
      w[target].push(row);track(sheet,at(7,h+15),row.name,val(sheet,at(7,h+15)),target+'.rows',w[target].length-1);
    }
  };
  builds(x.Sheets['Rental Newbuild Items']?'Rental Newbuild Items':'Rental Newbuild','nb');builds('Client Purchase','cp');
  // CP's labor is separate from Rental Labor.
  const cpRoles=['Warehouse','Production (relam & newbuild)','Detailing - New Build/MISC'];
  for(let r=13;r<=15;r++) {
    const role=cpRoles[r-13]!; const cr=card['labor'].find((r:Doc)=>r['role']===role);
    if(cr){cr['cost']=num('Client Purchase','N'+r);cr['mu']=num('Client Purchase','P'+r);}
  }
  w['cpLabor']['warehouse']=num('Client Purchase','M13');
  const aliases:Record<string,string>={'Detailing - Show services':'Detailing - PKG','Detailing - Newbuild & MISC':'Detailing - New Build/MISC','PM (for now , log this as AM / form fill)':'PM'};
  card['labor'].forEach((r:Doc)=>{w['labor']['ovr'][r['role']]=0;});
  for(let r=4;r<=19;r++) {
    const label=str('Rental Labor','A'+r),role=aliases[label]??label;if(!label||role==='Onsite')continue;
    const cr=card['labor'].find((r:Doc)=>r['role']===role);
    if(cr) {cr['cost']=num('Rental Labor','C'+r);cr['mu']=num('Rental Labor','E'+r);w['labor']['ovr'][role]=num('Rental Labor','B'+r);}
    else if(num('Rental Labor','B'+r))issue('Rental Labor','A'+r,label,'No corresponding Hub labor role.');
    if(num('Rental Labor','B'+r))track('Rental Labor','G'+r,label,val('Rental Labor','G'+r),'labor.roles',card['labor'].findIndex((x:Doc)=>x['role']===role));
  }
  // Rates can be different on CP and Rental Labor; retain CP-specific differences as a review issue.
  for(let r=13;r<=15;r++) {
    const cr=card['labor'].find((x:Doc)=>x['role']===cpRoles[r-13]);
    if(cr&&(cr['cost']!==num('Client Purchase','N'+r)||cr['mu']!==num('Client Purchase','P'+r)))issue('Client Purchase','N'+r,cpRoles[r-13]!,'CP and rental labor use different rates; the engine currently shares the labor table.');
  }
  w['onsite']={st:num('Rental Labor','AN4'),ot:num('Rental Labor','AN5'),west:!!val('Rental Labor','AN6'),east:!!val('Rental Labor','AN7'),bonus:!!val('Rental Labor','AN8')};
  const osAlias:Record<string,string>={'Car Rental':'Rideshare','Parking':'Parking / Misc'};
  for(let r=4;r<=15;r++) {
    const label=str('Rental Labor','AO'+r);const cr=card['onsite'].find((o:Doc)=>key(o['item'])===key(osAlias[label]??label));
    if(!cr){if(num('Rental Labor','AN'+r))issue('Rental Labor','AO'+r,label,'No corresponding Hub onsite rate row.');continue;}
    cr['cost']=num('Rental Labor','AP'+r);cr['mu']=num('Rental Labor','AR'+r);
    w['edits']['onsite:'+cr['item']]={q:num('Rental Labor','AN'+r)};
    if(num('Rental Labor','AN'+r))track('Rental Labor','AS'+r,label,val('Rental Labor','AS'+r),'labor.onsite',card['onsite'].indexOf(cr));
  }
  const mlAlias:Record<string,string>={'2.44 ENDCAPS':'2.44 ENDCAPS (linear ft)','4.88 ENDCAPS':'4.88 ENDCAPS (linear ft)','7.87 ENDCAPS':'7.87 ENDCAPS (linear ft)','2.55 Lit Endcaps - Aluvision':'2.55 Lit Endcaps - Aluvision (linear ft)','Constru':'Constru (linear ft)','Constru Connectors':'Constru Connectors (QTY)','Constru Lighting':'Constru Lighting premium strip'};
  for(let r=3;r<=max('Rental Misc');r++) {
    const name=str('Rental Misc','B'+r),rate=val('Rental Misc','C'+r); if(!name||typeof rate!=='number'||/ODC/i.test(name))continue;
    const desc=mlAlias[name]??name; card['misc'].push({desc,cost:rate,mu:num('Rental Misc','E'+r)});w['misc'][desc]=num('Rental Misc','A'+r);
    if(num('Rental Misc','A'+r))track('Rental Misc','F'+r,name,val('Rental Misc','F'+r),'misc.rows',card['misc'].length-1);
  }
  // Lighting strip: the Hub prices Constru feet x sides lit. Older files typed feet x 4, newer ones type the lit feet.
  {const ft=n(w['misc']['Constru (linear ft)']),lit=n(w['misc']['Constru Lighting premium strip']);if(ft>0)w['construSides']=lit/ft;}
  for(let r=2;r<=24;r++) {
    const desc=str('Flooring','C'+r);if(!desc||typeof val('Flooring','D'+r)!=='number')continue;
    if(/Tax/i.test(desc)) {card['flooring'].push({desc,cost: /California/.test(desc)?0.0775:0.1,mu:num('Flooring','F'+r),rate:true});w['floorX'][/California/.test(desc)?'ca':'chi']=!!val('Flooring','A'+r);continue;}
    // A quantity typed over a line the Hub calculates (pallets, shipping tube, recycling, binding) is the estimator's own entry:
    // it is kept as typed, zero included, instead of being worked out again from the square footage (11182 R5, Flooring!A15 = 0).
    if(FLOOR_TYPED.has(desc.trim())&&!x.Sheets['Flooring']?.['A'+r]?.f){w['floorCx'].push({desc,qty:num('Flooring','A'+r),cost:num('Flooring','D'+r),mu:num('Flooring','F'+r),source:'Flooring!A'+r});if(num('Flooring','A'+r))track('Flooring','G'+r,desc,val('Flooring','G'+r),'floor.rows',-1);continue;}
    card['flooring'].push({desc,cost:num('Flooring','D'+r),mu:num('Flooring','F'+r)});w['floor'][desc]=num('Flooring','A'+r);
    w['edits']['floor:'+desc]={q:num('Flooring','A'+r)};
    if(/1\/2" - Pad/.test(desc))w['padOvr']=num('Flooring','A'+r);
    if(num('Flooring','A'+r))track('Flooring','G'+r,desc,val('Flooring','G'+r),'floor.rows',card['flooring'].length-1);
  }
  const avRates=new Map<string,{desc:string;cost:number;mu:number;qty:number;quote:boolean;vendor:string;cells:{r:number;amount:unknown}[]}>();
  for(let r=2;r<=max('AV');r++) {
    const avC=val('AV','C'+r),avH=val('AV','H'+r),qty=typeof avC==='boolean'?(avC&&typeof avH==='number'&&avH!==0?1:0):n(avC);
    if(!qty)continue;
    const desc=str('AV','D'+r),cost=num('AV','E'+r),mu=num('AV','G'+r),vendor=str('AV','A'+r),quote=/CUSTOM/i.test(desc)||!!vendor;
    if(!desc||typeof val('AV','E'+r)!=='number')continue;
    const k=desc+'|'+cost+'|'+mu+'|'+quote;
    const row=avRates.get(k)||{desc,cost,mu,qty:0,quote,vendor,cells:[]};row.qty+=qty;row.cells.push({r,amount:avH});avRates.set(k,row);
  }
  const avNames=new Map<string,number>();
  for(const row of avRates.values()){
    const count=(avNames.get(row.desc)||0)+1;avNames.set(row.desc,count);
    const name=count===1?row.desc:`${row.desc} [AV!E${row.cells[0]!.r}]`;
    if(row.quote)w['avCx'].push({id:'av-'+row.cells[0]!.r,desc:name,qty:row.qty,cost:row.cost,mu:row.mu,vendor:row.vendor,quote:true});
    else {card['av'].push({desc:name,cost:row.cost,mu:row.mu});w['av'][name]=row.qty;}
    track('AV','H'+row.cells[0]!.r,name,row.cells.every(c=>typeof c.amount==='number')?row.cells.reduce((a,c)=>a+n(c.amount),0):undefined,'av.rows',-1);
  }
  const fu='Furniture',fuMu=head(fu,1,/^m\/u$/i,'G'),fuAfr=head(fu,1,/AFR/i,'');
  // The newer template has a "2% Fee AFR ONLY" tick per line, which pushes the side block one column right.
  if(fuAfr)setting('afr_fee',+(str(fu,fuAfr+'1').match(/(\d+(?:\.\d+)?)\s*%/)?.[1]??0)/100);
  for(let r=2;r<=max(fu);r++)if(num(fu,'A'+r)&&str(fu,'B'+r)) {
    if(!w['furn'].length)setting('furn_mu',num(fu,fuMu+r));
    w['furn'].push({desc:str(fu,'B'+r),qty:num(fu,'A'+r),cost:num(fu,'E'+r),provider:str(fu,'D'+r),afr:fuAfr?!!val(fu,fuAfr+r):false});
    track(fu,'H'+r,str(fu,'B'+r),val(fu,'H'+r),'furn.rows',w['furn'].length-1);
  }
  if(!w['furn'].length)setting('furn_mu',num(fu,'M3')||num(fu,fuMu+'2'));
  w['furnStates']=[];card['tax_states']=[];
  let fuRow=8,fuCol=10;
  for(let r=1;r<=12;r++)for(let c=8;c<=14;c++)if(/^state$/i.test(str(fu,col(c)+r))){fuRow=r;fuCol=c;}
  for(let r=fuRow+1;r<=fuRow+50;r++)if(str(fu,col(fuCol)+r)){card['tax_states'].push({state:str(fu,col(fuCol)+r),rate:num(fu,col(fuCol+1)+r)});if(val(fu,col(fuCol-1)+r))w['furnStates'].push(str(fu,col(fuCol)+r));}
  // Transportation: the newer template adds a fuel surcharge column and a fourth local row, so every column after
  // Cost sits one further right. Reading M/U from the old column there returns "Total Cost RT" (hundreds of times too big).
  const tr='Transportation';
  const trC={cost:head(tr,1,/^cost\b/i,'D','Cost (one way)'),fuel:head(tr,1,/fuel surcharge/i,''),ship:head(tr,1,/^shipments$/i,'G','Shipments'),mu:head(tr,1,/^m\/u$/i,'I','M/U'),price:head(tr,1,/^total price$/i,'J','Total Price')};
  const trOther=rowOf(tr,'B',/^other freight/i,6),trEnd=rowOf(tr,'B',/^adv whse/i,21);
  for(let r=3;r<trEnd;r++) {
    const desc=str(tr,'B'+r); if(!desc||r===trOther)continue;
    // With a surcharge column, that column is the one-way cost the workbook priced from.
    const cost=num(tr,(trC.fuel||trC.cost)+r),mu=num(tr,trC.mu+r),on=!!val(tr,'A'+r);
    if(r<trOther) {card['freight_local'].push({service:desc,cost,mu});w['freight']['lv'][desc]=on?num(tr,trC.ship+r):0;setting('mu_local',mu);
      if(on)track(tr,trC.price+r,desc,val(tr,trC.price+r),'freight.rows',card['freight_local'].length-1);}
    else if(on) {w['freight']['extra'].push({desc,qty:num(tr,trC.ship+r),cost,mu});
      track(tr,trC.price+r,desc,val(tr,trC.price+r),'freight.rows',r-3-(trOther-6));}
  }
  const id='I&D';
  // Day columns come from the ST headings, and Dismantle starts under its own banner (column O in older files, S in newer).
  const idRate=rowOf(id,'A',/^hourly rate/i,10,1,40),idTax=rowOf(id,'A',/^tax rate/i,19,1,40),idMu=rowOf(id,'A',/^m\/u/i,21,1,40),idCity=rowOf(id,'A',/^city$/i,25,1,60),idPrice=rowOf(id,'A',/^total price for day/i,14,1,40);
  let gR=6,gC=25;for(let r=1;r<=12;r++)for(let c=20;c<=45;c++)if(/days for genie/i.test(str(id,col(c)+r))){gR=r;gC=c;}
  setting('id_mu',num(id,'C'+idMu));setting('genie',num(id,col(gC)+(gR+4)));w['idd']['genie']=num(id,col(gC)+(gR+2));w['idd']['tax']=num(id,'C'+idTax)*100;w['idOv']={st:num(id,'B'+idRate),ot:num(id,'C'+idRate)};
  card['id_rates']=[];for(let r=idCity+1;r<=idCity+32;r++)if(str(id,'A'+r))card['id_rates'].push({city:str(id,'A'+r),st:num(id,'C'+r),ot:num(id,'D'+r)});
  const idCols:number[]=[];for(let c=1;c<60;c++)if(/^ST\s*\d+$/i.test(str(id,col(c)+3)))idCols.push(c);
  if(!idCols.length){idCols.push(1,3,5,7,9,11,14,16,18,20,22);if(x.Sheets[id])moved.push({sheet:id,what:'ST day headings'});}
  let idDis=14;for(let c=1;c<60;c++)if(/^dismantle$/i.test(str(id,col(c)+1))){idDis=c;break;}
  w['idd']['city']=card['id_rates'].find((r:Doc)=>r['city']==='Las Vegas')?.['city']??card['id_rates'][0]?.['city'];
  for(const c of idCols){
    const a=(r:number,offset=0)=>XLSX.utils.encode_cell({r:r-1,c:c+offset});
    const stP=num(id,a(4)),stH=num(id,a(5)),otP=num(id,a(4,1)),otH=num(id,a(5,1));if(!stP&&!otP)continue;
    const label=str(id,a(2)); const day={kind:c<idDis?'Install':'Dismantle',date:v25ScheduleDate(label,showOpen),stP,stH,otP,otH,note:label};
    if(!day.date)issue(id,a(2),label,'Schedule day has crew but no parseable calendar date; original time and note retained.',false);
    w['idd']['days'].push(day);track(id,a(idPrice),label,val(id,a(idPrice)),'idDays',w['idd']['days'].length-1);
  }
  w['job']['installStart']=w['idd']['days'].find((d:Doc)=>d['kind']==='Install')?.['date']||w['job']['showOpen'];
  w['job']['ms']={gfx:template?'':date(info,'B3'),pre:template?'':date(info,'B4'),pay:template?'':date(info,'B5'),ship:template?'':date(info,'B6')};
  const gs='Graphics - Print & Hanging Sign';const subMap=new Map<string,string>();
  for(let r=2;r<=22;r++) {
    const material=str(gs,'E'+r);if(!material||material==='-')continue;
    const name=`${str(gs,'D'+r)} - ${material}`;subMap.set(material,name);card['substrates'].push({name,cost:num(gs,'G'+r),mu:num(gs,'I'+r)});
    if(num(gs,'B'+r))issue(gs,'B'+r,material,'Manual additional substrate area requires a separate dimensionless line; retained in source.');
  }
  for(let r=34;r<=101;r++)if(num(gs,'C'+r)) {
    const material=str(gs,'F'+r),sub=subMap.get(material);
    if(!sub){issue(gs,'F'+r,str(gs,'A'+r),material?`Substrate “${material}” not found in this workbook’s reference table.`:'No substrate entered: an existing graphic the workbook did not price.',!!material);continue;}
    w['gfx'].push({desc:str(gs,'A'+r),sub,qty:num(gs,'C'+r),w:num(gs,'D'+r),h:num(gs,'E'+r),sides:1});
  }
  // Grouped graphics totals are the workbook's explicit ROUNDUP comparisons, not invented per-line totals.
  // Quoted misc graphic items sit beside the print table: description, quoted cost and markup. They are custom lines.
  const gm=rowOf(gs,'N',/^misc graphic/i,0,1,40);
  if(gm)for(let r=gm+1;r<=gm+6;r++)if(num(gs,'O'+r)&&str(gs,'N'+r)) {
    w['gfx'].push({desc:str(gs,'N'+r),sub:engine.GFX_CUSTOM??'__custom',qty:1,ucost:num(gs,'O'+r),mu:num(gs,'T'+r)||2,w:0,h:0,sides:1,src:'v25'});
    track(gs,'V'+r,str(gs,'N'+r),val(gs,'V'+r),'gfx.rows',w['gfx'].length-1);
  }
  for(let r=2;r<=22;r++)if(num(gs,'C'+r))track(gs,'K'+r,str(gs,'E'+r),val(gs,'K'+r),'gfx.bySub',r-2);
  w['hanging']=[{...(!x.Sheets[gs]?.['P4']?.f&&typeof val(gs,'P4')==='number'?{sourceSqft:num(gs,'P4')}:{}),desc:'Hanging sign',l:num(gs,'O4'),w:num(gs,'O5'),hgt:num(gs,'O6'),sides:val(gs,'O7')?4:2,double:!!val(gs,'O8')}];setting('hang_double',num(gs,'R4'));setting('hang_single',num(gs,'R4'));setting('hang_mu',num(gs,'T4'));
  const ls='Graphics - 3D Logos Worksheet';
  for(let r=1;r<=max(ls);r++)if(str(ls,'A'+r)==='Letter Quantity'||r===8||r===10||r===18||r===20) {
    const t=r-1; const count=num(ls,'D'+r)+num(ls,'E'+r)+num(ls,'F'+r);if(!count&&!num(ls,'C'+r))continue;
    const name='V2.5 logo '+r,group='V2.5 group '+r;
    card['letters'].push({name,group,omc:num(ls,'C'+t),b18:num(ls,'D'+t),b36:num(ls,'E'+t),b48:num(ls,'F'+t),mins:num(ls,'I'+r)});
    let first=true;for(const [col,band] of [['D','b18'],['E','b36'],['F','b48']] as const)if(num(ls,col+r)){w['logos'].push({text:str(ls,'G12')||name,letter:name,band,letters:num(ls,col+r),omc:first&&!!num(ls,'C'+r)});first=false;}
  }
  card['gfx_fees'].forEach((r:Doc)=>r['cost']=0);
  for(let r=21;r<=24;r++){const label=str(gs,'D'+r);const fee=card['gfx_fees'].find((f:Doc)=>key(f['item'])===key(label));if(fee){fee['cost']=num(gs,'G'+r);fee['mu']=num(gs,'I'+r);w['fees'][fee['item']]=num(gs,'B'+r);}}
  for(const rs of ['Random item','Random Item'])if(x.Sheets[rs]) {
    for(let r=2;r<=max(rs);r++)if(num(rs,'A'+r)&&typeof val(rs,'C'+r)==='number'){w['rand'].push({desc:str(rs,'B'+r),qty:num(rs,'A'+r),cost:num(rs,'C'+r),mu:num(rs,'E'+r)});track(rs,'F'+r,str(rs,'B'+r),val(rs,'F'+r),'rand.rows',w['rand'].length-1);}
    const rt=rowOf(rs,'I',/^tax rate/i,0,1,30);if(rt&&w['rand'].length)w['randTax']=!!val(rs,'H'+rt);
    if(/^random item/i.test(str('Main','A14')))w['disc']['rand']=num('Main','O14')*100;
    break;
  }
  const categories:Record<string,string>={2:'cp',3:'rental',4:'rental',5:'rental',6:'rental',7:'floor',8:'av',9:'furn',10:'freight',11:'id',12:'graphics',13:'graphics'};
  for(let r=2;r<=13;r++) {const gr=categories[r]!;if(r!==4&&r!==5&&r!==6&&r!==13)w['disc'][gr]=num('Main','O'+r)*100;}
  const mainNames:Record<number,string>={2:'Client Purchase',3:'Rental: SH Items',4:'Rental: New Build',5:'Rental: Labor',6:'Rental: Misc',7:'Flooring',8:'AV',9:'Furniture',12:'Graphics',13:'Hanging Sign'};
  for(const [r,name] of Object.entries(mainNames))if(val('Main','K'+r)){w['lowmu'][name]=true;w['muVal'][name]=num('Main','L'+r);}
  // Proposal PDF: every subtotal and the total are found by their label, never by row number.
  const pdf='Proposal PDF';const pdfLabels:[number,string][]=[];
  for(let r=1;r<=max(pdf);r++){const t=str(pdf,'B'+r)||str(pdf,'A'+r);if(t)pdfLabels.push([r,t]);}
  const pdfRow=(rx:RegExp,nth=0):number=>pdfLabels.filter(([,t])=>rx.test(t))[nth]?.[0]??0;
  const pdfTax=pdfRow(/^tax rate/i),pdfTotal=pdfRow(/^total investment/i);
  w['lvTax']=!!val('Main','W9');setting('tax_lv',pdfTax?num(pdf,'E'+pdfTax):0);
  const cpTax=val('Client Purchase','J4');const taxes:Record<string,boolean>={ 'Client Purchase':typeof cpTax==='boolean'?cpTax:!!val('Main','W9'),'Flooring':!!val('Main','W9'),'AV':!!val('Main','W9'),'Furniture':!!val('Main','W9'),'Graphics':!!val('Main','W9'),'Hanging Sign':!!val('Main','W9')};w['taxOv']=taxes;
  const odcRow=rowOf('Rental Misc','B',/^rental odc$/i,74);
  track('Rental Misc','F'+odcRow,'Rental ODC',val('Rental Misc','F'+odcRow),'misc.odc',0);
  track('Rental Labor','G14','Onsite subtotal',val('Rental Labor','G14'),'labor.onsiteSubtotal',0);
  const targets:Record<string,number>={};
  const sections:Record<string,number>={Rental:pdfRow(/rental package.*subtotal/i,0),'Client Purchase':pdfRow(/rental package.*subtotal/i,1),Graphics:pdfRow(/^graphics production subtotal/i),AV:pdfRow(/^audio\/visual.*subtotal/i),Flooring:pdfRow(/^flooring subtotal/i),Furniture:pdfRow(/^furniture subtotal/i),Transportation:pdfRow(/^transportation subtotal/i),'I&D':pdfRow(/^installation & dismantle subtotal/i),GC:pdfLabels.find(([r,t])=>/^gc services subtotal$/i.test(t)||/^subtotal$/i.test(t)&&/\b(?:gc|general (?:contractor|conditions))\b/i.test(pdfLabels.filter(([h,v])=>h<r&&/^\d+(?:\.\d+)?(?:\)|\s)|^(?:gc|general (?:contractor|conditions))\b/i.test(v)).at(-1)?.[1]||''))?.[0]||0};
  for(const [cat,row] of Object.entries(sections)){targets[cat]=row?num(pdf,'F'+row):0;if(!row&&cat!=='GC')moved.push({sheet:pdf,what:cat+' subtotal line'});}
  const pdfSub=pdfRow(/^subtotal \(all sections\)/i);if(!pdfSub)moved.push({sheet:pdf,what:'Subtotal (All Sections) line'});
  const mainDisc=rowOf('Main','T',/^total dis\w*ount applied/i,10,1,40),mainTax=rowOf('Main','T',/^total est\. taxes/i,11,1,40);
  targets['Subtotal']=pdfSub?num(pdf,'F'+pdfSub):0;targets['Discounts']=num('Main','V'+mainDisc);targets['Tax']=Math.abs(num('Main','V'+mainTax));targets['Investment']=pdfTotal?num(pdf,'E'+pdfTotal):0;
  // GC lines count only when the proposal itself carried a GC subtotal; otherwise the tab is an internal estimate.
  if(targets['GC']!>0) {
    const gq=head('GC',1,/^(#|qty)/i,'C'),gr=head('GC',1,/^rate$/i,'D'),gm=head('GC',1,/^mu$/i,'');
    for(let r=2;r<=max('GC');r++){const cat=str('GC','A'+r);if(cat&&!/total/i.test(cat)&&num('GC',gq+r)&&num('GC',gr+r))w['gc'].push({cat,qty:num('GC',gq+r),rate:num('GC',gr+r),mu:gm?num('GC',gm+r)||1:1});}
  }
  // The workbook's own ODC rule stays on its frozen card: the percent in its formula at the markup beside it.
  const odcPct=+(String(x.Sheets['Rental Misc']?.['C'+odcRow]?.f??'').match(/\*\s*(0?\.\d+)\s*$/)?.[1]??0);
  if(odcPct) { card['historicalODC']={costPercent:odcPct,markup:num('Rental Misc','E'+odcRow)}; setting('odc_pct',odcPct); }
  w['sourceRateFlags']={idST:!x.Sheets[id]?.['B'+idRate]?.f,idOT:!x.Sheets[id]?.['C'+idRate]?.f};
  for(const m of moved)issue(m.sheet,'',m.what,'Not found where this template usually has it; read from the older position. Check this sheet.');
  return {filename,revision,version:revision+1,details,source,card,workbook:w,targets,issues,lines,totalFound:!!pdfTotal};
}
export function reconcileV25(p:V25Parsed,engine:V25Engine) {
  const result=engine.compute(engine.clone(p.workbook),engine.clone(p.card));
  const sums:Record<string,number>={Rental:0,'Client Purchase':0,Graphics:0,AV:0,Flooring:0,Furniture:0,Transportation:0,'I&D':0,GC:result['gc']['total']};
  const names:Record<string,string>={cp:'Client Purchase',rental:'Rental',graphics:'Graphics',av:'AV',floor:'Flooring',furn:'Furniture',freight:'Transportation',id:'I&D'};
  for(const r of result['main']['rows']){const name=names[r['gr']];if(name)sums[name]=(sums[name]??0)+r['disc'];}
  sums['Subtotal']=result['main']['sub']+result['gc']['total'];sums['Tax']=result['main']['tax'];sums['Investment']=result['main']['withTax']+result['gc']['total'];
  sums['Discounts']=result['main']['rows'].reduce((s:number,r:Doc)=>s+r['adj']-r['disc'],0);
  const categories=Object.entries(p.targets).map(([category,workbook])=>({category,workbook:cents(workbook),hub:cents(sums[category]??0),difference:cents(cents(sums[category]??0)-cents(workbook))}));
  const differences:Doc[]=[];
  for(const line of p.lines){
    let actual:unknown;
    if(line.path==='misc.odc')actual=result['misc']['odcP'];
    else if(line.path==='labor.onsiteSubtotal')actual=result['labor']['onsite'].reduce((s:number,r:Doc)=>s+r['price'],0);
    else if(line.path==='idDays'){const d=p.workbook['idd']['days'][line.index]; actual=(d.stP*d.stH*p.workbook['idOv']['st']+d.otP*d.otH*p.workbook['idOv']['ot'])*result['id']['price']/result['id']['cost'];}
    else {const [group,arr]=line.path.split('.');const rows=result[group!]?.[arr!];const r=['floor.rows','labor.roles','labor.onsite','misc.rows','gfx.bySub','av.rows','freight.rows'].includes(line.path)?rows?.find((r:Doc)=>[r['n'],r['name'],r['item']].some(v=>key(v)===key(line.name)||key(v)===key(({Parking:'Parking / Misc','Detailing - Show services':'Detailing - PKG','Detailing - Newbuild & MISC':'Detailing - New Build/MISC','PM (for now , log this as AM / form fill)':'PM'} as Record<string,string>)[line.name]??line.name))):rows?.[line.index];actual=r?.['price']??r?.['p'];}
    if(line.workbook!==null&&typeof actual==='number'&&Math.abs(actual-line.workbook)>1)differences.push({...line,hub:cents(actual),difference:cents(actual-line.workbook)});
  }
  const blocked=v25Blocked(cents(p.targets['Investment']??0),cents(sums['Investment']??0),p.totalFound);
  const unmapped=p.issues.filter(x=>x.affectsPrice!==false),notes=p.issues.filter(x=>x.affectsPrice===false);
  return {filename:p.filename,version:p.version,details:p.details,categories,unmapped,notes,lineDifferences:differences,blocked,
    status:blocked?V25_BLOCKED:unmapped.length||differences.length||categories.some(x=>x.difference!==0)?'Needs review':'Ready'};
}

/** Every file has its own failure boundary; this function never writes a project. */
export function reviewV25Batch(files:{filename:string;bytes:Uint8Array}[],engine:V25Engine){
  if(!files.length||files.length>25)throw new Error('Select 1 to 25 workbooks');
  return files.map(file=>{
    try { const parsed=parseV25(file.bytes,file.filename,engine);return {filename:file.filename,parsed,review:reconcileV25(parsed,engine),error:null}; }
    catch(e){return {filename:file.filename,parsed:null,review:null,error:e instanceof Error?e.message:'Unable to read workbook'};}
  });
}
