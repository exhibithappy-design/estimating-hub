export type PastTeamPerson={name:string;hub?:string;email?:string;active?:boolean;standby?:boolean};
export function matchPastEditor(editor:string,team:PastTeamPerson[],email=''):PastTeamPerson|undefined{
 const active=team.filter(t=>t.active!==false&&!t.standby);
 const address=(email||editor.match(/[\w.+-]+@[\w.-]+\.[a-z]+/i)?.[0]||'').toLowerCase();
 if(address){const found=active.find(t=>(t.email||t.hub||'').toLowerCase()===address);if(found)return found;}
 const key=(s:string)=>s.toLowerCase().replace(/[^a-z\s]/g,'').trim().replace(/\s+/g,' ');
 const name=key(editor.replace(/<[^>]*>/g,''));
 const exact=active.find(t=>key(t.name)===name);if(exact)return exact;
 // The Excel author's full given name is the same person as the Hub's established nickname.
 return active.find(t=>key(t.name)===name.replace(/^elizabeth /,'liz '));
}