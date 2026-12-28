// Hardy Concept : lecture et écriture des données dans la base D1
const rep=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
export async function onRequest({request,env}){
 if(!env.DB||!env.CLE_SYNC)return rep({erreur:'base non configurée'},500);
 if((request.headers.get('x-cle')||'').trim().toUpperCase()!==env.CLE_SYNC)return rep({erreur:'code refusé'},401);
 const lire=()=>env.DB.prepare('SELECT v,data FROM etat WHERE id=1').first();
 if(request.method==='GET'){const r=await lire();return rep({v:r.v,data:r.data?JSON.parse(r.data):null})}
 if(request.method!=='PUT')return rep({erreur:'méthode refusée'},405);
 let c;try{c=await request.json()}catch(e){return rep({erreur:'données illisibles'},400)}
 if(!c||!Number.isInteger(c.v)||!c.data||!Array.isArray(c.data.en))return rep({erreur:'données incomplètes'},400);
 const t=JSON.stringify(c.data);
 const u=await env.DB.prepare("UPDATE etat SET v=v+1,data=?1,maj=datetime('now') WHERE id=1 AND v=?2").bind(t,c.v).run();
 if(!u.meta.changes){const r=await lire();return rep({v:r.v},409)}
 // on garde les 60 dernières versions, pour pouvoir revenir en arrière
 await env.DB.batch([env.DB.prepare("INSERT OR REPLACE INTO historique(v,data,maj) VALUES(?1,?2,datetime('now'))").bind(c.v+1,t),
  env.DB.prepare('DELETE FROM historique WHERE v<=?1').bind(c.v-59)]);
 return rep({v:c.v+1})
}
