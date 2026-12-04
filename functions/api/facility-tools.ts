interface Env { DB: D1Database }
type User={id:string;account_type:string};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,"0")).join("");
async function currentUser(env:Env,request:Request):Promise<User|null>{
 const token=(request.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("pupplus_session="))?.slice("pupplus_session=".length);
 if(!token)return null;
 const hash=hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
 return await env.DB.prepare("SELECT u.id,u.account_type FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime('now')").bind(hash).first<User>();
}
async function ownedFacility(env:Env,user:User,id:string){
 return await env.DB.prepare("SELECT id,name,status FROM facilities WHERE id=? AND owner_id=?").bind(id,user.id).first<{id:string;name:string;status:string}>();
}
export const onRequestGet:PagesFunction<Env>=async({env,request})=>{
 try{
  const user=await currentUser(env,request);if(!user)return json({error:"Sign in to manage this facility."},401);
  if(user.account_type!=="facility")return json({error:"Facility accounts only."},403);
  const id=new URL(request.url).searchParams.get("facilityId")||"";
  const facility=await ownedFacility(env,user,id);if(!facility)return json({error:"Facility not found or access denied."},404);
  const [spaces,events,reservations]=await Promise.all([
   env.DB.prepare("SELECT id,name,sport,space_type,capacity,hourly_rate_cents,status,created_at FROM facility_spaces WHERE facility_id=? ORDER BY created_at DESC").bind(id).all(),
   env.DB.prepare("SELECT id,title,sport,description,starts_at,capacity,price_cents,status,created_at FROM facility_events WHERE facility_id=? ORDER BY starts_at DESC").bind(id).all(),
   env.DB.prepare("SELECT r.id,r.space_id,r.customer_id,r.starts_at,r.ends_at,r.total_cents,r.status,r.created_at,s.name AS space_name,u.display_name AS customer_name,u.email AS customer_email FROM facility_reservations r LEFT JOIN facility_spaces s ON s.id=r.space_id LEFT JOIN users u ON u.id=r.customer_id WHERE r.facility_id=? ORDER BY r.starts_at DESC LIMIT 100").bind(id).all()
  ]);
  return json({facility,spaces:spaces.results,events:events.results,reservations:reservations.results});
 }catch(error){console.error("Facility dashboard lookup failed",error);return json({error:"Could not load facility dashboard."},500);}
};
export const onRequestPost:PagesFunction<Env>=async({env,request})=>{
 try{
  const user=await currentUser(env,request);if(!user)return json({error:"Sign in to manage this facility."},401);
  if(user.account_type!=="facility")return json({error:"Facility accounts only."},403);
  const body=await request.json() as Record<string,unknown>;
  const facilityId=String(body.facilityId||"").trim(),action=String(body.action||"");
  if(!facilityId)return json({error:"Select a facility first."},400);
  const facility=await ownedFacility(env,user,facilityId);if(!facility)return json({error:"Facility not found or access denied."},404);
  if(action==="create_space"){
   const name=String(body.name||"").trim(),sport=String(body.sport||"").trim(),spaceType=String(body.spaceType||"court"),capacity=Number(body.capacity||10),rate=Math.round(Number(body.hourlyRate||0)*100);
   if(name.length<2||name.length>100||sport.length<2||sport.length>60||!Number.isInteger(capacity)||capacity<1||capacity>1000||!Number.isFinite(rate)||rate<0||rate>1000000)return json({error:"Enter a valid space name, sport, capacity, and hourly rate."},400);
   const id=crypto.randomUUID();
   await env.DB.prepare("INSERT INTO facility_spaces(id,facility_id,name,sport,space_type,capacity,hourly_rate_cents) VALUES(?,?,?,?,?,?,?)").bind(id,facilityId,name,sport,spaceType,capacity,rate).run();
   return json({created:true,id},201);
  }
  if(action==="create_event"){
   const title=String(body.title||"").trim(),sport=String(body.sport||"").trim(),description=String(body.description||"").trim(),startsAt=String(body.startsAt||"").trim(),capacity=Number(body.capacity||20),price=Math.round(Number(body.price||0)*100);
   if(title.length<3||title.length>120||sport.length<2||sport.length>60||!Number.isFinite(Date.parse(startsAt))||Date.parse(startsAt)<=Date.now()||!Number.isInteger(capacity)||capacity<1||capacity>5000||!Number.isFinite(price)||price<0||price>1000000)return json({error:"Enter a valid event title, sport, future date, capacity, and price."},400);
   const id=crypto.randomUUID();
   await env.DB.prepare("INSERT INTO facility_events(id,facility_id,title,sport,description,starts_at,capacity,price_cents,status) VALUES(?,?,?,?,?,?,?,?,'published')").bind(id,facilityId,title,sport,description,startsAt,capacity,price).run();
   return json({created:true,id},201);
  }
  return json({error:"Unknown facility action."},400);
 }catch(error){console.error("Facility dashboard action failed",error);return json({error:"Could not save this facility change."},500);}
};
