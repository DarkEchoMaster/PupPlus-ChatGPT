interface Env { DB: D1Database }
type UserRow = { id:string };
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,"0")).join("");
async function currentUser(env:Env,request:Request):Promise<UserRow|null>{
 const token=(request.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("pupplus_session="))?.slice("pupplus_session=".length);
 if(!token)return null;
 const hash=hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
 return await env.DB.prepare("SELECT u.id FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime('now')").bind(hash).first<UserRow>();
}
export const onRequestPost:PagesFunction<Env>=async({env,request})=>{
 try{
  const user=await currentUser(env,request);if(!user)return json({error:"Sign in to purchase a ticket."},401);
  const body=await request.json() as {gameId?:string};const gameId=String(body.gameId||"").trim();if(!gameId)return json({error:"An event must be selected."},400);
  const game=await env.DB.prepare("SELECT id,title,sport,activity_type,venue,address,city,starts_at,duration_minutes,price_cents,capacity,status FROM games WHERE id=?").bind(gameId).first<any>();
  if(!game||game.status==="cancelled"||game.status==="completed")return json({error:"This event is no longer available."},404);
  if(!game.starts_at||!Number.isFinite(Date.parse(String(game.starts_at)))||Date.parse(String(game.starts_at))<=Date.now())return json({error:"Ticket sales have closed because this event has started or passed."},410);
  if(Number(game.price_cents)>0)return json({error:"Paid ticket checkout is not enabled yet. Online payment processing must be connected before this event can accept paid purchases."},503);
  const existing=await env.DB.prepare("SELECT id,status FROM bookings WHERE game_id=? AND player_id=? AND status IN ('confirmed','pending')").bind(gameId,user.id).first<{id:string;status:string}>();
  if(existing)return json({bookingId:existing.id,gameId,status:existing.status,game});
  if(game.status!=="open")return json({error:"This event is full or closed."},409);
  const bookingId=crypto.randomUUID();
  const result=await env.DB.prepare("INSERT INTO bookings (id,game_id,player_id,status) SELECT ?,?,?, 'confirmed' WHERE EXISTS (SELECT 1 FROM games WHERE id=? AND status='open' AND datetime(replace(starts_at,'T',' '))>datetime('now')) AND (SELECT COUNT(*) FROM bookings WHERE game_id=? AND status='confirmed') < ?").bind(bookingId,gameId,user.id,gameId,gameId,game.capacity).run();
  if(!result.meta.changes)return json({error:"Tickets are no longer available. The event may have started or sold out."},409);
  await env.DB.prepare("UPDATE games SET status='full' WHERE id=? AND (SELECT COUNT(*) FROM bookings WHERE game_id=? AND status='confirmed')>=capacity").bind(gameId,gameId).run();
  return json({bookingId,gameId,status:"confirmed",game},201);
 }catch{return json({error:"Could not complete the ticket purchase. Please try again."},500)}
};