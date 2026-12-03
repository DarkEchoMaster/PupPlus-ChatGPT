interface Env { DB: D1Database }
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});
export const onRequestGet:PagesFunction<Env>=async({env,request})=>{
 try{
  const url=new URL(request.url);const city=url.searchParams.get("city");
  let sql="SELECT f.id,f.name,f.description,f.address,f.city,COUNT(DISTINCT s.id) AS spaces,COUNT(DISTINCT CASE WHEN r.status='confirmed' AND r.starts_at>=datetime('now') THEN r.id END) AS upcoming_bookings,COUNT(DISTINCT CASE WHEN e.status='published' AND e.starts_at>=datetime('now') THEN e.id END) AS upcoming_events FROM facilities f LEFT JOIN facility_spaces s ON s.facility_id=f.id LEFT JOIN facility_reservations r ON r.facility_id=f.id LEFT JOIN facility_events e ON e.facility_id=f.id WHERE f.status='active'";
  const args:string[]=[];if(city){sql+=" AND lower(f.city) LIKE lower(?)";args.push("%"+city+"%");}
  sql+=" GROUP BY f.id ORDER BY f.name LIMIT 50";
  const {results}=await env.DB.prepare(sql).bind(...args).all();return json({facilities:results});
 }catch{return json({error:"Could not load facilities. Apply migrations through 0003_facilities.sql."},500);}
};
