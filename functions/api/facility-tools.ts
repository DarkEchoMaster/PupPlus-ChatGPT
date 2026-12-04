interface Env { DB: D1Database }
type User={id:string;account_type:string;email:string;name:string};
type Access={facility:{id:string;name:string;owner_id:string;status:string;door_checkin_enabled:number};role:"owner"|"manager"|"checkin"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,"0")).join("");
async function digest(value:string){return hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))}
async function currentUser(env:Env,request:Request):Promise<User|null>{
 const token=(request.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("pupplus_session="))?.slice("pupplus_session=".length);
 if(!token)return null;
 const hash=await digest(token);
 return await env.DB.prepare("SELECT u.id,u.account_type,u.email,COALESCE(u.name,u.display_name) AS name FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime('now')").bind(hash).first<User>();
}
async function access(env:Env,user:User,id:string):Promise<Access|null>{
 const facility=await env.DB.prepare("SELECT id,name,owner_id,status,door_checkin_enabled FROM facilities WHERE id=?").bind(id).first<Access["facility"]>();
 if(!facility)return null;
 if(facility.owner_id===user.id)return {facility,role:"owner"};
 const staff=await env.DB.prepare("SELECT role FROM facility_staff WHERE facility_id=? AND user_id=?").bind(id,user.id).first<{role:"manager"|"checkin"}>();
 return staff?{facility,role:staff.role}:null;
}
const canManage=(a:Access)=>a.role==="owner"||a.role==="manager";
async function facilityData(env:Env,id:string){
 const [facility,spaces,events,reservations,staff,invites,checkins]=await Promise.all([
  env.DB.prepare("SELECT * FROM facilities WHERE id=?").bind(id).first(),
  env.DB.prepare("SELECT id,name,sport,space_type,capacity,hourly_rate_cents,status,created_at FROM facility_spaces WHERE facility_id=? ORDER BY created_at DESC").bind(id).all(),
  env.DB.prepare("SELECT id,title,sport,description,starts_at,capacity,price_cents,status,created_at FROM facility_events WHERE facility_id=? ORDER BY starts_at DESC").bind(id).all(),
  env.DB.prepare("SELECT r.id,r.space_id,r.customer_id,r.starts_at,r.ends_at,r.total_cents,r.status,r.created_at,s.name AS space_name,u.display_name AS customer_name,u.email AS customer_email,ci.checked_in_at FROM facility_reservations r LEFT JOIN facility_spaces s ON s.id=r.space_id LEFT JOIN users u ON u.id=r.customer_id LEFT JOIN facility_checkins ci ON ci.reservation_id=r.id WHERE r.facility_id=? ORDER BY r.starts_at DESC LIMIT 150").bind(id).all(),
  env.DB.prepare("SELECT s.id,s.role,s.created_at,u.display_name,u.email FROM facility_staff s JOIN users u ON u.id=s.user_id WHERE s.facility_id=? ORDER BY s.created_at DESC").bind(id).all(),
  env.DB.prepare("SELECT id,email,role,expires_at,created_at FROM facility_staff_invites WHERE facility_id=? AND accepted_at IS NULL AND expires_at>datetime('now') ORDER BY created_at DESC").bind(id).all(),
  env.DB.prepare("SELECT b.id AS booking_id,g.title AS game_title,g.starts_at,g.venue,u.display_name AS attendee_name,u.email,b.status,ci.checked_in_at FROM bookings b JOIN games g ON g.id=b.game_id JOIN users u ON u.id=b.player_id LEFT JOIN facility_checkins ci ON ci.booking_id=b.id WHERE (lower(g.venue)=lower((SELECT name FROM facilities WHERE id=?)) OR lower(g.address)=lower((SELECT address FROM facilities WHERE id=?))) AND g.starts_at>=datetime('now','-1 day') AND g.starts_at<=datetime('now','+14 day') AND b.status='confirmed' ORDER BY g.starts_at,b.created_at").bind(id,id).all()
 ]);
 return {facility,spaces:spaces.results,events:events.results,reservations:reservations.results,staff:staff.results,invites:invites.results,checkins:checkins.results};
}
export const onRequestGet:PagesFunction<Env>=async({env,request})=>{
 try{
  const user=await currentUser(env,request);if(!user)return json({error:"Sign in to access facility management."},401);
  const url=new URL(request.url),id=url.searchParams.get("facilityId")||"";
  if(url.searchParams.get("mine")==="1"){
   const {results}=await env.DB.prepare("SELECT f.id,f.name,f.description,f.address,f.city,f.phone,f.email,f.website,f.status,f.door_checkin_enabled,f.banner_data_url,f.opening_hours,f.timezone,f.policies,f.amenities,'owner' AS staff_role FROM facilities f WHERE f.owner_id=? UNION ALL SELECT f.id,f.name,f.description,f.address,f.city,f.phone,f.email,f.website,f.status,f.door_checkin_enabled,f.banner_data_url,f.opening_hours,f.timezone,f.policies,f.amenities,s.role AS staff_role FROM facilities f JOIN facility_staff s ON s.facility_id=f.id WHERE s.user_id=? ORDER BY name").bind(user.id,user.id).all();
   return json({facilities:results});
  }
  if(!id)return json({error:"Choose a facility."},400);
  const a=await access(env,user,id);if(!a)return json({error:"Facility not found or access denied."},404);
  const data=await facilityData(env,id);
  return json({...data,staff:a.role==="checkin"?[]:data.staff,invites:a.role==="checkin"?[]:data.invites,role:a.role});
 }catch(error){console.error("Facility dashboard lookup failed",error);return json({error:"Could not load facility dashboard."},500);}
};
export const onRequestPost:PagesFunction<Env>=async({env,request})=>{
 try{
  const user=await currentUser(env,request);if(!user)return json({error:"Sign in to manage this facility."},401);
  const body=await request.json() as Record<string,any>;
  const action=String(body.action||"");
  if(action==="accept_invite"){
   const token=String(body.token||"").trim();if(token.length<20)return json({error:"This staff invitation link is invalid."},400);
   const invite=await env.DB.prepare("SELECT id,facility_id,email,role FROM facility_staff_invites WHERE token_hash=? AND accepted_at IS NULL AND expires_at>datetime('now')").bind(await digest(token)).first<{id:string;facility_id:string;email:string;role:"manager"|"checkin"}>();
   if(!invite)return json({error:"This invitation has expired or has already been used."},404);
   if(invite.email.toLowerCase()!==user.email.toLowerCase())return json({error:"Sign in using the email address this invitation was sent to."},403);
   await env.DB.prepare("INSERT OR IGNORE INTO facility_staff(id,facility_id,user_id,role) VALUES(?,?,?,?)").bind(crypto.randomUUID(),invite.facility_id,user.id,invite.role).run();
   await env.DB.prepare("UPDATE facility_staff_invites SET accepted_at=CURRENT_TIMESTAMP WHERE id=?").bind(invite.id).run();
   return json({accepted:true,facilityId:invite.facility_id});
  }
  const facilityId=String(body.facilityId||"").trim();if(!facilityId)return json({error:"Select a facility first."},400);
  const a=await access(env,user,facilityId);if(!a)return json({error:"Facility not found or access denied."},404);
  if(action==="check_in_booking"||action==="check_in_reservation"||action==="undo_checkin"){
   if(a.facility.door_checkin_enabled!==1)return json({error:"Door check-in is disabled in this facility's settings."},403);
   if(action==="check_in_booking"){
    const bookingId=String(body.bookingId||"");
    const b=await env.DB.prepare("SELECT b.id FROM bookings b JOIN games g ON g.id=b.game_id WHERE b.id=? AND b.status='confirmed' AND (lower(g.venue)=lower(?) OR lower(g.address)=lower(?))").bind(bookingId,a.facility.name,(await env.DB.prepare("SELECT address FROM facilities WHERE id=?").bind(facilityId).first<{address:string}>())?.address||"").first();
    if(!b)return json({error:"Confirmed booking not found for this facility."},404);
    await env.DB.prepare("INSERT OR IGNORE INTO facility_checkins(id,facility_id,booking_id,checked_in_by) VALUES(?,?,?,?)").bind(crypto.randomUUID(),facilityId,bookingId,user.id).run();
   }else if(action==="check_in_reservation"){
    const reservationId=String(body.reservationId||"");
    const r=await env.DB.prepare("SELECT id FROM facility_reservations WHERE id=? AND facility_id=? AND status='confirmed'").bind(reservationId,facilityId).first();
    if(!r)return json({error:"Confirmed reservation not found."},404);
    await env.DB.prepare("INSERT OR IGNORE INTO facility_checkins(id,facility_id,reservation_id,checked_in_by) VALUES(?,?,?,?)").bind(crypto.randomUUID(),facilityId,reservationId,user.id).run();
   }else{
    if(!canManage(a))return json({error:"Only a facility manager can reverse a check-in."},403);
    if(body.bookingId)await env.DB.prepare("DELETE FROM facility_checkins WHERE facility_id=? AND booking_id=?").bind(facilityId,String(body.bookingId)).run();
    if(body.reservationId)await env.DB.prepare("DELETE FROM facility_checkins WHERE facility_id=? AND reservation_id=?").bind(facilityId,String(body.reservationId)).run();
   }
   return json({updated:true});
  }
  if(!canManage(a))return json({error:"Your staff role does not have permission to change facility settings."},403);
  if(action==="create_space"){
   const name=String(body.name||"").trim(),sport=String(body.sport||"").trim(),spaceType=String(body.spaceType||"court"),capacity=Number(body.capacity||10),rate=Math.round(Number(body.hourlyRate||0)*100);
   if(name.length<2||name.length>100||sport.length<2||sport.length>60||!["court","field","studio","pool","other"].includes(spaceType)||!Number.isInteger(capacity)||capacity<1||capacity>1000||!Number.isFinite(rate)||rate<0||rate>1000000)return json({error:"Enter a valid space name, sport, capacity, and hourly rate."},400);
   const id=crypto.randomUUID();await env.DB.prepare("INSERT INTO facility_spaces(id,facility_id,name,sport,space_type,capacity,hourly_rate_cents) VALUES(?,?,?,?,?,?,?)").bind(id,facilityId,name,sport,spaceType,capacity,rate).run();return json({created:true,id},201);
  }
  if(action==="create_event"){
   const title=String(body.title||"").trim(),sport=String(body.sport||"").trim(),description=String(body.description||"").trim(),startsAt=String(body.startsAt||"").trim(),capacity=Number(body.capacity||20),price=Math.round(Number(body.price||0)*100);
   if(title.length<3||title.length>120||sport.length<2||sport.length>60||!Number.isFinite(Date.parse(startsAt))||Date.parse(startsAt)<=Date.now()||!Number.isInteger(capacity)||capacity<1||capacity>5000||!Number.isFinite(price)||price<0||price>1000000)return json({error:"Enter a valid event title, sport, future date, capacity, and price."},400);
   const id=crypto.randomUUID();await env.DB.prepare("INSERT INTO facility_events(id,facility_id,title,sport,description,starts_at,capacity,price_cents,status) VALUES(?,?,?,?,?,?,?,?,'published')").bind(id,facilityId,title,sport,description,startsAt,capacity,price).run();return json({created:true,id},201);
  }
  if(action==="update_facility"){
   const name=String(body.name||"").trim(),address=String(body.address||"").trim(),city=String(body.city||"").trim(),description=String(body.description||"").trim(),phone=String(body.phone||"").trim(),email=String(body.email||"").trim(),website=String(body.website||"").trim(),banner=String(body.bannerDataUrl??"");
   if(name.length<2||name.length>120||address.length<4||address.length>200||city.length<2||city.length>100||description.length>2000||phone.length>40||email.length>254||website.length>300)return json({error:"Check the facility profile fields and try again."},400);
   if(banner&&(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(banner)||banner.length>1000000))return json({error:"Use a PNG, JPG, or WebP banner smaller than about 750 KB."},400);
   await env.DB.prepare("UPDATE facilities SET name=?,address=?,city=?,description=?,phone=?,email=?,website=?,banner_data_url=? WHERE id=?").bind(name,address,city,description,phone,email,website,banner,facilityId).run();
   return json({updated:true});
  }
  if(action==="update_settings"){
   const hours=String(body.openingHours||"").slice(0,2000),timezone=String(body.timezone||"America/New_York"),policies=String(body.policies||"").slice(0,4000),amenities=String(body.amenities||"").slice(0,2000),door=body.doorCheckinEnabled;
   if(typeof door!=="boolean"||timezone.length>80)return json({error:"Choose valid facility settings."},400);
   await env.DB.prepare("UPDATE facilities SET opening_hours=?,timezone=?,policies=?,amenities=?,door_checkin_enabled=? WHERE id=?").bind(hours,timezone,policies,amenities,door?1:0,facilityId).run();return json({updated:true});
  }
  if(action==="update_space"){
   const id=String(body.id||""),name=String(body.name||"").trim(),sport=String(body.sport||"").trim(),status=String(body.status||"active"),capacity=Number(body.capacity),rate=Math.round(Number(body.hourlyRate)*100);
   if(!["active","maintenance","inactive"].includes(status)||name.length<2||sport.length<2||!Number.isInteger(capacity)||capacity<1||!Number.isFinite(rate)||rate<0)return json({error:"Check the space details."},400);
   const r=await env.DB.prepare("UPDATE facility_spaces SET name=?,sport=?,capacity=?,hourly_rate_cents=?,status=? WHERE id=? AND facility_id=?").bind(name,sport,capacity,rate,status,id,facilityId).run();if(!r.meta.changes)return json({error:"Space not found."},404);return json({updated:true});
  }
  if(action==="update_event"){
   const id=String(body.id||""),title=String(body.title||"").trim(),description=String(body.description||"").trim(),startsAt=String(body.startsAt||""),capacity=Number(body.capacity),price=Math.round(Number(body.price)*100),status=String(body.status||"published");
   if(!["draft","published","cancelled"].includes(status)||title.length<3||!Number.isFinite(Date.parse(startsAt))||!Number.isInteger(capacity)||capacity<1||!Number.isFinite(price)||price<0)return json({error:"Check the event details."},400);
   const r=await env.DB.prepare("UPDATE facility_events SET title=?,description=?,starts_at=?,capacity=?,price_cents=?,status=? WHERE id=? AND facility_id=?").bind(title,description,startsAt,capacity,price,status,id,facilityId).run();if(!r.meta.changes)return json({error:"Event not found."},404);return json({updated:true});
  }
  if(action==="reservation_status"){
   const id=String(body.id||""),status=String(body.status||"");
   if(!["pending","confirmed","cancelled","completed"].includes(status))return json({error:"Invalid reservation status."},400);
   const r=await env.DB.prepare("UPDATE facility_reservations SET status=? WHERE id=? AND facility_id=?").bind(status,id,facilityId).run();if(!r.meta.changes)return json({error:"Reservation not found."},404);return json({updated:true});
  }
  if(action==="invite_staff"){
   const email=String(body.email||"").trim().toLowerCase(),role=String(body.role||"checkin");
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!["manager","checkin"].includes(role))return json({error:"Enter a valid employee email and role."},400);
   const existing=await env.DB.prepare("SELECT id FROM users WHERE lower(email)=?").bind(email).first<{id:string}>();
   if(existing){const linked=await env.DB.prepare("SELECT id FROM facility_staff WHERE facility_id=? AND user_id=?").bind(facilityId,existing.id).first();if(linked)return json({error:"That person is already on this facility team."},409);}
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,"0")).join("");
   const id=crypto.randomUUID();await env.DB.prepare("INSERT INTO facility_staff_invites(id,facility_id,email,role,token_hash,expires_at) VALUES(?,?,?,?,?,datetime('now','+7 days'))").bind(id,facilityId,email,role,await digest(token)).run();
   return json({created:true,inviteUrl:new URL("/facilities?staffInvite="+encodeURIComponent(token),request.url).toString(),expiresInDays:7},201);
  }
  if(action==="remove_staff"){
   const id=String(body.id||"");const r=await env.DB.prepare("DELETE FROM facility_staff WHERE id=? AND facility_id=?").bind(id,facilityId).run();if(!r.meta.changes)return json({error:"Employee not found."},404);return json({removed:true});
  }
  if(action==="cancel_invite"){
   const id=String(body.id||"");await env.DB.prepare("DELETE FROM facility_staff_invites WHERE id=? AND facility_id=? AND accepted_at IS NULL").bind(id,facilityId).run();return json({removed:true});
  }
  return json({error:"Unknown facility action."},400);
 }catch(error){console.error("Facility management action failed",error);return json({error:"Could not save this facility change."},500);}
};