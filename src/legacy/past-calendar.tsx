// Every historical date uses the same classic Hub calendar as Workbook Setup and I&D.
export function openPastCalendar(anchor:HTMLElement,value:string,pricedMonth:string,_today:string,onPick:(value:string)=>void){
 const w=window as unknown as {EH_openCalendar:(anchor:HTMLElement,value:string,month:string,onPick:(v:string)=>void)=>void};
 w.EH_openCalendar(anchor,value,pricedMonth,onPick);
}
