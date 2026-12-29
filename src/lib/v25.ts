// Read-only V2.5 importer. Proposal/category totals are evidence, never price overrides.
// Explicitly hand-entered line totals are retained as line-only overrides, with original cells.
// Pass the engine in: browser/MCP can share this parser without a second pricing engine.
import * as XLSX from 'xlsx';

type Doc = Record<string, any>;
export interface V25Issue { sheet: string; cell: string; line: string; reason: string }
export interface V25Line { sheet: string; cell: string; name: string; workbook: number | null; path: string; index: number }
export interface V25Parsed {
  filename: string; revision: number; version: number; details: Doc; source: Record<string, Doc>;
  card: Doc; workbook: Doc; targets: Record<string, number>; issues: V25Issue[]; lines: V25Line[];
}
export interface V25Engine { makeW(p: Doc, o?: Doc): Doc; clone<T>(v:T):T; compute(w:unknown,rc?:unknown):Doc; RC0:Doc }
const n = (v: unknown): number => typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'boolean' ? +v : 0;
const text = (v: unknown): string => v == null ? '' : String(v).trim();
const key = (v: unknown): string => text(v).toLowerCase().replace(/[^a-z0-9]/g,'');
// Cents the way Excel shows them: 15 significant digits, then half up.
const cents = (v: number): number => Math.round(Number((v*100).toPrecision(15)))/100;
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
export function parseV25(bytes: Uint8Array, filename: string, engine: V25Engine): V25Parsed {
  if (!/\.xlsx$/i.test(filename)) throw new Error('Not a V2.5 workbook');
  if (bytes.byteLength>15*1024*1024) throw new Error('Workbook exceeds 15 MB');
  const x=XLSX.read(bytes,{type:'array',cellDates:true,cellFormula:true});
  const required=['Milestones & Client Info','Main','Proposal PDF','SH - Items','Rental Labor'];
  if(required.some(s=>!x.Sheets[s])) throw new Error('Not a V2.5 workbook');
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
  const info='Milestones & Client Info';
  const field=(label:string):unknown=>{
    for(let r=1;r<=max(info);r++) if(key(val(info,'A'+r))===key(label))return val(info,'B'+r);
    return undefined;
  };
  const jobNumber=text(field('PO#'));
  const size=text(field('Booth Size')).match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/);
  if(!jobNumber||!size)throw new Error('V2.5 job number or booth dimensions missing');
  const issues:V25Issue[]=[]; const lines:V25Line[]=[];
  const issue=(sheet:string,cell:string,line:string,reason:string)=>issues.push({sheet,cell,line,reason});
  const track=(sheet:string,cell:string,name:string,amount:unknown,path:string,index:number)=>{
    const workbook=typeof amount==='number'?amount:null;
    lines.push({sheet,cell,name,workbook,path,index});
    if(workbook===null)issue(sheet,cell,name,'Workbook has no numeric saved line total; retained inputs without guessing a price.');
  };
  let venue=''; const notes:{sheet:string;cell:string;text:string}[]=[];
  for(let r=1;r<=max('Main');r++)for(let c=0;c<26;c++) {
    const a=XLSX.utils.encode_cell({r:r-1,c}); const v=str('Main',a);
    if(/expo|convention center|convention centre/i.test(v)&&!x.Sheets['Main']?.[a]?.f) venue=v;
    if(r>=15&&r<=23&&v&&!x.Sheets['Main']?.[a]?.f&&c!==19&&c!==21)notes.push({sheet:'Main',cell:a,text:v});
  }
  const details:Doc={jobNumber,client:text(field('Client')),show:text(field('Show Name')),city:text(field('Show Location')),venue,
    width:+size[1]!,depth:+size[2]!,pricedDate:v25Date(field('Date Created')),pricedMonth:v25Date(field('Date Created')).slice(0,7),
    signedDate:v25Date(field('Signed Date')??field('Date Signed')??field('Signature Date')),
    fileModifiedDate:x.Props?.ModifiedDate?.toISOString()??'',fileLastEditor:text(x.Props?.LastAuthor),
    brandRep:text(field('Steelhead Rep')),repPhone:text(field('Rep Phone #')),repEmail:text(field('Rep Email')),
    contact:text(field('Client Contact')),contactEmail:text(field('Client Email')),showDates:text(field('Show Date')),
    clientPO:text(field('Client PO')),estimator:text(field('Estimator')),notes,
    milestones:Array.from({length:6},(_,i)=>({name:str(info,'A'+(i+2)),date:date(info,'B'+(i+2)),notes:str(info,'C'+(i+2))}))};
  if(!details['pricedDate'])issue(info,'B10','Date Created','No priced date: person must select month and year.');
  if(!details['estimator'])issue(info,'','Estimator','No named estimator found in Milestones & Client Info; assignment requires review.');
  const revision=v25Revision(filename);
  const w=engine.makeW({id:'v25-preview',client:details['client'],show:details['show'],city:details['city'],venue,w:details['width'],d:details['depth'],rep:details['brandRep'],jobno:jobNumber,showOpen:date(info,'B7'),installStart:''},{id:'v25-preview',status:'Issued',created:details['pricedDate']});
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
  setting('sqft_hrs',num('SH - Items','J2')); w['idd']['complex']=!!val('SH - Items','P3');
  // Repeated 21-row build blocks, material rows and the separate typed miscellaneous rows.
  const builds=(sheet:string,target:'cp'|'nb',start:number)=>{
    for(let top=start;top+19<=max(sheet);top+=21){
      const mats:Doc[]=[],misc:Doc[]=[];
      for(let r=top+5;r<=top+10;r++)if(num(sheet,'A'+r)) {
        const name=str(sheet,'C'+r),cost=val(sheet,'D'+r),mu=num(sheet,'F'+r);
        if(!name||typeof cost!=='number'){issue(sheet,'C'+r,name||'Material','Missing material name or nonnumeric source cost.');continue;}
        // Preserve job-entered rate at its own material key if it differs from Raw Mat.
        let m=card['materials'].find((m:Doc)=>m['item']===name);
        const matName=m&&m['cost']!==cost?`${name} [${sheet}!D${r}]`:name;
        if(!m||matName!==name)card['materials'].push({item:matName,cost});
        mats.push({mat:matName,qty:num(sheet,'A'+r),mu});
      }
      for(let r=top+11;r<=top+15;r++)if(num(sheet,'A'+r))misc.push({desc:str(sheet,'B'+r),qty:num(sheet,'A'+r),cost:num(sheet,'D'+r),mu:num(sheet,'F'+r)});
      if(!mats.length&&!misc.length&&!num(sheet,'A'+(top+19)))continue;
      const built=num(sheet,'A'+(top+18));
      const row={id:`${target}-${top}`,name:str(sheet,'A'+top),L:num(sheet,'A'+(top+1)),W:num(sheet,'A'+(top+2)),H:num(sheet,'A'+(top+3)),mats,misc,built,prod:built?num(sheet,'A'+(top+19))/built:0,det:num(sheet,'A'+(top+17)),src:'v25'};
      w[target].push(row);track(sheet,'H'+(top+19),row.name,val(sheet,'H'+(top+19)),target+'.rows',w[target].length-1);
    }
  };
  builds(x.Sheets['Rental Newbuild Items']?'Rental Newbuild Items':'Rental Newbuild','nb',1);builds('Client Purchase','cp',9);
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
  for(let r=2;r<=24;r++) {
    const desc=str('Flooring','C'+r);if(!desc||typeof val('Flooring','D'+r)!=='number')continue;
    if(/Tax/i.test(desc)) {card['flooring'].push({desc,cost: /California/.test(desc)?0.0775:0.1,mu:num('Flooring','F'+r),rate:true});w['floorX'][/California/.test(desc)?'ca':'chi']=!!val('Flooring','A'+r);continue;}
    if(desc==="Wood Pallets - 4'x10'"&&!x.Sheets['Flooring']?.['A'+r]?.f){w['floorCx'].push({desc,qty:num('Flooring','A'+r),cost:num('Flooring','D'+r),mu:num('Flooring','F'+r),source:'Flooring!A'+r});if(num('Flooring','A'+r))track('Flooring','G'+r,desc,val('Flooring','G'+r),'floor.rows',-1);continue;}
    card['flooring'].push({desc,cost:num('Flooring','D'+r),mu:num('Flooring','F'+r)});w['floor'][desc]=num('Flooring','A'+r);
    w['edits']['floor:'+desc]={q:num('Flooring','A'+r)};
    if(/1\/2" - Pad/.test(desc))w['padOvr']=num('Flooring','A'+r);
    if(num('Flooring','A'+r))track('Flooring','G'+r,desc,val('Flooring','G'+r),'floor.rows',card['flooring'].length-1);
  }
  for(let r=2;r<=Math.min(max('AV'),50);r++) {
    const desc=str('AV','D'+r);if(!desc||typeof val('AV','E'+r)!=='number')continue;
    const qty=num('AV','C'+r);if(/CUSTOM/i.test(desc)){if(qty)w['avCx'].push({id:'av-'+r,desc,qty,cost:num('AV','E'+r),mu:num('AV','G'+r),vendor:str('AV','A'+r),quote:true});}
    else {card['av'].push({desc,cost:num('AV','E'+r),mu:num('AV','G'+r)});w['av'][desc]=qty;}
    if(qty)track('AV','H'+r,desc,val('AV','H'+r),'av.rows',-1);
  }
  setting('furn_mu',num('Furniture','M3'));
  for(let r=2;r<=max('Furniture');r++)if(num('Furniture','A'+r)&&str('Furniture','B'+r)) {
    w['furn'].push({desc:str('Furniture','B'+r),qty:num('Furniture','A'+r),cost:num('Furniture','E'+r),provider:str('Furniture','D'+r),afr:false});
    track('Furniture','H'+r,str('Furniture','B'+r),val('Furniture','H'+r),'furn.rows',w['furn'].length-1);
  }
  w['furnStates']=[];card['tax_states']=[];
  for(let r=9;r<=58;r++)if(str('Furniture','K'+r)){card['tax_states'].push({state:str('Furniture','K'+r),rate:num('Furniture','L'+r)});if(val('Furniture','J'+r))w['furnStates'].push(str('Furniture','K'+r));}
  for(let r=3;r<=20;r++) {
    const desc=str('Transportation','B'+r); if(!desc)continue;
    if(r<=5) {card['freight_local'].push({service:desc,cost:num('Transportation','D'+r),mu:num('Transportation','I'+r)});w['freight']['lv'][desc]=val('Transportation','A'+r)?num('Transportation','G'+r):0;setting('mu_local',num('Transportation','I'+r));}
    else if(val('Transportation','A'+r)) w['freight']['extra'].push({desc,qty:num('Transportation','G'+r),cost:num('Transportation','D'+r),mu:num('Transportation','I'+r)});
    if(val('Transportation','A'+r))track('Transportation','J'+r,desc,val('Transportation','J'+r),'freight.rows',r-3);
  }
  const id='I&D';setting('id_mu',num(id,'C21'));setting('genie',num(id,'Z10'));w['idd']['genie']=num(id,'Z8');w['idd']['tax']=num(id,'C19')*100;w['idOv']={st:num(id,'B10'),ot:num(id,'C10')};
  card['id_rates']=[];for(let r=26;r<=57;r++)if(str(id,'A'+r))card['id_rates'].push({city:str(id,'A'+r),st:num(id,'C'+r),ot:num(id,'D'+r)});
  w['idd']['city']=card['id_rates'].find((r:Doc)=>r['city']==='Las Vegas')?.['city']??card['id_rates'][0]?.['city'];
  const idDate=(label:string):string=>{const m=label.match(/(\d{1,2})\/(\d{1,2})/);return m?`${date(info,'B7').slice(0,4)}-${m[1]!.padStart(2,'0')}-${m[2]!.padStart(2,'0')}`:'';};
  for(const c of [1,3,5,7,9,11,14,16,18,20,22]){
    const a=(r:number,offset=0)=>XLSX.utils.encode_cell({r:r-1,c:c+offset});
    const stP=num(id,a(4)),stH=num(id,a(5)),otP=num(id,a(4,1)),otH=num(id,a(5,1));if(!stP&&!otP)continue;
    const label=str(id,a(2)); const day={kind:c<14?'Install':'Dismantle',date:idDate(label),stP,stH,otP,otH,note:label};
    if(!day.date)issue(id,a(2),label,'Schedule day has crew but no parseable calendar date.');
    w['idd']['days'].push(day);track(id,a(14),label,val(id,a(14)),'idDays',w['idd']['days'].length-1);
  }
  w['job']['installStart']=w['idd']['days'].find((d:Doc)=>d['kind']==='Install')?.['date']||w['job']['showOpen'];
  w['job']['ms']={gfx:date(info,'B3'),pre:date(info,'B4'),pay:date(info,'B5'),ship:date(info,'B6')};
  const gs='Graphics - Print & Hanging Sign';const subMap=new Map<string,string>();
  for(let r=2;r<=22;r++) {
    const material=str(gs,'E'+r);if(!material||material==='-')continue;
    const name=`${str(gs,'D'+r)} - ${material}`;subMap.set(material,name);card['substrates'].push({name,cost:num(gs,'G'+r),mu:num(gs,'I'+r)});
    if(num(gs,'B'+r))issue(gs,'B'+r,material,'Manual additional substrate area requires a separate dimensionless line; retained in source.');
  }
  for(let r=34;r<=101;r++)if(num(gs,'C'+r)) {
    const material=str(gs,'F'+r),sub=subMap.get(material);
    if(!sub){issue(gs,'F'+r,str(gs,'A'+r),`Substrate “${material}” not found in this workbook’s reference table.`);continue;}
    w['gfx'].push({desc:str(gs,'A'+r),sub,qty:num(gs,'C'+r),w:num(gs,'D'+r),h:num(gs,'E'+r),sides:1});
  }
  // Grouped graphics totals are the workbook's explicit ROUNDUP comparisons, not invented per-line totals.
  for(let r=2;r<=22;r++)if(num(gs,'C'+r))track(gs,'K'+r,str(gs,'E'+r),val(gs,'K'+r),'gfx.bySub',r-2);
  w['hanging']=[{desc:'Hanging sign',l:num(gs,'O4'),w:num(gs,'O5'),hgt:num(gs,'O6'),sides:val(gs,'O7')?4:2,double:!!val(gs,'O8')}];setting('hang_double',num(gs,'R4'));setting('hang_single',num(gs,'R4'));setting('hang_mu',num(gs,'T4'));
  const ls='Graphics - 3D Logos Worksheet';
  for(let r=1;r<=max(ls);r++)if(str(ls,'A'+r)==='Letter Quantity'||r===8||r===10||r===18||r===20) {
    const t=r-1; const count=num(ls,'D'+r)+num(ls,'E'+r)+num(ls,'F'+r);if(!count&&!num(ls,'C'+r))continue;
    const name='V2.5 logo '+r,group='V2.5 group '+r;
    card['letters'].push({name,group,omc:num(ls,'C'+t),b18:num(ls,'D'+t),b36:num(ls,'E'+t),b48:num(ls,'F'+t),mins:num(ls,'I'+r)});
    let first=true;for(const [col,band] of [['D','b18'],['E','b36'],['F','b48']] as const)if(num(ls,col+r)){w['logos'].push({text:str(ls,'G12')||name,letter:name,band,letters:num(ls,col+r),omc:first&&!!num(ls,'C'+r)});first=false;}
  }
  card['gfx_fees'].forEach((r:Doc)=>r['cost']=0);
  for(let r=21;r<=24;r++){const label=str(gs,'D'+r);const fee=card['gfx_fees'].find((f:Doc)=>key(f['item'])===key(label));if(fee){fee['cost']=num(gs,'G'+r);fee['mu']=num(gs,'I'+r);w['fees'][fee['item']]=num(gs,'B'+r);}}
  for(let r=1;r<=max('GC');r++)if(num('GC','A'+r)&&str('GC','B'+r))w['gc'].push({cat:str('GC','B'+r),qty:num('GC','A'+r),rate:num('GC','C'+r),mu:1});
  const categories:Record<string,string>={2:'cp',3:'rental',4:'rental',5:'rental',6:'rental',7:'floor',8:'av',9:'furn',10:'freight',11:'id',12:'graphics',13:'graphics'};
  for(let r=2;r<=13;r++) {const gr=categories[r]!;if(r!==4&&r!==5&&r!==6&&r!==13)w['disc'][gr]=num('Main','O'+r)*100;}
  w['lvTax']=!!val('Main','W9');setting('tax_lv',num('Proposal PDF','E145'));
  const taxes:Record<string,boolean>={ 'Client Purchase':!!val('Main','W9'),'Flooring':!!val('Main','W9'),'AV':!!val('Main','W9'),'Furniture':!!val('Main','W9'),'Graphics':!!val('Main','W9'),'Hanging Sign':!!val('Main','W9')};w['taxOv']=taxes;
  track('Rental Misc','F74','Rental ODC',val('Rental Misc','F74'),'misc.odc',0);
  track('Rental Labor','G14','Onsite subtotal',val('Rental Labor','G14'),'labor.onsiteSubtotal',0);
  const targets:Record<string,number>={};
  for(const [cat,row] of Object.entries({Rental:54,'Client Purchase':65,Graphics:78,AV:89,Flooring:99,Furniture:109,Transportation:119,'I&D':130,GC:141}))targets[cat]=num('Proposal PDF','F'+row);
  targets['Subtotal']=num('Proposal PDF','F144');targets['Discounts']=num('Main','V10');targets['Tax']=Math.abs(num('Main','V11'));targets['Investment']=num('Proposal PDF','E146');
  if(x.Sheets['Rental Misc']?.['C74']?.f?.includes('*0.02')) { card['historicalODC']={costPercent:0.02,markup:2}; setting('odc_pct',0.02); }
  w['sourceRateFlags']={idST:!x.Sheets[id]?.['B10']?.f,idOT:!x.Sheets[id]?.['C10']?.f};
  return {filename,revision,version:revision+1,details,source,card,workbook:w,targets,issues,lines};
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
    else {const [group,arr]=line.path.split('.');const rows=result[group!]?.[arr!];const r=['floor.rows','labor.roles','labor.onsite','misc.rows','gfx.bySub','av.rows'].includes(line.path)?rows?.find((r:Doc)=>[r['n'],r['name'],r['item']].some(v=>key(v)===key(line.name)||key(v)===key(({Parking:'Parking / Misc','Detailing - Show services':'Detailing - PKG','Detailing - Newbuild & MISC':'Detailing - New Build/MISC','PM (for now , log this as AM / form fill)':'PM'} as Record<string,string>)[line.name]??line.name))):rows?.[line.index];actual=r?.['price'];}
    if(line.workbook!==null&&typeof actual==='number'&&Math.abs(actual-line.workbook)>1)differences.push({...line,hub:cents(actual),difference:cents(actual-line.workbook)});
  }
  return {filename:p.filename,version:p.version,details:p.details,categories,unmapped:p.issues,lineDifferences:differences,
    status:p.issues.length||categories.some(x=>x.difference!==0)?'Needs review':'Ready'};
}

/** Every file has its own failure boundary; this function never writes a project. */
export function reviewV25Batch(files:{filename:string;bytes:Uint8Array}[],engine:V25Engine){
  if(!files.length||files.length>25)throw new Error('Select 1 to 25 workbooks');
  return files.map(file=>{
    try { const parsed=parseV25(file.bytes,file.filename,engine);return {filename:file.filename,parsed,review:reconcileV25(parsed,engine),error:null}; }
    catch(e){return {filename:file.filename,parsed:null,review:null,error:e instanceof Error?e.message:'Unable to read workbook'};}
  });
}
