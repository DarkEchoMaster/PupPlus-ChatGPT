interface Env { DB: D1Database }
type UserRow = { id:string; name:string; email:string; account_type:string };
const json=(data:unknown,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store",...headers}});
const bytes=(n:number)=>crypto.getRandomValues(new Uint8Array(n));
const hex=(b:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(b instanceof ArrayBuffer?b:b.buffer)).map(x=>x.toString(16).padStart(2,"0")).join("");
const digest=async(value:string)=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)));
async function passwordHash(password:string,salt:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);return hex(await crypto.subtle.deriveBits({name:"PBKDF2",salt:Uint8Array.from(salt.match(/../g)!.map(x=>parseInt(x,16))),iterations:100000,hash:"SHA-256"},key,256));}
function cookie(request:Request){return (request.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("pupplus_session="))?.slice("pupplus_session=".length)||""}
async function currentUser(env:Env,request:Request):Promise<UserRow|null>{const token=cookie(request);if(!token)return null;const hash=await digest(token);return await env.DB.prepare("SELECT u.id,u.name,u.email,u.account_type FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime('now')").bind(hash).first<UserRow>()}
async function issueSession(env:Env,userId:string){const token=hex(bytes(32));const id=crypto.randomUUID();await env.DB.prepare("INSERT INTO user_sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+30 days'))").bind(id,userId,await digest(token)).run();return "pupplus_session="+token+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000"}
export const onRequestGet:PagesFunction<Env>=async({env,request})=>{try{const user=await currentUser(env,request);return user?json({authenticated:true,user}):json({authenticated:false},401)}catch{return json({error:"Authentication service unavailable."},503)}};
export const onRequestPost:PagesFunction<Env>=async({env,request,params})=>{
 const action=String(params.action||"");
 if(action==="logout"){try{const token=cookie(request);if(token)await env.DB.prepare("DELETE FROM user_sessions WHERE token_hash=?").bind(await digest(token)).run();return json({success:true},200,{"set-cookie":"pupplus_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"})}catch{return json({error:"Could not sign out."},500)}}
 if(action!=="register"&&action!=="login")return json({error:"Unknown authentication action."},404);
 try{
  const body=await request.json() as Record<string,unknown>;
  const email=String(body.email||"").trim().toLowerCase();
  const password=String(body.password||"");
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return json({error:"Enter a valid email address."},400);
  if(password.length<10||password.length>128)return json({error:"Password must be between 10 and 128 characters."},400);
  let user:UserRow|null=null;
  if(action==="register"){
   const name=String(body.name||"").trim();
   const accountType=body.accountType==="facility"?"facility":"player";
   if(name.length<2||name.length>80)return json({error:"Enter your name (2–80 characters)."},400);
   const salt=hex(bytes(16));const hash=await passwordHash(password,salt);const id=crypto.randomUUID();
   try{await env.DB.prepare("INSERT INTO users(id,name,email,password_hash,password_salt,account_type,display_name,role) VALUES(?,?,?,?,?,?,?,?)").bind(id,name,email,hash,salt,accountType,name,accountType==="facility"?"club":"player").run()}
   catch(error){
    const message=error instanceof Error?error.message:String(error);
    if(/unique constraint|users\.email/i.test(message))return json({error:"An account with that email already exists. Try signing in instead."},409);
    console.error("PupPlus registration insert failed:",message);
    throw error;
   }
   user={id,name,email,account_type:accountType};
  }else{
   const row=await env.DB.prepare("SELECT id,name,email,password_hash,password_salt,account_type FROM users WHERE email=? COLLATE NOCASE").bind(email).first<UserRow&{password_hash:string;password_salt:string}>();
   if(!row||await passwordHash(password,row.password_salt)!==row.password_hash)return json({error:"Email or password is incorrect."},401);
   user={id:row.id,name:row.name,email:row.email,account_type:row.account_type};
  }
  const setCookie=await issueSession(env,user.id);
  return json({success:true,user:{id:user.id,name:user.name,email:user.email,accountType:user.account_type}},200,{"set-cookie":setCookie});
 }catch(error){
  const detail=error instanceof Error?error.message:String(error);
  console.error("PupPlus authentication request failed:",detail);
  return json({error:action==="register"?"Account creation failed. Please try again. ("+detail+")":"Sign-in is temporarily unavailable. Please try again."},503);
 }
};
