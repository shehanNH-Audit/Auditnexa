import { useState, useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({ ssr: false, component: AuthPage });
function AuthPage() {
 const navigate=useNavigate();
 const [mode,setMode]=useState<"login"|"forgot"|"reset">("login");
 const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [confirm,setConfirm]=useState("");const [busy,setBusy]=useState(false);
 const [recoveryReady,setRecoveryReady]=useState(false);
 const [recoveryError,setRecoveryError]=useState("");
 useEffect(() => {
  let active = true;
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const isRecovery = query.get("mode") === "reset" || query.get("mode") === "change" ||
    query.get("type") === "recovery" || hash.get("type") === "recovery" ||
    Boolean(query.get("code") && query.get("mode") === "reset");
  if (isRecovery) setMode("reset");
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
   if (!active) return;
   if (event === "PASSWORD_RECOVERY") { setMode("reset"); setRecoveryReady(true); setRecoveryError(""); }
  });
  async function initializeRecovery() {
   if (!isRecovery) return;
   try {
    const authError = query.get("error_description") || hash.get("error_description");
    if (authError) throw new Error(authError.replace(/\+/g, " "));
    const code = query.get("code");
    if (code) {
     const { error } = await supabase.auth.exchangeCodeForSession(code);
     if (error) throw error;
     // Remove the one-time authorization code from browser history.
     window.history.replaceState(null, "", "/auth?mode=reset");
    }
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session) throw new Error("This reset link is expired or invalid. Request a new password-reset email.");
    if (active) { setRecoveryReady(true); setRecoveryError(""); }
   } catch (err) {
    if (active) setRecoveryError(err instanceof Error ? err.message : "Password recovery failed. Request a new link.");
   }
  }
  void initializeRecovery();
  return () => { active = false; subscription.unsubscribe(); };
 }, []);
 async function submit(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);
 try {
  if(mode==="login"){
   const {error}=await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password});
   if(error)throw error;
   navigate({to:"/dashboard",replace:true});
  }else if(mode==="forgot"){
   const {error}=await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(),{redirectTo:`${window.location.origin}/auth?mode=reset`});
   if(error)throw error;
   toast.success("If this address is registered, a reset link will arrive shortly.");setMode("login");
  }else{
   if(!recoveryReady)throw new Error("Open a valid password-reset email link before setting a password.");
   if(password.length<12)throw new Error("Use at least 12 characters.");
   if(password!==confirm)throw new Error("Passwords do not match.");
   const {error}=await supabase.auth.updateUser({password});if(error)throw error;
   await supabase.auth.signOut();toast.success("Password updated. Please sign in with your new password.");setPassword("");setConfirm("");setRecoveryReady(false);setMode("login");window.history.replaceState(null,"","/auth");
  }
 }catch(err){toast.error(err instanceof Error?err.message:"Unable to complete request.")}finally{setBusy(false)}
 }
 return <div className="flex min-h-screen items-center justify-center bg-sidebar px-4 py-10"><div className="w-full max-w-md"><div className="mb-6 flex items-center gap-2 text-sidebar-foreground"><img src="/branding/auditnexa-icon.png" alt="AuditNexa" className="size-12"/><div><p className="font-semibold">AuditNexa</p><p className="text-xs">Enterprise Audit Management Platform</p></div></div><div className="data-panel p-7"><h1 className="text-lg font-semibold">{mode==="login"?"Sign in":mode==="forgot"?"Forgot password":"Set new password"}</h1>{mode==="reset" && recoveryError && <p role="alert" className="mt-4 text-sm text-destructive">{recoveryError} <button type="button" className="underline" onClick={()=>{setMode("forgot");setRecoveryError("");window.history.replaceState(null,"","/auth");}}>Request a new link</button></p>}<form onSubmit={submit} className="mt-6 space-y-4">{mode!=="reset"&&<div><Label htmlFor="email">Email address</Label><Input id="email" type="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></div>}{mode!=="forgot"&&<div><Label htmlFor="password">{mode==="reset"?"New password":"Password"}</Label><Input id="password" type="password" minLength={mode==="reset"?12:undefined} required value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode==="reset"?"new-password":"current-password"}/></div>}{mode==="reset"&&<div><Label htmlFor="confirm">Confirm new password</Label><Input id="confirm" type="password" required value={confirm} onChange={e=>setConfirm(e.target.value)}/></div>}<Button type="submit" className="w-full" disabled={busy || (mode==="reset" && !recoveryReady)}>{busy?"Please wait…":mode==="login"?"Sign in":mode==="forgot"?"Send reset link":"Save new password"}</Button></form><button className="mt-4 text-sm text-muted-foreground hover:text-foreground" onClick={()=>setMode(mode==="login"?"forgot":"login")}>{mode==="login"?"Forgot password?":"Back to sign in"}</button></div><p className="mt-5 text-center text-xs text-sidebar-foreground/70">Developed by Shehan Wijesinghe</p></div></div>;
}
