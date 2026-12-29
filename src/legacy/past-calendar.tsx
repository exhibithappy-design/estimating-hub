import { createRoot } from 'react-dom/client';
import { Calendar } from '@/components/ui/calendar';
import { useState } from 'react';

export function openPastCalendar(anchor:HTMLElement,value:string,pricedMonth:string,today:string,onPick:(value:string)=>void){
 const host=document.createElement('div');host.className='pastcalendar';host.setAttribute('role','dialog');host.setAttribute('aria-label','Signed date calendar');
 const rect=anchor.getBoundingClientRect();host.style.left=Math.max(12,Math.min(rect.left,innerWidth-312))+'px';host.style.top=(rect.bottom+370>innerHeight?Math.max(12,rect.top-370):rect.bottom+6)+'px';
 document.body.append(host);const root=createRoot(host);
 const close=()=>{root.unmount();host.remove();document.removeEventListener('mousedown',outside);document.removeEventListener('keydown',escape);window.removeEventListener('resize',close);observer.disconnect();};
 const outside=(e:MouseEvent)=>{if(!host.contains(e.target as Node)&&!anchor.contains(e.target as Node))close();};
 const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();}};
 const observer=new MutationObserver(()=>{if(!anchor.isConnected)close();});observer.observe(document.body,{childList:true,subtree:true});
 document.addEventListener('mousedown',outside);document.addEventListener('keydown',escape);window.addEventListener('resize',close);
 const pick=(v:string)=>{close();onPick(v);};
 function Picker(){const [month,setMonth]=useState(new Date((value||(pricedMonth?pricedMonth+'-01':today))+'T12:00:00'));return <><Calendar mode="single" selected={value?new Date(value+'T12:00:00'):undefined} month={month} onMonthChange={setMonth} today={new Date(today+'T12:00:00')} captionLayout="dropdown" startMonth={new Date(1990,0)} endMonth={new Date(2100,11)} className="pastcal pointer-events-auto" onSelect={date=>{if(date)pick(`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`);}}/><div className="pastcalfoot"><button className="linkbtn" onClick={()=>pick(today)}>Today</button><button className="linkbtn" onClick={()=>pick('')}>Clear</button><button className="btn sm" onClick={close}>Close</button></div></>;}
 root.render(<Picker/>);
}