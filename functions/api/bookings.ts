interface Env { DB: D1Database }
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
export const onRequestPost: PagesFunction<Env> = async ({ env, request }) => {
 try {
  const { gameId, playerId } = await request.json() as { gameId: string; playerId: string };
  if (!gameId || !playerId) return json({ error: "gameId and playerId are required" }, 400);
  const game = await env.DB.prepare("SELECT capacity,status FROM games WHERE id=?").bind(gameId).first<{capacity:number;status:string}>();
  if (!game || game.status !== "open") return json({ error: "This game is not available" }, 404);
  const id = crypto.randomUUID();
  const result = await env.DB.prepare("INSERT INTO bookings (id,game_id,player_id,status) SELECT ?,?,?, 'confirmed' WHERE (SELECT COUNT(*) FROM bookings WHERE game_id=? AND status='confirmed') < ?")
   .bind(id,gameId,playerId,gameId,game.capacity).run();
  if (!result.meta.changes) return json({ error: "Game is full or you already booked" }, 409);
  await env.DB.prepare("UPDATE games SET status='full' WHERE id=? AND (SELECT COUNT(*) FROM bookings WHERE game_id=? AND status='confirmed') >= capacity").bind(gameId,gameId).run();
  return json({ bookingId:id, status:"confirmed" },201);
 } catch { return json({ error: "Could not reserve this spot" },500); }
};