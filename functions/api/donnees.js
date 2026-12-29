// Hardy Concept : lecture et écriture des données dans la base D1
const rep=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
const empreinte=async t=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))].map(x=>x.toString(16).padStart(2,'0')).join('');
// accès par pseudo + code. Le premier pseudo + code présenté devient celui de la base ; le code de la base reste un secours.
async function acces(request,env){
 const cle=(request.headers.get('x-cle')||'').trim().toUpperCase(),u=request.headers.get('x-u')||'',p=request.headers.get('x-p')||'';
 const parCle=cle===env.CLE_SYNC,compte=u&&u.length<200&&/^[0-9a-f]{64}$/.test(p);
 if(!parCle&&!compte)return 401;
 await env.DB.batch([env.DB.prepare('CREATE TABLE IF NOT EXISTS compte(u TEXT PRIMARY KEY,h TEXT NOT NULL)'),env.DB.prepare('CREATE TABLE IF NOT EXISTS rates(ip TEXT NOT NULL,h TEXT NOT NULL,t INTEGER NOT NULL,PRIMARY KEY(ip,h))')]);
 const h=compte?await empreinte(env.CLE_SYNC+p):'';
 if(parCle){if(compte)await env.DB.prepare('INSERT OR REPLACE INTO compte(u,h) VALUES(?1,?2)').bind(u,h).run();return 0}
 await env.DB.prepare('INSERT INTO compte(u,h) SELECT ?1,?2 WHERE NOT EXISTS(SELECT 1 FROM compte)').bind(u,h).run();
 // freine les essais au hasard ; le même mauvais code répété par un appareil ne compte qu'une fois
 const ip=request.headers.get('cf-connecting-ip')||'?',depuis=Date.now()-900000;
 const n=await env.DB.prepare('SELECT count(*) total,coalesce(sum(ip=?1),0) ici FROM rates WHERE t>?2').bind(ip,depuis).first();
 if(n.ici>=15||n.total>=60)return 429;
 const r=await env.DB.prepare('SELECT h FROM compte WHERE u=?1').bind(u).first();
 if(r&&r.h===h)return 0;
 await env.DB.batch([env.DB.prepare('INSERT OR IGNORE INTO rates(ip,h,t) VALUES(?1,?2,?3)').bind(ip,await empreinte(u+h),Date.now()),env.DB.prepare('DELETE FROM rates WHERE t<=?1').bind(depuis)]);
 return 401
}
export async function onRequest({request,env}){
 if(!env.DB||!env.CLE_SYNC)return rep({erreur:'base non configurée'},500);
 const refus=await acces(request,env);
 if(refus)return rep({erreur:refus===429?'trop d’essais':'accès refusé'},refus);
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
