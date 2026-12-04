interface Env { DB: D1Database }
type User={id:string;name:string;email:string;account_type:string};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,"0")).join("");
async function currentUser(env:Env,request:Request):Promise<User|null>{
 const token=(request.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("pupplus_session="))?.slice("pupplus_session=".length);
 if(!token)return null;
 const hash=hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
 return await env.DB.prepare("SELECT u.id,u.name,u.email,u.account_type FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime('now')").bind(hash).first<User>();
}
export const onRequestGet:PagesFunction<Env>=async({env,request})=>{
 try{
  const url=new URL(request.url),mine=url.searchParams.get("mine")==="1";
  if(mine){const user=await currentUser(env,request);if(!user)return json({error:"Sign in to view your facilities."},401);const {results}=await env.DB.prepare("SELECT f.id,f.name,f.description,f.address,f.city,f.phone,f.email,f.website,f.status,f.door_checkin_enabled,f.banner_data_url,f.opening_hours,f.timezone,f.policies,f.amenities,'owner' AS staff_role,f.created_at FROM facilities f WHERE f.owner_id=? UNION ALL SELECT f.id,f.name,f.description,f.address,f.city,f.phone,f.email,f.website,f.status,f.door_checkin_enabled,f.banner_data_url,f.opening_hours,f.timezone,f.policies,f.amenities,s.role AS staff_role,f.created_at FROM facilities f JOIN facility_staff s ON s.facility_id=f.id WHERE s.user_id=? ORDER BY created_at DESC").bind(user.id,user.id).all();return json({facilities:results});
  }
  const city=url.searchParams.get("city");
  let sql="SELECT f.id,f.name,f.description,f.address,f.city,COUNT(DISTINCT s.id) AS spaces,COUNT(DISTINCT CASE WHEN r.status='confirmed' AND r.starts_at>=datetime('now') THEN r.id END) AS upcoming_bookings,COUNT(DISTINCT CASE WHEN e.status='published' AND e.starts_at>=datetime('now') THEN e.id END) AS upcoming_events FROM facilities f LEFT JOIN facility_spaces s ON s.facility_id=f.id LEFT JOIN facility_reservations r ON r.facility_id=f.id LEFT JOIN facility_events e ON e.facility_id=f.id WHERE f.status='active'";
  const args:string[]=[];if(city){sql+=" AND lower(f.city) LIKE lower(?)";args.push("%"+city+"%");}
  sql+=" GROUP BY f.id ORDER BY f.name LIMIT 50";const {results}=await env.DB.prepare(sql).bind(...args).all();return json({facilities:results});
 }catch(error){console.error("PupPlus facility lookup failed",error);return json({error:"Could not load facilities. Check the D1 facility migration."},500);}
};
export const onRequestPost:PagesFunction<Env>=async({env,request})=>{
 try{
  const user=await currentUser(env,request);if(!user)return json({error:"Sign in with a facility account to register a facility."},401);
  if(user.account_type!=="facility")return json({error:"Only facility accounts can register facilities."},403);
  const body=await request.json() as Record<string,unknown>;
  const name=String(body.name||"").trim(),address=String(body.address||"").trim(),city=String(body.city||"").trim(),description=String(body.description||"").trim();
  if(name.length<2||name.length>120||address.length<4||address.length>200||city.length<2||city.length>100||description.length>1000)return json({error:"Enter a valid facility name, street address, and city."},400);
  const id=crypto.randomUUID();
  await env.DB.prepare("INSERT INTO facilities(id,owner_id,name,description,address,city,status) VALUES(?,?,?,?,?,?, 'pending')").bind(id,user.id,name,description,address,city).run();
  const facility=await env.DB.prepare("SELECT id,name,description,address,city,status,created_at FROM facilities WHERE id=? AND owner_id=?").bind(id,user.id).first();
  return json({facility},201);
 }catch(error){console.error("PupPlus facility registration failed",error);return json({error:"Could not register this facility. Please try again."},500);}
};

export const onRequestPatch:PagesFunction<Env>=async({env,request})=>{
 try{
  const user=await currentUser(env,request);
  if(!user)return json({error:"Sign in to manage facility settings."},401);
  if(user.account_type!=="facility")return json({error:"Facility accounts only."},403);
  const body=await request.json() as {facilityId?:string;doorCheckinEnabled?:boolean};
  const facilityId=String(body.facilityId||"").trim();
  if(!facilityId||typeof body.doorCheckinEnabled!=="boolean")return json({error:"Choose a facility and a valid check-in setting."},400);
  const result=await env.DB.prepare("UPDATE facilities SET door_checkin_enabled=? WHERE id=? AND owner_id=?").bind(body.doorCheckinEnabled?1:0,facilityId,user.id).run();
  if(!result.meta.changes)return json({error:"Facility not found or you do not have permission to change it."},404);
  return json({updated:true,facilityId,doorCheckinEnabled:body.doorCheckinEnabled});
 }catch(error){
  console.error("PupPlus facility settings update failed",error);
  return json({error:"Could not update facility settings. Please try again."},500);
 }
};
