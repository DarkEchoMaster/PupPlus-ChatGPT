interface Env { DB: D1Database }
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
export const onRequestOptions: PagesFunction = () => new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "Content-Type" } });
export const onRequestGet: PagesFunction<Env> = async ({ env, request }) => {
 try {
  const url = new URL(request.url); const city = url.searchParams.get("city");
  let query = "SELECT g.*, (SELECT COUNT(*) FROM bookings b WHERE b.game_id=g.id AND b.status='confirmed') AS booked FROM games g WHERE g.status='open' AND datetime(replace(g.starts_at,'T',' ')) >= datetime('now')";
  const values: string[] = [];
  if (city) { query += " AND lower(g.city) LIKE lower(?)"; values.push("%"+city+"%"); }
  query += " ORDER BY g.starts_at LIMIT 60";
  const { results } = await env.DB.prepare(query).bind(...values).all();
  return json({ games: results });
 } catch { return json({ error: "Could not load games. Check the D1 database binding and migration." }, 500); }
};
export const onRequestPost: PagesFunction<Env> = async ({ env, request }) => {
 try {
  const body = await request.json() as Record<string, unknown>;
  const required = ["organizerType","organizerId","sport","activityType","title","venue","address","city","startsAt","format","skillLevel","capacity","latitude","longitude"];
  for (const key of required) if (!body[key]) return json({ error: "Missing field: "+key }, 400);
  if (!["player","club"].includes(String(body.organizerType))) return json({ error: "Invalid organizer type" }, 400);
  const startsAt = String(body.startsAt ?? "");
  const startMillis = Date.parse(startsAt);
  if (!Number.isFinite(startMillis) || startMillis <= Date.now()) return json({ error: "Choose a future event date and time. Ticket sales close automatically when the event starts." }, 400);
  const capacity = Number(body.capacity), price = Math.round(Number(body.price ?? 0) * 100);
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 100 || !Number.isFinite(price) || price < 0) return json({ error: "Check capacity and price" }, 400);
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO games (id,organizer_type,organizer_id,sport,activity_type,title,description,venue,address,city,latitude,longitude,starts_at,duration_minutes,format,skill_level,price_cents,capacity) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
   .bind(id,body.organizerType,body.organizerId,body.sport,body.activityType,body.title,body.description ?? "",body.venue,body.address,body.city,Number(body.latitude),Number(body.longitude),body.startsAt,Number(body.durationMinutes ?? 90),body.format,body.skillLevel,price,capacity).run();
  return json({ id, created: true }, 201);
 } catch { return json({ error: "Could not create game. Verify D1 is configured." }, 500); }
};