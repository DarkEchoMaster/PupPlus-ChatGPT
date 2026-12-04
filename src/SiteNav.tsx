import { useEffect, useState } from "react";
import { Footprints, Plus, Menu, X } from "lucide-react";
type SessionUser={id:string;name:string;email:string;account_type:string};
export function SiteNav(){
 const [user,setUser]=useState<SessionUser|null>(null);
 const [ready,setReady]=useState(false);
 const [mobile,setMobile]=useState(false);
 useEffect(()=>{let live=true;const load=()=>fetch("/api/auth/me",{credentials:"same-origin",cache:"no-store"}).then(async r=>r.ok?await r.json() as {user?:SessionUser}:null).then(d=>{if(live){setUser(d?.user||null);setReady(true)}}).catch(()=>{if(live){setUser(null);setReady(true)}});load();const refresh=()=>load();window.addEventListener("focus",refresh);return()=>{live=false;window.removeEventListener("focus",refresh)}},[]);
 async function signOut(){const r=await fetch("/api/auth/logout",{method:"POST",credentials:"same-origin"});if(r.ok){setUser(null);window.location.assign("/")}}
 return <header className="nav"><a className="brand" href="/" aria-label="PupPlus home"><span className="brand-mark"><Footprints size={21}/></span><span>PUP<span>PLUS</span></span></a><nav className={mobile?"nav-links open":"nav-links"}><a href="/#discover" onClick={()=>setMobile(false)}>Discover</a><a href="/sports" onClick={()=>setMobile(false)}>Sports</a><a href="/training" onClick={()=>setMobile(false)}>Training</a><a href={user?.account_type==="facility"?"/facilities":"/login?type=facility&next=%2Ffacilities"} onClick={()=>setMobile(false)}>Facilities</a><a className="mobile-login-link" href={user?"/profile":"/login?next=%2Fprofile"} onClick={()=>setMobile(false)}>{user?.name|| (ready?"Sign in":"Account")}</a><button className="mobile-create-link" onClick={()=>{setMobile(false);window.location.assign("/host")}}><Plus size={16}/> Create a game</button></nav><div className="nav-actions">{user?<><a className="login-btn" href="/profile">{user.name}</a><button className="login-btn" onClick={signOut}>Sign out</button></>:<a className="login-btn" href="/login?next=%2Fprofile">{ready?"Sign in":"Account"}</a>}<button className="nav-cta" onClick={()=>window.location.assign("/host")}><Plus size={16}/> Create a game</button></div><button className="menu-btn" onClick={()=>setMobile(!mobile)} aria-label={mobile?"Close menu":"Open menu"} aria-expanded={mobile}>{mobile?<X/>:<Menu/>}</button></header>;
}

