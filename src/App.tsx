import { FormEvent, useEffect, useMemo, useState } from "react";
import { Activity, Bell, BriefcaseBusiness, CalendarDays, ChartNoAxesCombined, ChevronDown, Clock3, CreditCard, LayoutDashboard, LogOut, MapPin, Menu, Paintbrush, Search, Settings, ShieldCheck, Users, Wallet, Plus, Download, Pencil, Power, X, RefreshCw, UserPlus, KeyRound, Camera, Eye, Trash2 } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { supabaseConfigured, supabase } from "./lib/supabase";

type Section = "Overview" | "Workers" | "Attendance" | "Leave" | "Sites" | "Advances" | "Weekly payroll" | "Payments";
const items = [["Overview", LayoutDashboard],["Workers",Users],["Attendance",CalendarDays],["Leave",CalendarDays],["Sites",MapPin],["Advances",Wallet],["Weekly payroll",ChartNoAxesCombined],["Payments",CreditCard]] as const;
const indiaDate = () => new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const dateDaysAgo = (days:number) => { const d=new Date(); d.setDate(d.getDate()-days); return d.toISOString().slice(0,10); };
const WORKER_HISTORY_FROM = dateDaysAgo(90);
const ADMIN_HISTORY_FROM = dateDaysAgo(365);
type Profile = {id:string;full_name:string;email:string|null;role:"admin"|"worker";is_active:boolean};
type Worker = {id:string;worker_code:string;full_name:string;phone:string|null;joining_date:string|null;is_active:boolean;profile_id:string|null;daily_salary:number|null;site_id:string|null;site_name:string|null};
type Site = {id:string;site_name:string;address:string|null;is_active:boolean};
type AttendanceRow = {id:string;worker_id:string;site_id:string|null;punch_in:string|null;punch_out:string|null;punch_in_photo:string|null;punch_out_photo:string|null;attendance_status:string;total_minutes:number|null;is_admin_corrected:boolean;created_at:string};
type AttendanceView = AttendanceRow & {worker_name:string;worker_code:string;site_name:string};

export default function App() {
 const [session,setSession]=useState<Session|null>(null),[profile,setProfile]=useState<Profile|null>(null),[checking,setChecking]=useState(true);
 const [authError,setAuthError]=useState(""),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[busy,setBusy]=useState(false);
 const [loginMode,setLoginMode]=useState<"admin"|"worker">("admin"),[workerCode,setWorkerCode]=useState(""),[workerPin,setWorkerPin]=useState("");
 const [workerData,setWorkerData]=useState<any>(null),[workerLoading,setWorkerLoading]=useState(false),[workerError,setWorkerError]=useState("");
 const [section,setSection]=useState<Section>("Overview"),[query,setQuery]=useState(""),[mobileOpen,setMobileOpen]=useState(false);
 const [workers,setWorkers]=useState<Worker[]>([]),[sites,setSites]=useState<Site[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [attendance,setAttendance]=useState<AttendanceView[]>([]);
 const [payrollRows,setPayrollRows]=useState<any[]>([]),[paymentRows,setPaymentRows]=useState<any[]>([]),[advanceRows,setAdvanceRows]=useState<any[]>([]);
 const [payrollWeek,setPayrollWeek]=useState(()=>{const d=new Date();const day=(d.getDay()+6)%7;d.setDate(d.getDate()-day);return d.toISOString().slice(0,10);});
 const [payrollBusy,setPayrollBusy]=useState(false),[paymentModal,setPaymentModal]=useState<any|null>(null);
 const [paymentForm,setPaymentForm]=useState({amount:"",payment_method:"upi",transaction_reference:"",paid_at:new Date().toISOString().slice(0,16)});
 const [advanceModal,setAdvanceModal]=useState(false),[advanceForm,setAdvanceForm]=useState({worker_id:"",amount:"",payment_method:"cash",advance_date:new Date().toISOString().slice(0,10),notes:""});
 const [attendanceDate,setAttendanceDate]=useState(new Date().toISOString().slice(0,10));
 const [attendanceWorker,setAttendanceWorker]=useState("all");
 const [attendanceStatus,setAttendanceStatus]=useState("all");
 const [evidence,setEvidence]=useState<AttendanceView|null>(null),[evidenceLoading,setEvidenceLoading]=useState(false),[evidenceError,setEvidenceError]=useState(""),[punchInImageUrl,setPunchInImageUrl]=useState(""),[punchOutImageUrl,setPunchOutImageUrl]=useState("");
 const [modal,setModal]=useState(false),[saving,setSaving]=useState(false),[editing,setEditing]=useState<Worker|null>(null);
 const [siteModal,setSiteModal]=useState(false),[siteSaving,setSiteSaving]=useState(false),[editingSite,setEditingSite]=useState<Site|null>(null);
 const [siteForm,setSiteForm]=useState({site_name:"",address:""});
 const [form,setForm]=useState({full_name:"",phone:"",daily_salary:"",joining_date:new Date().toISOString().slice(0,10),site_id:"",pin:""});
 const [loginWorker,setLoginWorker]=useState<Worker|null>(null),[loginPin,setLoginPin]=useState(""),[loginSaving,setLoginSaving]=useState(false);
 const [resetWorker,setResetWorker]=useState<Worker|null>(null),[resetPin,setResetPin]=useState(""),[resetSaving,setResetSaving]=useState(false);
 const [punchBusy,setPunchBusy]=useState(false),[punchMessage,setPunchMessage]=useState("");
 const [selectedSite,setSelectedSite]=useState(""),[leaveWorker,setLeaveWorker]=useState(""),[leaveDate,setLeaveDate]=useState(new Date().toISOString().slice(0,10)),[leaveReason,setLeaveReason]=useState(""),[leaveSaving,setLeaveSaving]=useState(false);
 const [manualOpen,setManualOpen]=useState(false),[manualSaving,setManualSaving]=useState(false),[manualForm,setManualForm]=useState({worker_id:"",site_id:"",punch_in:`${indiaDate()}T08:00`,punch_out:`${indiaDate()}T17:00`,reason:"No internet connectivity"});
 const [leaveRows,setLeaveRows]=useState<any[]>([]),[leaveEdit,setLeaveEdit]=useState<any|null>(null);
 const [correction,setCorrection]=useState<AttendanceView|null>(null),[correctionIn,setCorrectionIn]=useState(""),[correctionOut,setCorrectionOut]=useState(""),[correctionReason,setCorrectionReason]=useState(""),[correctionSaving,setCorrectionSaving]=useState(false);

 useEffect(()=>{if(!supabase){setChecking(false);return;}let alive=true;
  supabase.auth.getSession().then(async({data,error})=>{if(!alive)return;if(error)setAuthError(error.message);setSession(data.session);if(data.session)await loadProfile(data.session.user.id);if(alive)setChecking(false);});
  const {data:listener}=supabase.auth.onAuthStateChange((_e,s)=>{setSession(s);if(!s){setProfile(null);setChecking(false);}else window.setTimeout(()=>void loadProfile(s.user.id),0);});
  return()=>{alive=false;listener.subscription.unsubscribe();};
 },[]);
 useEffect(()=>{if(profile?.role==="admin"&&(section==="Workers"||section==="Advances"))void loadWorkers();
   if(profile?.role==="admin"&&section==="Advances")void loadAdvances();if(profile?.role==="admin"&&section==="Sites")void loadSites();if(profile?.role==="admin"&&section==="Attendance")void loadAttendance();
   if(profile?.role==="admin"&&section==="Leave"){void loadWorkers();void loadLeaveRecords();}
   if(profile?.role==="admin"&&section==="Weekly payroll"){void loadPayroll();void loadWorkers();void loadAttendance();void loadLeaveRecords();}
   if(profile?.role==="admin"&&section==="Payments")void loadPayments();
   if(profile?.role==="admin"&&section==="Advances"){void loadWorkers();}},[profile,section]);
 useEffect(()=>{if(profile?.role==="worker")void loadWorkerDashboard();},[profile]);
 async function loadWorkerDashboard(){
  if(!supabase||!session)return;setWorkerLoading(true);setWorkerError("");
  try{
   const uid=session.user.id;
   const {data:w,error:we}=await supabase.from("workers").select("id,worker_code,full_name,phone,joining_date,is_active").eq("profile_id",uid).maybeSingle();
   if(we)throw we;if(!w||!w.is_active)throw new Error("Your painter account is not active. Please contact the administrator.");
   const [sal,att,adv,pay,pays,noti,activeSites,leave]=await Promise.all([
    supabase.from("salary_history").select("daily_salary,effective_from,effective_until").eq("worker_id",w.id).gte("effective_from",ADMIN_HISTORY_FROM).order("effective_from",{ascending:false}).limit(1000),
    supabase.from("attendance").select("id,site_id,punch_in,punch_out,attendance_status,total_minutes,is_admin_corrected,created_at").eq("worker_id",w.id).gte("punch_in",WORKER_HISTORY_FROM).order("punch_in",{ascending:false}).limit(1000),
    supabase.from("advances").select("id,amount,advance_date,notes,payment_method").eq("worker_id",w.id).gte("advance_date",WORKER_HISTORY_FROM).order("advance_date",{ascending:false}).limit(1000),
    supabase.from("payroll").select("id,week_start,week_end,total_shifts,gross_salary,advance_deduction,other_deductions,net_salary,payroll_status,payment_due_date").eq("worker_id",w.id).gte("week_start",WORKER_HISTORY_FROM).order("week_start",{ascending:false}).limit(1000),
     supabase.from("payments").select("id,payroll_id,amount,payment_method,transaction_reference,paid_at,payment_status").eq("worker_id",w.id).eq("payment_status","paid").gte("paid_at",WORKER_HISTORY_FROM+"T00:00:00").order("paid_at",{ascending:false}).limit(1000),
    supabase.from("notifications").select("id,title,message,is_read,created_at").eq("profile_id",uid).gte("created_at",WORKER_HISTORY_FROM+"T00:00:00").order("created_at",{ascending:false}).limit(1000),
    supabase.from("sites").select("id,site_name").eq("is_active",true).order("site_name"),
    supabase.from("leave_records").select("id,leave_date,reason").eq("worker_id",w.id).gte("leave_date",WORKER_HISTORY_FROM).order("leave_date",{ascending:false}).limit(1000)
   ]);
   const err=sal.error||att.error||adv.error||pay.error||pays.error||noti.error||activeSites.error||leave.error;if(err)throw err;
   const siteIds=[...new Set((att.data||[]).map((x:any)=>x.site_id).filter(Boolean))];
   let siteMap:Record<string,string>={};
   if(siteIds.length){const {data:sitesData,error:siteErr}=await supabase.from("sites").select("id,site_name").in("id",siteIds);if(siteErr)throw siteErr;siteMap=Object.fromEntries((sitesData||[]).map((x:any)=>[x.id,x.site_name]));}
   setWorkerData({worker:w,sites:activeSites.data||[],leave:leave.data||[],salary:sal.data||[],attendance:(att.data||[]).map((x:any)=>({...x,site_name:siteMap[x.site_id]||"—"})),advances:adv.data||[],payroll:pay.data||[],payments:pays.data||[],notifications:noti.data||[]});
  }catch(e){setWorkerError(e instanceof Error?e.message:"Unable to load your records.");}
  finally{setWorkerLoading(false);}
 }
 async function workerLogin(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase)return;setBusy(true);setAuthError("");
  try{
   const {data,error}=await supabase.functions.invoke("worker-auth",{body:{action:"login",worker_code:workerCode.trim().toUpperCase(),pin:workerPin}});
   if(error)throw error;if(data?.error)throw new Error(data.error);
   if(!data?.access_token||!data?.refresh_token)throw new Error("Login response was incomplete. Please contact the administrator.");
   const {error:sessionError}=await supabase.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token});
   if(sessionError)throw sessionError;
   setWorkerPin("");
  }catch(e){setAuthError(e instanceof Error?e.message:"Unable to sign in. Check your Worker ID and PIN.");}
  finally{setBusy(false);}
 }

 async function loadProfile(id:string){if(!supabase)return;const{data,error}=await supabase.from("profiles").select("id,full_name,email,role,is_active").eq("id",id).maybeSingle();
  if(error){setAuthError(error.message);setProfile(null);return;}
  if(!data||!data.is_active||(data.role!=="admin"&&data.role!=="worker")){setAuthError("This account is not active or does not have PainterTrack access.");await supabase.auth.signOut();setProfile(null);return;}
  setAuthError("");setProfile(data as Profile);
 }
 async function login(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!supabase)return;setBusy(true);setAuthError("");const{data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});if(error)setAuthError(error.message);else if(data.user)await loadProfile(data.user.id);setBusy(false);}
 async function logout(){if(!supabase)return;await supabase.auth.signOut();setProfile(null);setSession(null);setPassword("");}

 async function loadWorkers(){if(!supabase)return;setLoading(true);setError("");const [wr,sr,ar,tr]=await Promise.all([
  supabase.from("workers").select("id,worker_code,full_name,phone,joining_date,is_active,profile_id").order("worker_code"),
  supabase.from("salary_history").select("worker_id,daily_salary,effective_from,effective_until").order("effective_from",{ascending:false}),
  supabase.from("site_assignments").select("worker_id,site_id,assigned_from,assigned_until").is("assigned_until",null),
  supabase.from("sites").select("id,site_name,address,is_active").eq("is_active",true).order("site_name")]);
  const err=wr.error||sr.error||ar.error||tr.error;if(err){setError(err.message);setLoading(false);return;}
  const today=indiaDate(),salary=sr.data||[],assign=ar.data||[],siteRows=(tr.data||[]) as Site[];setSites(siteRows);
  setWorkers(((wr.data||[]) as Omit<Worker,"daily_salary"|"site_name">[]).map(w=>{const sal=salary.find(x=>x.worker_id===w.id&&x.effective_from<=today&&(!x.effective_until||x.effective_until>=today));const a=assign.find(x=>x.worker_id===w.id&&x.assigned_from<=today);return{...w,daily_salary:sal?Number(sal.daily_salary):null,site_id:a?.site_id||null,site_name:siteRows.find(s=>s.id===a?.site_id)?.site_name||null};}));
  setLoading(false);
 }
 async function loadSites(){
  if(!supabase)return;setLoading(true);setError("");
  const{data,error}=await supabase.from("sites").select("id,site_name,address,is_active").order("site_name");
  if(error){setError(error.message);setLoading(false);return;}
  setSites((data||[]) as Site[]);setLoading(false);
 }
 async function loadAttendance(){
  if(!supabase)return;setLoading(true);setError("");setNotice("");
  const [ar,wr,sr]=await Promise.all([
   supabase.from("attendance").select("id,worker_id,site_id,punch_in,punch_out,punch_in_photo,punch_out_photo,attendance_status,total_minutes,is_admin_corrected,created_at").gte("punch_in",ADMIN_HISTORY_FROM+"T00:00:00").order("punch_in",{ascending:false}).limit(1000),
   supabase.from("workers").select("id,worker_code,full_name"),
   supabase.from("sites").select("id,site_name")
  ]);
  const err=ar.error||wr.error||sr.error;if(err){setError(err.message);setLoading(false);return;}
  const wmap=new Map((wr.data||[]).map((w:any)=>[w.id,w]));
  const smap=new Map((sr.data||[]).map((s:any)=>[s.id,s.site_name]));
  setAttendance(((ar.data||[]) as AttendanceRow[]).map(a=>{
   const w=wmap.get(a.worker_id) as any;
   return {...a,worker_name:w?.full_name||"Unknown worker",worker_code:w?.worker_code||"—",site_name:a.site_id?(smap.get(a.site_id)||"Unknown site"):"Not selected"};
  }));
  setLoading(false);
 }
 async function openAttendanceEvidence(row:AttendanceView){
  if(!supabase||profile?.role!=="admin")return;
  setEvidence(row);setEvidenceLoading(true);setEvidenceError("");setPunchInImageUrl("");setPunchOutImageUrl("");
  try{
   const [inResult,outResult]=await Promise.all([
    row.punch_in_photo?supabase.storage.from("attendance-selfies").createSignedUrl(row.punch_in_photo,300):Promise.resolve({data:null,error:null} as any),
    row.punch_out_photo?supabase.storage.from("attendance-selfies").createSignedUrl(row.punch_out_photo,300):Promise.resolve({data:null,error:null} as any)
   ]);
   if(inResult.error)throw new Error(`Punch-in selfie: ${inResult.error.message}`);
   if(outResult.error)throw new Error(`Punch-out selfie: ${outResult.error.message}`);
   setPunchInImageUrl(inResult.data?.signedUrl||"");setPunchOutImageUrl(outResult.data?.signedUrl||"");
  }catch(e){setEvidenceError(e instanceof Error?e.message:"Unable to load attendance selfies.");}
  finally{setEvidenceLoading(false);}
 }
 function closeAttendanceEvidence(){setEvidence(null);setEvidenceError("");setPunchInImageUrl("");setPunchOutImageUrl("");}
 function newSite(){setEditingSite(null);setSiteForm({site_name:"",address:""});setError("");setSiteModal(true);}
 function editSite(s:Site){setEditingSite(s);setSiteForm({site_name:s.site_name,address:s.address||""});setError("");setSiteModal(true);}
 async function saveSite(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase)return;const name=siteForm.site_name.trim();
  if(!name){setError("Enter a site name.");return;}
  setSiteSaving(true);setError("");setNotice("");
  const values={site_name:name,address:siteForm.address.trim()||null};
  const result=editingSite
   ? await supabase.from("sites").update(values).eq("id",editingSite.id)
   : await supabase.from("sites").insert(values);
  if(result.error)setError(result.error.message);
  else{setSiteModal(false);setNotice(editingSite?"Site updated.":"Site created successfully.");await loadSites();}
  setSiteSaving(false);
 }
 async function toggleSite(s:Site){
  if(!supabase||!confirm(`${s.is_active?"Deactivate":"Reactivate"} ${s.site_name}?`))return;
  const{error}=await supabase.from("sites").update({is_active:!s.is_active}).eq("id",s.id);
  if(error)setError(error.message);else{setNotice(`${s.site_name} updated.`);await loadSites();}
 }
 async function deleteSite(s:Site){
  if(!supabase)return;
  setError("");setNotice("");
  const confirmed=confirm(`Permanently delete site "${s.site_name}"?\n\nThis will also remove its site-assignment history. Attendance records must be preserved, so deletion is blocked if any attendance session refers to this site.`);
  if(!confirmed)return;
  setSiteSaving(true);
  try{
   const{count:attendanceCount,error:attendanceCheckError}=await supabase.from("attendance").select("id",{count:"exact",head:true}).eq("site_id",s.id);
   if(attendanceCheckError)throw attendanceCheckError;
   if((attendanceCount||0)>0){
    throw new Error(`Cannot permanently delete "${s.site_name}" because ${attendanceCount} attendance record(s) refer to it. Deactivate it instead to preserve historical attendance. After removing test attendance during the approved test-data cleanup, you can delete the site if no attendance remains.`);
   }
   const{error:assignmentDeleteError}=await supabase.from("site_assignments").delete().eq("site_id",s.id);
   if(assignmentDeleteError)throw assignmentDeleteError;
   const{error:siteDeleteError}=await supabase.from("sites").delete().eq("id",s.id);
   if(siteDeleteError)throw siteDeleteError;
   setNotice(`${s.site_name} was permanently deleted. Its attendance history was not touched.`);
   await loadSites();
   await loadWorkers();
  }catch(e){setError(e instanceof Error?e.message:"Could not permanently delete this site.");}
  finally{setSiteSaving(false);}
 }
 function newWorker(){setEditing(null);setForm({full_name:"",phone:"",daily_salary:"",joining_date:new Date().toISOString().slice(0,10),site_id:"",pin:""});setError("");setModal(true);}
 function editWorker(w:Worker){setEditing(w);setForm({full_name:w.full_name,phone:w.phone||"",daily_salary:w.daily_salary===null?"":String(w.daily_salary),joining_date:w.joining_date||"",site_id:w.site_id||"",pin:""});setError("");setModal(true);}
 function nextCode(){const n=workers.map(w=>Number((w.worker_code.match(/(\d+)$/)||[])[1]||0));return`NP${String(Math.max(0,...n)+1).padStart(3,"0")}`;}
 async function saveWorker(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!supabase)return;const name=form.full_name.trim(),wage=Number(form.daily_salary),pin=form.pin.trim();if(!name||!Number.isFinite(wage)||wage<=0){setError("Enter a name and daily salary greater than zero.");return;}if(pin&&!/^\d{6}$/.test(pin)){setError("Worker PIN must contain exactly 6 digits.");return;}if(pin&&editing?.profile_id){setError("This worker already has a login. PIN reset is a separate secure workflow and is not enabled yet.");return;}
  setSaving(true);setError("");setNotice("");try{let id=editing?.id,workerCode=editing?.worker_code||"";
   if(editing){const{error}=await supabase.from("workers").update({full_name:name,phone:form.phone.trim()||null,joining_date:form.joining_date||null}).eq("id",editing.id);if(error)throw error;}
   else{workerCode=nextCode();const{data,error}=await supabase.from("workers").insert({worker_code:workerCode,full_name:name,phone:form.phone.trim()||null,joining_date:form.joining_date||null,is_active:true}).select("id").single();if(error)throw error;id=data.id;}
   if(!editing||editing.daily_salary!==wage){
    const{error:salaryError}=await supabase.rpc("admin_update_worker_salary",{
     p_worker_id:id,
     p_daily_salary:wage,
     p_effective_from:indiaDate(),
     p_change_reason:editing?"Updated by administrator":"Initial daily salary"
    });
    if(salaryError)throw salaryError;
   }
   if(id){
    const today=indiaDate();
    const {data:currentAssignments,error:assignmentReadError}=await supabase.from("site_assignments").select("id,site_id,assigned_from,assigned_until").eq("worker_id",id).is("assigned_until",null).order("assigned_from",{ascending:false}).limit(1);
    if(assignmentReadError)throw assignmentReadError;
    const current=currentAssignments?.[0];
    const selectedSite=form.site_id||null;
    if((current?.site_id||null)!==selectedSite){
     if(current&&current.assigned_from>=today){
      if(selectedSite){const{error:assignmentUpdateError}=await supabase.from("site_assignments").update({site_id:selectedSite}).eq("id",current.id);if(assignmentUpdateError)throw assignmentUpdateError;}
      else{const{error:assignmentDeleteError}=await supabase.from("site_assignments").delete().eq("id",current.id);if(assignmentDeleteError)throw assignmentDeleteError;}
     }else{
      if(current){const yesterday=new Date(`${today}T12:00:00+05:30`);yesterday.setDate(yesterday.getDate()-1);const endDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(yesterday);const{error:closeError}=await supabase.from("site_assignments").update({assigned_until:endDate}).eq("id",current.id);if(closeError)throw closeError;}
      if(selectedSite){const{error:insertError}=await supabase.from("site_assignments").insert({worker_id:id,site_id:selectedSite,assigned_from:today});if(insertError)throw insertError;}
     }
    }
   }
   let loginMessage="";if(pin){const{data:authData,error:authError}=await supabase.functions.invoke("worker-auth",{body:{action:"provision",worker_code:workerCode,pin}});if(authError)loginMessage=` Painter saved, but login creation failed: ${authError.message}. Edit this painter and try again.`;else if(authData?.error)loginMessage=` Painter saved, but login creation failed: ${authData.error}. Edit this painter and try again.`;else loginMessage=" Worker login created; share the PIN privately with the painter.";}
   setModal(false);setNotice((editing?"Painter updated.":"Painter created successfully.")+loginMessage);await loadWorkers();
  }catch(x){setError(x instanceof Error?x.message:"Could not save painter.");}finally{setSaving(false);}}
 async function createWorkerLogin(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!loginWorker)return;
  if(!/^\d{6}$/.test(loginPin)){setError("Enter exactly 6 digits.");return;}
  setLoginSaving(true);setError("");setNotice("");
  try{
   const{data,error}=await supabase.functions.invoke("worker-auth",{body:{action:"provision",worker_code:loginWorker.worker_code,pin:loginPin}});
   if(error)throw error;
   if(data?.error)throw new Error(data.error);
   setLoginWorker(null);setLoginPin("");
   setNotice(`Worker login created for ${loginWorker.worker_code}. Share the PIN privately with the painter.`);
   await loadWorkers();
  }catch(err){setError(err instanceof Error?err.message:"Could not create worker login.");}
  finally{setLoginSaving(false);}
 }
 async function resetWorkerPin(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!resetWorker)return;
  if(!/^\d{6}$/.test(resetPin)){setError("Enter exactly 6 digits.");return;}
  setResetSaving(true);setError("");setNotice("");
  try{
   const{data,error}=await supabase.functions.invoke("worker-auth",{body:{action:"reset_pin",worker_code:resetWorker.worker_code,pin:resetPin}});
   if(error)throw error;
   if(data?.error)throw new Error(data.error);
   const code=resetWorker.worker_code;
   setResetWorker(null);setResetPin("");
   setNotice(`PIN successfully reset for ${code}. Share the new PIN privately with the painter.`);
  }catch(err){setError(err instanceof Error?err.message:"Could not reset worker PIN.");}
  finally{setResetSaving(false);}
 }
 async function toggle(w:Worker){if(!supabase||!confirm(`${w.is_active?"Deactivate":"Reactivate"} ${w.full_name}?`))return;const{error}=await supabase.from("workers").update({is_active:!w.is_active}).eq("id",w.id);if(error)setError(error.message);else{setNotice(`${w.full_name} updated.`);await loadWorkers();}}
 async function captureAndPunch(file:File,mode:"in"|"out"){
  if(!supabase||!workerData?.worker)return;setPunchBusy(true);setPunchMessage("");
  try{
   const blob=await compressSelfie(file);const workerId=workerData.worker.id;const path=`${workerId}/${Date.now()}-${mode}.webp`;
   const{error:uploadError}=await supabase.storage.from("attendance-selfies").upload(path,blob,{contentType:"image/webp",upsert:false});if(uploadError)throw uploadError;
   const result=mode==="in"?await supabase.rpc("worker_punch_in",{p_site_id:selectedSite||null,p_photo_path:path}):await supabase.rpc("worker_punch_out",{p_photo_path:path});
   if(result.error){await supabase.storage.from("attendance-selfies").remove([path]);throw result.error;}
   setPunchMessage(mode==="in"?"Punch-in recorded successfully.":"Punch-out recorded successfully.");await loadWorkerDashboard();
  }catch(e){setPunchMessage(e instanceof Error?e.message:"Unable to record attendance. Please try again.");}
  finally{setPunchBusy(false);}
 }
 async function loadLeaveRecords(){if(!supabase)return;setLoading(true);setError("");const {data,error}=await supabase.from("leave_records").select("id,worker_id,leave_date,reason,created_at").gte("leave_date",ADMIN_HISTORY_FROM).order("leave_date",{ascending:false}).limit(1000);if(error)setError(error.message);else setLeaveRows(data||[]);setLoading(false);}
 async function saveLeaveAdmin(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!supabase||!leaveWorker)return;setLeaveSaving(true);setError("");setNotice("");const payload={worker_id:leaveWorker,leave_date:leaveDate,reason:leaveReason.trim()||null,recorded_by:session?.user.id};const result=leaveEdit?await supabase.from("leave_records").update({leave_date:leaveDate,reason:leaveReason.trim()||null}).eq("id",leaveEdit.id):await supabase.from("leave_records").insert(payload);if(result.error)setError(result.error.message);else{setNotice(leaveEdit?"Leave updated.":"Leave recorded.");setLeaveEdit(null);setLeaveReason("");await loadLeaveRecords();}setLeaveSaving(false);}
 async function deleteLeave(row:any){if(!supabase||!confirm("Delete this leave record?"))return;const {error}=await supabase.from("leave_records").delete().eq("id",row.id);if(error)setError(error.message);else{setNotice("Leave record deleted.");await loadLeaveRecords();}}
 async function saveManualAttendance(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!supabase)return;if(!manualForm.worker_id||!manualForm.punch_in||!manualForm.punch_out||!manualForm.reason.trim()){setError("Complete painter, both times and reason.");return;}const start=new Date(manualForm.punch_in),end=new Date(manualForm.punch_out);const mins=Math.round((end.getTime()-start.getTime())/60000);if(!Number.isFinite(mins)||mins<=0||mins>1440){setError("Punch-out must be after punch-in and the session cannot exceed 24 hours.");return;}setManualSaving(true);setError("");const {error}=await supabase.from("attendance").insert({worker_id:manualForm.worker_id,site_id:manualForm.site_id||null,punch_in:start.toISOString(),punch_out:end.toISOString(),attendance_status:"present",total_minutes:mins,is_admin_corrected:true});if(error)setError(error.message);else{setManualOpen(false);setNotice("Manual attendance saved. No selfie or GPS was collected; the record is marked as admin-entered.");await loadAttendance();}setManualSaving(false);}
 async function exportWeeklyReport(format:"csv"|"print"){
  if(!supabase)return;
  const start=new Date(`${payrollWeek}T12:00:00+05:30`);
  const dates=Array.from({length:7},(_,i)=>{const d=new Date(start);d.setDate(d.getDate()+i);return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(d)});
  const workerIds=workers.map(w=>w.id);
  const {data:salaryRows,error:salaryError}=workerIds.length?await supabase.from("salary_history").select("worker_id,daily_salary,effective_from,effective_until,created_at").in("worker_id",workerIds).lte("effective_from",dates[6]).order("effective_from",{ascending:false}):{data:[],error:null} as any;
  if(salaryError){setError(`Unable to load salary history for report: ${salaryError.message}`);return;}
  const rows=workers.map(w=>{
   const sessions=attendance.filter(a=>a.worker_id===w.id&&a.punch_in&&dates.includes(indiaDateFrom(a.punch_in)));
   const minutesByDate=dates.map(day=>Math.min(1440,sessions.filter(a=>indiaDateFrom(a.punch_in!)===day).reduce((n,a)=>n+Number(a.total_minutes||0),0)));
   const shifts=minutesByDate.map(m=>m<240?0:m<420?.5:m<660?1:m<900?1.5:m<1140?2:m<1200?2.5:3);
   const leaveDays=leaveRows.filter(l=>l.worker_id===w.id&&dates.includes(l.leave_date)).map(l=>l.leave_date);
   const dayShifts=shifts.map((v,i)=>leaveDays.includes(dates[i])?0:v);
   const rates=dates.map(day=>{const r=(salaryRows||[]).find((x:any)=>x.worker_id===w.id&&x.effective_from<=day&&(!x.effective_until||x.effective_until>=day));return Number(r?.daily_salary||0);});
   const total=dayShifts.reduce<number>((a,b)=>a+Number(b),0);
   const gross=dayShifts.reduce<number>((sum,sh,i)=>sum+sh*rates[i],0);
   const firstRate=rates.find(v=>v>0)||0;
   return [w.worker_code,w.full_name,firstRate,...dayShifts,total,gross,leaveDays.length];
  });
  const header=["Worker ID","Painter name","Daily rate",...dates.map((d,i)=>["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"][i]),"Total shifts","Gross amount","Leave days"];
  const data=[header,...rows];
  if(format==="csv"){
   const csv=data.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(",")).join("\r\n");
   const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=`PainterTrack-week-${payrollWeek}.csv`;a.click();URL.revokeObjectURL(url);
  }else{
   const win=window.open("","_blank");if(!win){setError("Allow pop-ups to print the report.");return;}
   win.document.write(`<html><head><title>PainterTrack weekly report</title><style>body{font:12px Arial;padding:20px}h2{margin-bottom:4px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:6px;text-align:left}th{background:#eee}</style></head><body><h2>Naksha Paintings — Weekly Attendance Report</h2><p>Week: ${dates[0]} to ${dates[6]}</p><table><thead><tr>${header.map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(x=>`<td>${x}</td>`).join("")}</tr>`).join("")}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);win.document.close();
  }
 }
 function indiaDateFrom(v:string){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(v));}
 async function markLeave(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!supabase)return;setLeaveSaving(true);setError("");setNotice("");
  const{error}=await supabase.from("leave_records").insert({worker_id:leaveWorker,leave_date:leaveDate,reason:leaveReason.trim()||null,recorded_by:session?.user.id});
  if(error)setError(error.message);else{setNotice("Leave recorded. This date will not count as a worked shift.");setLeaveReason("");await loadAttendance();}setLeaveSaving(false);
 }
 async function saveCorrection(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!supabase||!correction)return;setCorrectionSaving(true);setError("");
  const{error}=await supabase.rpc("admin_correct_attendance",{p_attendance_id:correction.id,p_punch_in:new Date(correctionIn).toISOString(),p_punch_out:correctionOut?new Date(correctionOut).toISOString():null,p_reason:correctionReason});
  if(error)setError(error.message);else{setCorrection(null);setNotice("Attendance corrected and audit history saved.");await loadAttendance();}setCorrectionSaving(false);
 }
 async function loadAdvances(){
  if(!supabase)return;setLoading(true);setError("");
  try{
   const {data,error}=await supabase.from("advances").select("id,worker_id,amount,advance_date,payment_method,notes").gte("advance_date",ADMIN_HISTORY_FROM).order("advance_date",{ascending:false}).limit(1000);
   if(error)throw error;
   const ids=[...new Set((data||[]).map((x:any)=>x.worker_id))];
   const {data:wr,error:we}=ids.length?await supabase.from("workers").select("id,worker_code,full_name").in("id",ids):{data:[],error:null} as any;
   if(we)throw we;const map=new Map((wr||[]).map((w:any)=>[w.id,w]));
   setAdvanceRows((data||[]).map((a:any)=>({...a,worker:map.get(a.worker_id)})));
  }catch(e){setError(e instanceof Error?e.message:"Unable to load advances.");}
  finally{setLoading(false);}
 }
 async function loadPayroll(){
  if(!supabase)return;setLoading(true);setError("");
  try{
   const {data,error}=await supabase.from("payroll").select("*").gte("week_start",ADMIN_HISTORY_FROM).order("week_start",{ascending:false}).limit(1000);
   if(error)throw error;
   const ids=[...new Set((data||[]).map((x:any)=>x.worker_id))];
   const payrollIds=(data||[]).map((x:any)=>x.id);
   const [wr,pm]=await Promise.all([
    ids.length?supabase.from("workers").select("id,worker_code,full_name").in("id",ids):Promise.resolve({data:[],error:null} as any),
    payrollIds.length?supabase.from("payments").select("payroll_id,amount,payment_status").in("payroll_id",payrollIds).eq("payment_status","paid"):Promise.resolve({data:[],error:null} as any)
   ]);
   if(wr.error)throw wr.error;if(pm.error)throw pm.error;
   const workerMap=new Map((wr.data||[]).map((w:any)=>[w.id,w]));const paidMap=new Map<string,number>();
   (pm.data||[]).forEach((x:any)=>paidMap.set(x.payroll_id,(paidMap.get(x.payroll_id)||0)+Number(x.amount||0)));
   setPayrollRows((data||[]).map((x:any)=>{const paid=paidMap.get(x.id)||0;return {...x,worker:workerMap.get(x.worker_id),paid_amount:paid,remaining:Math.max(0,Number(x.net_salary||0)-paid)};}));
  }catch(e){setError(e instanceof Error?e.message:"Unable to load payroll.");}
  finally{setLoading(false);}
 }
 async function loadPayments(){
  if(!supabase)return;setLoading(true);setError("");
  try{
   const {data,error}=await supabase.from("payments").select("id,payroll_id,worker_id,amount,payment_method,transaction_reference,paid_at,payment_status").gte("paid_at",ADMIN_HISTORY_FROM+"T00:00:00").order("paid_at",{ascending:false}).limit(1000);
   if(error)throw error;
   const ids=[...new Set((data||[]).map((x:any)=>x.worker_id))];
   const {data:wr,error:we}=ids.length?await supabase.from("workers").select("id,worker_code,full_name").in("id",ids):{data:[],error:null} as any;
   if(we)throw we;const map=new Map((wr||[]).map((w:any)=>[w.id,w]));
   setPaymentRows((data||[]).map((x:any)=>({...x,worker:map.get(x.worker_id)})));
  }catch(e){setError(e instanceof Error?e.message:"Unable to load payments.");}
  finally{setLoading(false);}
 }
 async function generatePayroll(){
  if(!supabase)return;const d=new Date(`${payrollWeek}T12:00:00`);
  if(Number.isNaN(d.getTime())||d.getDay()!==1){setError("Choose a Monday as the payroll week start.");return;}
  setPayrollBusy(true);setError("");setNotice("");
  try{const {error}=await supabase.rpc("admin_calculate_weekly_payroll",{p_week_start:payrollWeek,p_worker_id:null});if(error)throw error;setNotice("Weekly payroll calculated. Review the draft amounts before approval.");await loadPayroll();}
  catch(e){setError(e instanceof Error?e.message:"Unable to calculate payroll.");}
  finally{setPayrollBusy(false);}
 }
 async function recalculateApprovedPayroll(row:any){
  if(!supabase||!confirm(`Recalculate approved payroll for ${row.worker?.full_name||"this painter"} (${row.week_start} to ${row.week_end}) using the latest attendance and salary history? Existing advance deduction and actual payment records will be preserved. If the recalculated net amount is below payments already recorded, the database will reject the change.`))return;
  setPayrollBusy(true);setError("");setNotice("");
  try{const {error}=await supabase.rpc("admin_recalculate_approved_payroll",{p_payroll_id:row.id});if(error)throw error;setNotice("Approved payroll recalculated. Existing payments and advance deductions were preserved.");await loadPayroll();}
  catch(e:any){const message=[e?.message,e?.details,e?.hint].filter(Boolean).join(" — ")||"Unable to recalculate approved payroll. Check the browser console for details.";console.error("PainterTrack payroll recalculation failed:",e);setError(message);}
  finally{setPayrollBusy(false);}
 }
 async function approvePayroll(row:any){
  if(!supabase||!confirm(`Approve payroll for ${row.worker?.full_name||"this painter"} (${row.week_start} to ${row.week_end})?`))return;
  setPayrollBusy(true);setError("");setNotice("");
  try{const {error}=await supabase.rpc("admin_approve_weekly_payroll",{p_payroll_id:row.id});if(error)throw error;setNotice("Payroll approved. You can now record actual payments.");await loadPayroll();}
  catch(e){setError(e instanceof Error?e.message:"Unable to approve payroll.");}
  finally{setPayrollBusy(false);}
 }
 async function saveAdvance(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase)return;const amount=Number(advanceForm.amount);
  if(!advanceForm.worker_id||!Number.isFinite(amount)||amount<=0){setError("Select a painter and enter an amount greater than zero.");return;}
  setSaving(true);setError("");setNotice("");
  try{const {error}=await supabase.from("advances").insert({worker_id:advanceForm.worker_id,amount,payment_method:advanceForm.payment_method,advance_date:advanceForm.advance_date,notes:advanceForm.notes.trim()||null,recorded_by:session?.user.id});if(error)throw error;
   setAdvanceModal(false);setAdvanceForm({worker_id:"",amount:"",payment_method:"cash",advance_date:new Date().toISOString().slice(0,10),notes:""});setNotice("Advance recorded successfully.");await loadAdvances();
  }catch(e){setError(e instanceof Error?e.message:"Unable to record advance.");}
  finally{setSaving(false);}
 }
 async function recordPayment(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!paymentModal)return;const amount=Number(paymentForm.amount);
  if(!Number.isFinite(amount)||amount<=0){setError("Enter a payment amount greater than zero.");return;}
  setPayrollBusy(true);setError("");setNotice("");
  try{const {error}=await supabase.rpc("admin_record_payroll_payment",{p_payroll_id:paymentModal.id,p_amount:amount,p_payment_method:paymentForm.payment_method,p_transaction_reference:paymentForm.transaction_reference.trim()||null,p_paid_at:new Date(paymentForm.paid_at).toISOString()});if(error)throw error;
   setPaymentModal(null);setNotice("Actual payment recorded successfully.");await Promise.all([loadPayroll(),loadPayments()]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to record payment.");}
  finally{setPayrollBusy(false);}
 }
 const filtered=useMemo(()=>workers.filter(w=>`${w.worker_code} ${w.full_name} ${w.phone||""} ${w.site_name||""}`.toLowerCase().includes(query.toLowerCase())),[workers,query]);
 if(!supabaseConfigured)return <div className="auth-screen"><div className="auth-card"><Brand/><h1>Connect your workspace</h1><p>Set your Supabase values in .env.local and restart the app.</p></div></div>;
 if(checking||(session&&!profile&&!authError))return <div className="auth-screen"><div className="auth-card"><Brand/><div className="auth-loading">Checking secure PainterTrack session…</div></div></div>;
 if(!session||!profile)return <div className="auth-screen"><div className="auth-card"><Brand/><div className="auth-kicker">PAINTERTRACK WORKSPACE</div><h1>Welcome back</h1><p>Sign in to Naksha Paintings PainterTrack.</p><div className="login-tabs"><button type="button" className={loginMode==="admin"?"selected":""} onClick={()=>{setLoginMode("admin");setAuthError("");}}>Administrator</button><button type="button" className={loginMode==="worker"?"selected":""} onClick={()=>{setLoginMode("worker");setAuthError("");}}>Painter login</button></div>
 {loginMode==="admin"?<form onSubmit={login}><label className="auth-label">Business email</label><input className="auth-input" type="email" required value={email} onChange={e=>setEmail(e.target.value)}/><label className="auth-label">Password</label><input className="auth-input" type="password" required value={password} onChange={e=>setPassword(e.target.value)}/><button className="auth-submit" disabled={busy}>{busy?"Signing in…":"Sign in securely"}</button></form>:<form onSubmit={workerLogin}><label className="auth-label">Worker ID</label><input className="auth-input" autoCapitalize="characters" required value={workerCode} onChange={e=>setWorkerCode(e.target.value.toUpperCase())} placeholder="e.g. NP001"/><label className="auth-label">6-digit PIN</label><input className="auth-input" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} pattern="[0-9]{6}" required value={workerPin} onChange={e=>setWorkerPin(e.target.value.replace(/\\D/g,"").slice(0,6))} placeholder="Enter your PIN"/><button className="auth-submit" disabled={busy||workerPin.length!==6}>{busy?"Signing in…":"Painter sign in"}</button></form>}
 {authError&&<div className="auth-error">{authError}</div>}<div className="auth-foot"><ShieldCheck size={15}/> Protected by Supabase Authentication</div></div></div>;

 if(profile.role==="worker"){
  const wd=workerData, money=(v:any)=>`₹${Number(v||0).toLocaleString("en-IN",{maximumFractionDigits:2})}`, dt=(v:any)=>v?new Date(v).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}):"—";
  return <div className="worker-portal"><header className="worker-top"><Brand/><div><span>{profile.full_name}</span><button className="logout-icon" onClick={logout} aria-label="Sign out"><LogOut size={18}/></button></div></header>
   <main className="worker-content"><div className="heading"><div><label className="eyebrow">NAKSHA PAINTINGS · PAINTER PORTAL</label><h1>Hello, {wd?.worker?.full_name||profile.full_name}<em>.</em></h1><p>Your personal work, attendance and payment records · latest 3 months shown.</p></div><button className="secondary" onClick={loadWorkerDashboard}><RefreshCw size={16}/>Refresh</button></div>
   {workerError&&<div className="auth-error">{workerError}</div>}{workerLoading&&!wd?<div className="panel empty-state">Loading your records…</div>:wd&&<>
   <div className="panel punch-panel"><div className="panelhead"><div><h2>Today's attendance</h2><p>Take a clear selfie to record your attendance. No GPS or location tracking is used.</p></div></div><div className="punch-controls"><label className="form-label">Work site (optional)</label><select className="form-input" value={selectedSite} onChange={e=>setSelectedSite(e.target.value)}><option value="">No site selected</option>{(wd?.sites||[]).map((site:any)=><option key={site.id} value={site.id}>{site.site_name}</option>)}</select><div className="punch-buttons"><label className={`primary camera-label ${punchBusy?"disabled":""}`}><Camera size={17}/> {punchBusy?"Processing…":"Selfie punch in"}<input type="file" accept="image/*" capture="user" disabled={punchBusy||!!wd?.attendance?.some((a:any)=>a.punch_in&&!a.punch_out)} onChange={e=>{const f=e.target.files?.[0];if(f)void captureAndPunch(f,"in");e.currentTarget.value="";}}/></label><label className={`secondary camera-label ${punchBusy?"disabled":""}`}><Camera size={17}/> Selfie punch out<input type="file" accept="image/*" capture="user" disabled={punchBusy||!wd?.attendance?.some((a:any)=>a.punch_in&&!a.punch_out)} onChange={e=>{const f=e.target.files?.[0];if(f)void captureAndPunch(f,"out");e.currentTarget.value="";}}/></label></div>{punchMessage&&<div className={punchMessage.includes("successfully")?"success-notice":"auth-error"}>{punchMessage}</div>}<p className="modal-hint">Images are converted to WebP with face clarity prioritised. Punch times are recorded by the server.</p></div></div>
   <div className="stats"><article className="stat"><div className="staticon gold"><Users size={17}/></div><small>Worker ID</small><strong>{wd.worker.worker_code}</strong><span>{wd.worker.is_active?"Active painter":"Inactive"}</span></article><article className="stat"><div className="staticon green"><Wallet size={17}/></div><small>Current daily wage</small><strong>{money(wd.salary.find((x:any)=>x.effective_until===null)?.daily_salary??wd.salary[0]?.daily_salary)}</strong><span>Based on latest salary record</span></article><article className="stat"><div className="staticon blue"><CalendarDays size={17}/></div><small>Attendance records</small><strong>{wd.attendance.length}</strong><span>Most recent 30 records</span></article><article className="stat"><div className="staticon purple"><CreditCard size={17}/></div><small>Payroll records</small><strong>{wd.payroll.length}</strong><span>Most recent 20 records</span></article></div>
   <div className="panel"><div className="panelhead"><div><h2>My profile</h2><p>Your registered painter details</p></div></div><div className="worker-profile-grid"><div><small>Full name</small><b>{wd.worker.full_name}</b></div><div><small>Worker ID</small><b>{wd.worker.worker_code}</b></div><div><small>Phone</small><b>{wd.worker.phone||"Not provided"}</b></div><div><small>Joining date</small><b>{dt(wd.worker.joining_date)}</b></div></div></div>
   <div className="panel"><div className="panelhead"><div><h2>My attendance</h2><p>Latest 30 recorded sessions</p></div></div>{wd.attendance.length?<div className="tablewrap"><table><thead><tr><th>DATE</th><th>SITE</th><th>PUNCH IN</th><th>PUNCH OUT</th><th>TIME</th><th>STATUS</th></tr></thead><tbody>{wd.attendance.map((a:any)=><tr key={a.id}><td>{dt(a.punch_in||a.created_at)}</td><td>{a.site_name}</td><td>{a.punch_in?new Date(a.punch_in).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}):"—"}</td><td>{a.punch_out?new Date(a.punch_out).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}):"—"}</td><td>{a.total_minutes==null?"—":`${Math.floor(a.total_minutes/60)}h ${a.total_minutes%60}m`}</td><td>{a.is_admin_corrected?"Admin corrected":a.attendance_status}</td></tr>)}</tbody></table></div>:<div className="empty-state">No attendance records yet.</div>}<footer>Attendance selfies are stored privately. They are intended for deletion after 14 days; configure the scheduled cleanup function before production use.</footer></div>
   <div className="panel"><div className="panelhead"><div><h2>My leave records</h2><p>Dates marked as leave by the administrator</p></div></div>{wd.leave?.length?<div className="tablewrap"><table><thead><tr><th>LEAVE DATE</th><th>REASON</th><th>STATUS</th></tr></thead><tbody>{wd.leave.map((l:any)=><tr key={l.id}><td>{dt(l.leave_date)}</td><td>{l.reason||"—"}</td><td><span className="status muted">Leave · not a worked shift</span></td></tr>)}</tbody></table></div>:<div className="empty-state">No leave records.</div>}</div>
   <div className="columns"><div className="panel"><div className="panelhead"><div><h2>My advances</h2><p>Advances recorded by the administrator</p></div></div>{wd.advances.length?<div className="tablewrap"><table><thead><tr><th>DATE</th><th>AMOUNT</th><th>METHOD</th><th>NOTES</th></tr></thead><tbody>{wd.advances.map((a:any)=><tr key={a.id}><td>{dt(a.advance_date)}</td><td className="money">{money(a.amount)}</td><td>{a.payment_method||"—"}</td><td>{a.notes||"—"}</td></tr>)}</tbody></table></div>:<div className="empty-state">No advances recorded.</div>}</div>
   <div className="panel"><div className="panelhead"><div><h2>Notifications</h2><p>Updates from Naksha Paintings</p></div></div>{wd.notifications.length?wd.notifications.map((n:any)=><div className="worker-notification" key={n.id}><b>{n.title}</b><p>{n.message}</p><small>{dt(n.created_at)} · {n.is_read?"Read":"Unread"}</small></div>):<div className="empty-state">No notifications.</div>}</div></div>
   <div className="panel"><div className="panelhead"><div><h2>My weekly payroll & payments</h2><p>Payroll summaries and payment status</p></div></div>{wd.payroll.length?<div className="tablewrap"><table><thead><tr><th>WEEK</th><th>SHIFTS</th><th>GROSS</th><th>ADVANCE DEDUCTION</th><th>OTHER DEDUCTIONS</th><th>NET</th><th>PAID</th><th>BALANCE</th><th>STATUS</th><th>DUE DATE</th></tr></thead><tbody>{wd.payroll.map((p:any)=><tr key={p.id}><td>{dt(p.week_start)} – {dt(p.week_end)}</td><td>{p.total_shifts??"—"}</td><td>{money(p.gross_salary)}</td><td>{money(p.advance_deduction)}</td><td>{money(p.other_deductions)}</td><td className="money">{money(p.net_salary)}</td><td>{money((wd.payments||[]).filter((x:any)=>x.payroll_id===p.id).reduce((sum:number,x:any)=>sum+Number(x.amount||0),0))}</td><td className="money">{money(Math.max(0,Number(p.net_salary||0)-(wd.payments||[]).filter((x:any)=>x.payroll_id===p.id).reduce((sum:number,x:any)=>sum+Number(x.amount||0),0)))}</td><td>{p.payroll_status}</td><td>{dt(p.payment_due_date)}</td></tr>)}</tbody></table></div>:<div className="empty-state">No payroll has been prepared yet.</div>}</div>
    <div className="panel"><div className="panelhead"><div><h2>My payment history</h2><p>Actual payments recorded by the administrator</p></div></div>{wd.payments?.length?<div className="tablewrap"><table><thead><tr><th>PAYMENT DATE</th><th>METHOD</th><th>REFERENCE</th><th>AMOUNT</th></tr></thead><tbody>{wd.payments.map((p:any)=><tr key={p.id}><td>{dt(p.paid_at)}</td><td>{p.payment_method.toUpperCase()}</td><td>{p.transaction_reference||"—"}</td><td className="money">{money(p.amount)}</td></tr>)}</tbody></table></div>:<div className="empty-state">No payments recorded yet.</div>}</div>
   </>}
   <div className="foot"><span>© 2026 Naksha Paintings</span><span>PainterTrack · Personal painter portal</span></div></main></div>;
 }
 return <div className="shell"><aside className={mobileOpen?"sidebar show":"sidebar"}><div className="brand"><div className="mark"><Paintbrush/></div><div><b>NAKSHA</b><small>PAINTINGS</small></div><button className="close" onClick={()=>setMobileOpen(false)}>×</button></div><label className="label">WORKSPACE</label><div className="workspace"><b>N</b><span><strong>Naksha Paintings</strong><small>Business workspace</small></span><ChevronDown size={15}/></div><label className="label">MANAGEMENT</label><nav>{items.map(([n,I])=><button key={n} className={section===n?"nav active":"nav"} onClick={()=>{setSection(n);setMobileOpen(false);}}><I size={18}/>{n}</button>)}</nav><div className="sidebottom"><div className="help"><ShieldCheck/><span><b>Need a hand?</b><small>Help with PainterTrack</small></span></div><button className="nav"><Settings size={18}/>Settings</button><div className="user"><b>NA</b><span><strong>{profile.full_name||"Naksha Admin"}</strong><small>Administrator</small></span><button className="logout-icon" onClick={logout} aria-label="Sign out"><LogOut size={17}/></button></div></div></aside>
 <main><header><button className="hamb" onClick={()=>setMobileOpen(true)}><Menu/></button><div className="crumb">Workspace <span>/</span> <b>{section}</b></div><div className="tools"><div className="search"><Search size={16}/><input placeholder="Search workers, sites..." value={query} onChange={e=>setQuery(e.target.value)}/></div><button className="bell"><Bell/></button><b className="avatar">NA</b></div></header>
 <section className="content">{section==="Workers"?<><div className="heading"><div><label className="eyebrow">NAKSHA PAINTINGS · WORKFORCE</label><h1>Workers<em>.</em></h1><p>Register painters, manage daily wages and track active status.</p></div><div className="actions"><button className="secondary" onClick={()=>exportCSV(filtered)}><Download size={16}/>Export CSV</button><button className="primary" onClick={newWorker}><Plus size={17}/>Add worker</button></div></div>
 <div className="stats worker-stats">{[[Users,"Total painters",String(workers.length),"Registered records","gold"],[Activity,"Active painters",String(workers.filter(w=>w.is_active).length),"Current filtered view","green"],[Wallet,"Daily wages set",String(workers.filter(w=>w.daily_salary!==null).length),"Salary available","blue"],[BriefcaseBusiness,"Assigned to site",String(workers.filter(w=>w.site_name).length),"Current assignment","purple"]].map(([I,l,v,s,t]:any)=><article className="stat" key={l}><div className={`staticon ${t}`}><I size={17}/></div><small>{l}</small><strong>{v}</strong><span>{s}</span></article>)}</div>
 <div className="panel"><div className="panelhead"><div><h2>Painter directory</h2><p>Live records from your Supabase database</p></div><button className="icon-button" onClick={loadWorkers} title="Refresh"><RefreshCw size={16}/></button></div>{notice&&<div className="success-notice">{notice}</div>}{error&&<div className="auth-error">{error}</div>}<div className="worker-toolbar"><div className="search"><Search size={16}/><input placeholder="Search name, Worker ID, phone or site…" value={query} onChange={e=>setQuery(e.target.value)}/></div><span>{filtered.length} shown</span></div>
 {loading?<div className="empty-state">Loading painters…</div>:filtered.length===0?<div className="empty-state">{workers.length===0?"No painters registered yet. Select Add worker to create the first record.":"No painters match your search."}</div>:<div className="tablewrap"><table className="workers-table"><thead><tr><th>PAINTER</th><th>WORKER ID</th><th>PHONE</th><th>DAILY WAGE</th><th>SITE</th><th>LOGIN</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{filtered.map(w=><tr key={w.id}><td><div className="worker"><b>{initials(w.full_name)}</b><span><strong>{w.full_name}</strong><small>{w.joining_date?`Joined ${w.joining_date}`:"Joining date not set"}</small></span></div></td><td className="code-cell">{w.worker_code}</td><td>{w.phone||"—"}</td><td className="money">{w.daily_salary===null?"Not set":`₹${w.daily_salary.toLocaleString("en-IN")}`}</td><td>{w.site_name||"—"}</td><td><span className={`status ${w.profile_id?"ok":"muted"}`}>{w.profile_id?"Enabled":"Not set"}</span></td><td><span className={`status ${w.is_active?"ok":"muted"}`}>{w.is_active?"Active":"Inactive"}</span></td><td><div className="row-actions"><button className="icon-button" onClick={()=>editWorker(w)} title="Edit"><Pencil size={15}/></button>{!w.profile_id&&w.is_active&&<button className="icon-button" onClick={()=>{setLoginWorker(w);setLoginPin("");setError("");}} title="Create worker login"><UserPlus size={15}/></button>}{w.profile_id&&<button type="button" className="icon-button" onClick={()=>{setResetWorker(w);setResetPin("");setError("");}} title="Reset worker PIN" aria-label={`Reset PIN for ${w.full_name}`}><KeyRound size={15}/></button>}<button className="icon-button" onClick={()=>toggle(w)} title="Activate/deactivate"><Power size={15}/></button></div></td></tr>)}</tbody></table></div>}<footer>Worker records and wage history are stored separately. PINs are handled by the secure Supabase authentication function and are never saved in this app database.</footer></div></>:section==="Attendance"?<><div className="heading"><div><label className="eyebrow">NAKSHA PAINTINGS · TIME & ATTENDANCE</label><h1>Attendance<em>.</em></h1><p>Review recorded work sessions, sites and working time.</p></div><div className="actions"><button className="secondary" onClick={loadAttendance}><RefreshCw size={16}/>Refresh</button><button className="primary" onClick={()=>{setManualForm({...manualForm,worker_id:workers[0]?.id||""});setManualOpen(true);setError("");}}><Plus size={16}/>Manual attendance</button></div></div>
 <div className="stats worker-stats">{[[CalendarDays,"Sessions loaded",String(attendance.length),"Latest 500 records","gold"],[Activity,"Completed sessions",String(attendance.filter(a=>!!a.punch_in&&!!a.punch_out).length),"Punch in and out recorded","green"],[Clock3,"Open sessions",String(attendance.filter(a=>!!a.punch_in&&!a.punch_out).length),"Waiting for punch out","blue"],[ShieldCheck,"Admin corrected",String(attendance.filter(a=>a.is_admin_corrected).length),"Correction flag set","purple"]].map(([I,l,v,s,t]:any)=><article className="stat" key={l}><div className={`staticon ${t}`}><I size={17}/></div><small>{l}</small><strong>{v}</strong><span>{s}</span></article>)}</div>
 <div className="panel"><div className="panelhead"><div><h2>Attendance records</h2><p>Review painter attendance, manage missed punches and track administrator corrections.</p></div></div>{error&&<div className="auth-error">{error}</div>}
 <div className="attendance-filters"><div><label className="form-label">Work date</label><input className="form-input" type="date" value={attendanceDate} onChange={e=>setAttendanceDate(e.target.value)}/></div><div><label className="form-label">Painter</label><select className="form-input" value={attendanceWorker} onChange={e=>setAttendanceWorker(e.target.value)}><option value="all">All painters</option>{workers.map(w=><option key={w.id} value={w.id}>{w.worker_code} · {w.full_name}</option>)}</select></div><div><label className="form-label">Session status</label><select className="form-input" value={attendanceStatus} onChange={e=>setAttendanceStatus(e.target.value)}><option value="all">All statuses</option><option value="open">Open (not punched out)</option><option value="complete">Completed</option></select></div></div>
 {loading?<div className="empty-state">Loading attendance records…</div>:(()=>{const rows=attendance.filter(a=>a.punch_in?.slice(0,10)===attendanceDate&&(attendanceWorker==="all"||a.worker_id===attendanceWorker)&&(attendanceStatus==="all"||(attendanceStatus==="open"&&!a.punch_out)||(attendanceStatus==="complete"&&!!a.punch_in&&!!a.punch_out)));return rows.length===0?<div className="empty-state">No attendance sessions found for the selected date and filters.</div>:<div className="tablewrap"><table className="workers-table"><thead><tr><th>PAINTER</th><th>SITE</th><th>PUNCH IN</th><th>PUNCH OUT</th><th>WORKED</th><th>STATUS</th><th>REVIEW</th><th>SELFIE EVIDENCE</th><th>ACTION</th></tr></thead><tbody>{rows.map(a=><tr key={a.id}><td><div className="worker"><b>{initials(a.worker_name)}</b><span><strong>{a.worker_name}</strong><small>{a.worker_code}</small></span></div></td><td>{a.site_name}</td><td>{a.punch_in?new Date(a.punch_in).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}):"—"}</td><td>{a.punch_out?new Date(a.punch_out).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}):"—"}</td><td className="money">{a.total_minutes==null?"—":`${Math.floor(a.total_minutes/60)}h ${a.total_minutes%60}m`}</td><td><span className={`status ${a.punch_in&&a.punch_out?"ok":"muted"}`}>{a.punch_in&&a.punch_out?"Completed":a.punch_in?"Open":"Pending"}</span></td><td>{a.is_admin_corrected?<span className="status ok">Corrected</span>:"Original"}</td><td><button type="button" className="icon-button" title="View attendance selfies" aria-label={`View selfies for ${a.worker_name}`} onClick={()=>void openAttendanceEvidence(a)}><Eye size={15}/></button></td><td><button className="icon-button" title="Correct attendance" onClick={()=>{setCorrection(a);setCorrectionIn(a.punch_in?new Date(a.punch_in).toISOString().slice(0,16):"");setCorrectionOut(a.punch_out?new Date(a.punch_out).toISOString().slice(0,16):"");setCorrectionReason("");}}><Pencil size={15}/></button></td></tr>)}</tbody></table></div>;})()}
 <footer>Attendance selfies are stored privately. No GPS or device-location tracking is collected. Automatic 14-day deletion must be configured before production use.</footer></div>
 </>:section==="Leave"?<><div className="heading"><div><label className="eyebrow">NAKSHA PAINTINGS · LEAVE REGISTER</label><h1>Leave management<em>.</em></h1><p>Record leave separately from attendance. Missing punches are not automatically leave.</p></div></div>{error&&<div className="auth-error">{error}</div>}{notice&&<div className="success-notice">{notice}</div>}<div className="panel"><div className="panelhead"><div><h2>{leaveEdit?"Edit leave":"Record painter leave"}</h2><p>Admin-entered leave records.</p></div></div><form className="attendance-filters" onSubmit={saveLeaveAdmin}><div><label className="form-label">Painter</label><select className="form-input" required value={leaveWorker} onChange={e=>setLeaveWorker(e.target.value)}><option value="">Select painter</option>{workers.map(w=><option key={w.id} value={w.id}>{w.worker_code} · {w.full_name}</option>)}</select></div><div><label className="form-label">Leave date</label><input className="form-input" type="date" required value={leaveDate} onChange={e=>setLeaveDate(e.target.value)}/></div><div><label className="form-label">Reason (optional)</label><input className="form-input" value={leaveReason} onChange={e=>setLeaveReason(e.target.value)} placeholder="Reason"/></div><button className="primary" disabled={leaveSaving}>{leaveSaving?"Saving…":leaveEdit?"Update leave":"Record leave"}</button>{leaveEdit&&<button type="button" className="secondary" onClick={()=>{setLeaveEdit(null);setLeaveReason("");}}>Cancel edit</button>}</form></div><div className="panel"><div className="panelhead"><div><h2>Leave history</h2><p>Latest 12 months.</p></div><button className="icon-button" onClick={loadLeaveRecords}><RefreshCw size={16}/></button></div>{loading?<div className="empty-state">Loading leave…</div>:leaveRows.length?<div className="tablewrap"><table><thead><tr><th>PAINTER</th><th>DATE</th><th>REASON</th><th>ACTIONS</th></tr></thead><tbody>{leaveRows.map(l=>{const w=workers.find(x=>x.id===l.worker_id);return <tr key={l.id}><td>{w?.full_name||"Unknown"} · {w?.worker_code||""}</td><td>{l.leave_date}</td><td>{l.reason||"—"}</td><td><button className="icon-button" onClick={()=>{setLeaveEdit(l);setLeaveWorker(l.worker_id);setLeaveDate(l.leave_date);setLeaveReason(l.reason||"");}}><Pencil size={15}/></button><button className="icon-button danger" onClick={()=>void deleteLeave(l)}><Trash2 size={15}/></button></td></tr>})}</tbody></table></div>:<div className="empty-state">No leave records.</div>}</div></>
 :section==="Sites"?<><div className="heading"><div><label className="eyebrow">NAKSHA PAINTINGS · LOCATIONS</label><h1>Sites<em>.</em></h1><p>Create construction sites and store their name and address. Site selection is optional.</p></div><div className="actions"><button className="primary" onClick={newSite}><Plus size={17}/>Add site</button></div></div>
 <div className="stats worker-stats">{[[MapPin,"Total sites",String(sites.length),"All registered sites","gold"],[Activity,"Active sites",String(sites.filter(s=>s.is_active).length),"Available for attendance","green"],[Users,"Workers",String(workers.length),"Painter records","purple"]].map(([I,l,v,s,t]:any)=><article className="stat" key={l}><div className={`staticon ${t}`}><I size={17}/></div><small>{l}</small><strong>{v}</strong><span>{s}</span></article>)}</div>
 <div className="panel"><div className="panelhead"><div><h2>Construction sites</h2><p>Sites are saved in your Supabase database. Actual worksite will be selected separately at punch-in.</p></div><button className="icon-button" onClick={loadSites} title="Refresh"><RefreshCw size={16}/></button></div>{notice&&<div className="success-notice">{notice}</div>}{error&&<div className="auth-error">{error}</div>}
 {loading?<div className="empty-state">Loading sites…</div>:sites.length===0?<div className="empty-state">No sites registered yet. Select Add site to create your first construction site.</div>:<div className="tablewrap"><table className="workers-table"><thead><tr><th>SITE</th><th>ADDRESS</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{sites.map(s=><tr key={s.id}><td><div className="worker"><b><MapPin size={16}/></b><span><strong>{s.site_name}</strong><small>Construction site</small></span></div></td><td>{s.address||"—"}</td><td><span className={`status ${s.is_active?"ok":"muted"}`}>{s.is_active?"Active":"Inactive"}</span></td><td><div className="row-actions"><button className="icon-button" onClick={()=>editSite(s)} title="Edit site"><Pencil size={15}/></button><button className="icon-button" onClick={()=>toggleSite(s)} title="Activate/deactivate"><Power size={15}/></button><button className="icon-button danger" onClick={()=>void deleteSite(s)} title="Permanently delete site" disabled={siteSaving}><Trash2 size={15}/></button></div></td></tr>)}</tbody></table></div>}
 <footer>Sites are descriptive only. PainterTrack does not collect GPS coordinates or track worker locations.</footer></div>
 </>:section==="Weekly payroll"?<><div className="heading"><div><label className="eyebrow">NAKSHA PAINTINGS · PAYROLL</label><h1>Weekly payroll<em>.</em></h1><p>Calculate Monday–Sunday wages, review deductions, approve and record actual payments.</p></div><div className="actions"><button className="secondary" onClick={loadPayroll}><RefreshCw size={16}/>Refresh</button></div></div>
   <div className="panel"><div className="panelhead"><div><h2>Generate weekly payroll</h2><p>Select the Monday that starts the payroll week. Payment due date is the following Wednesday.</p></div></div><div className="payroll-generate"><div><label className="form-label">Week starts (Monday)</label><input className="form-input" type="date" value={payrollWeek} onChange={e=>setPayrollWeek(e.target.value)}/></div><button className="primary" disabled={payrollBusy} onClick={generatePayroll}><ChartNoAxesCombined size={16}/>{payrollBusy?"Calculating…":"Generate payroll"}</button></div><div className="actions"><button className="secondary" onClick={()=>exportWeeklyReport("csv")}><Download size={16}/>Download Excel-compatible CSV</button><button className="secondary" onClick={()=>exportWeeklyReport("print")}><Download size={16}/>Print / Save PDF</button></div>{error&&<div className="auth-error">{error}</div>}{notice&&<div className="success-notice">{notice}</div>}</div>
   <div className="panel"><div className="panelhead"><div><h2>Payroll register</h2><p>Last 12 months · Draft payroll can be recalculated. Approved payroll is locked.</p></div></div>{loading?<div className="empty-state">Loading payroll…</div>:payrollRows.length?<div className="tablewrap"><table className="workers-table"><thead><tr><th>PAINTER</th><th>WEEK</th><th>SHIFTS</th><th>GROSS</th><th>ADVANCES</th><th>OTHER DED.</th><th>NET</th><th>PAID</th><th>BALANCE</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{payrollRows.map((p:any)=><tr key={p.id}><td><b>{p.worker?.full_name||"Unknown"}</b><small className="table-sub">{p.worker?.worker_code}</small></td><td>{p.week_start} – {p.week_end}<small className="table-sub">Due {p.payment_due_date}</small></td><td>{Number(p.total_shifts||0).toFixed(1)}</td><td className="money">₹{Number(p.gross_salary||0).toLocaleString("en-IN")}</td><td>₹{Number(p.advance_deduction||0).toLocaleString("en-IN")}</td><td>₹{Number(p.other_deductions||0).toLocaleString("en-IN")}</td><td className="money">₹{Number(p.net_salary||0).toLocaleString("en-IN")}</td><td>₹{p.paid_amount.toLocaleString("en-IN")}</td><td className={p.remaining>0?"balance-due":"money"}>₹{p.remaining.toLocaleString("en-IN")}</td><td><span className={`status ${p.payroll_status==="paid"?"ok":p.payroll_status==="approved"?"info":"muted"}`}>{p.payroll_status}</span></td><td><div className="row-actions">{p.payroll_status==="draft"&&<button className="secondary compact-btn" disabled={payrollBusy} onClick={()=>approvePayroll(p)}>Approve</button>}{p.payroll_status!=="draft"&&<button className="secondary compact-btn" disabled={payrollBusy} onClick={()=>recalculateApprovedPayroll(p)}>Recalculate</button>}{p.payroll_status!=="draft"&&p.remaining>0&&<button className="primary compact-btn" disabled={payrollBusy} onClick={()=>{setPaymentModal(p);setPaymentForm({...paymentForm,amount:String(p.remaining)});}}>Record payment</button>}</div></td></tr>)}</tbody></table></div>:<div className="empty-state">No payroll records yet. Select a Monday and generate the first weekly payroll.</div>}<footer>Only completed attendance sessions count. Open sessions must be corrected or punched out before calculation. Partial payments remain outstanding until the full net salary is paid.</footer></div></>
  :section==="Advances"?<><div className="heading"><div><label className="eyebrow">NAKSHA PAINTINGS · ADVANCES</label><h1>Worker advances<em>.</em></h1><p>Record money paid in advance. Outstanding balances are deducted oldest-first during draft payroll calculation.</p></div><button className="primary" onClick={()=>{setError("");setAdvanceModal(true);}}><Plus size={16}/>Record advance</button></div>{error&&<div className="auth-error">{error}</div>}{notice&&<div className="success-notice">{notice}</div>}<div className="panel"><div className="panelhead"><div><h2>Advance register</h2><p>Advances from the last 12 months.</p></div><button className="icon-button" onClick={loadAdvances}><RefreshCw size={16}/></button></div>{loading?<div className="empty-state">Loading advances…</div>:advanceRows.length?<div className="tablewrap"><table><thead><tr><th>PAINTER</th><th>DATE</th><th>AMOUNT</th><th>METHOD</th><th>NOTES</th></tr></thead><tbody>{advanceRows.map((a:any)=><tr key={a.id}><td>{a.worker?.full_name||"Unknown"}<small className="table-sub">{a.worker?.worker_code}</small></td><td>{a.advance_date}</td><td className="money">₹{Number(a.amount).toLocaleString("en-IN")}</td><td>{a.payment_method.toUpperCase()}</td><td>{a.notes||"—"}</td></tr>)}</tbody></table></div>:<div className="empty-state">No advances recorded. Add one after selecting a painter.</div>}</div></>
  :section==="Payments"?<><div className="heading"><div><label className="eyebrow">NAKSHA PAINTINGS · PAYMENTS</label><h1>Payment history<em>.</em></h1><p>Every actual cash, UPI or bank payment recorded against payroll.</p></div><button className="secondary" onClick={loadPayments}><RefreshCw size={16}/>Refresh</button></div>{error&&<div className="auth-error">{error}</div>}<div className="panel"><div className="panelhead"><div><h2>Recorded payments</h2><p>Partial payments appear separately · last 12 months.</p></div></div>{loading?<div className="empty-state">Loading payments…</div>:paymentRows.length?<div className="tablewrap"><table><thead><tr><th>PAINTER</th><th>PAYMENT DATE</th><th>METHOD</th><th>REFERENCE</th><th>AMOUNT</th><th>STATUS</th></tr></thead><tbody>{paymentRows.map((p:any)=><tr key={p.id}><td>{p.worker?.full_name||"Unknown"}<small className="table-sub">{p.worker?.worker_code}</small></td><td>{new Date(p.paid_at).toLocaleString("en-IN")}</td><td>{p.payment_method.toUpperCase()}</td><td>{p.transaction_reference||"—"}</td><td className="money">₹{Number(p.amount).toLocaleString("en-IN")}</td><td>{p.payment_status}</td></tr>)}</tbody></table></div>:<div className="empty-state">No payments have been recorded yet.</div>}</div></>
  :<><div className="heading"><div><label className="eyebrow">NAKSHA PAINTINGS · WORKFORCE</label><h1>Good morning<em>.</em></h1><p>Welcome to your Naksha Paintings workspace.</p></div></div><div className="notice"><ShieldCheck size={17}/><span><b>Administrator session active</b> — signed in as {profile.email}.</span></div><div className="stats">{[[Users,"Registered painters",String(workers.length),"Open Workers for live roster","gold"],[Activity,"Attendance","Ready","Existing attendance tools","green"],[Wallet,"Weekly payroll",String(payrollRows.length),"Payroll register records","blue"],[Clock3,"Active sites",String(sites.length),"Construction site records","purple"]].map(([I,l,v,s,t]:any)=><article className="stat" key={l}><div className={`staticon ${t}`}><I size={17}/></div><small>{l}</small><strong>{v}</strong><span>{s}</span></article>)}</div><div className="panel"><div className="panelhead"><div><h2>Welcome to PainterTrack</h2><p>Choose a management section from the left navigation.</p></div><button className="primary" onClick={()=>setSection("Weekly payroll")}><Wallet size={16}/>Open payroll</button></div></div></>}
 <div className="foot"><span>© 2026 Naksha Paintings</span><span>PainterTrack · Workforce management</span></div></section></main>
 {evidence&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)closeAttendanceEvidence();}}><div className="worker-modal evidence-modal"><div className="modal-head"><div><label className="eyebrow">PRIVATE ATTENDANCE EVIDENCE</label><h2>Worker selfies</h2><p>{evidence.worker_name} · {evidence.worker_code}</p></div><button type="button" className="icon-button" onClick={closeAttendanceEvidence} aria-label="Close selfie viewer"><X/></button></div>
  <p className="modal-hint">Images are available only to administrators through temporary private links. Links expire after five minutes.</p>
  {evidenceLoading?<div className="empty-state">Loading private selfies…</div>:<>
   {evidenceError&&<div className="auth-error">{evidenceError}</div>}
   <div className="evidence-grid">
    <div className="evidence-card"><div className="evidence-card-head"><strong>Punch-in selfie</strong><small>{evidence.punch_in?new Date(evidence.punch_in).toLocaleString("en-IN"):"No punch-in time"}</small></div>{punchInImageUrl?<a href={punchInImageUrl} target="_blank" rel="noreferrer"><img src={punchInImageUrl} alt={`Punch-in selfie for ${evidence.worker_name}`}/></a>:<div className="evidence-missing">{evidence.punch_in_photo?"Image unavailable or access denied.":"No punch-in selfie was saved."}</div>}</div>
    <div className="evidence-card"><div className="evidence-card-head"><strong>Punch-out selfie</strong><small>{evidence.punch_out?new Date(evidence.punch_out).toLocaleString("en-IN"):"Not punched out"}</small></div>{punchOutImageUrl?<a href={punchOutImageUrl} target="_blank" rel="noreferrer"><img src={punchOutImageUrl} alt={`Punch-out selfie for ${evidence.worker_name}`}/></a>:<div className="evidence-missing">{evidence.punch_out_photo?"Image unavailable or access denied.":"No punch-out selfie saved yet."}</div>}</div>
   </div>
  </>}
  <div className="modal-actions"><button type="button" className="secondary" onClick={closeAttendanceEvidence}>Close</button></div>
 </div></div>}
 {manualOpen&&<div className="modal-backdrop"><form className="worker-modal" onSubmit={saveManualAttendance}><div className="modal-head"><div><label className="eyebrow">ADMIN ATTENDANCE ENTRY</label><h2>Record missed attendance</h2><p>Use when a painter worked but could not punch because of connectivity problems.</p></div><button type="button" className="icon-button" onClick={()=>setManualOpen(false)}><X/></button></div><label className="form-label">Painter *</label><select className="form-input" required value={manualForm.worker_id} onChange={e=>setManualForm({...manualForm,worker_id:e.target.value})}><option value="">Select painter</option>{workers.map(w=><option key={w.id} value={w.id}>{w.worker_code} · {w.full_name}</option>)}</select><label className="form-label">Site (optional)</label><select className="form-input" value={manualForm.site_id} onChange={e=>setManualForm({...manualForm,site_id:e.target.value})}><option value="">No site selected</option>{sites.filter(s=>s.is_active).map(s=><option key={s.id} value={s.id}>{s.site_name}</option>)}</select><label className="form-label">Punch-in *</label><input className="form-input" type="datetime-local" required value={manualForm.punch_in} onChange={e=>setManualForm({...manualForm,punch_in:e.target.value})}/><label className="form-label">Punch-out *</label><input className="form-input" type="datetime-local" required value={manualForm.punch_out} onChange={e=>setManualForm({...manualForm,punch_out:e.target.value})}/><label className="form-label">Reason *</label><textarea className="form-input" required minLength={5} value={manualForm.reason} onChange={e=>setManualForm({...manualForm,reason:e.target.value})}/><p className="modal-hint">This record is marked admin-entered. No GPS or selfie is collected.</p>{error&&<div className="auth-error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setManualOpen(false)}>Cancel</button><button className="primary" disabled={manualSaving}>{manualSaving?"Saving…":"Save attendance"}</button></div></form></div>}
 {correction&&<div className="modal-backdrop"><form className="worker-modal" onSubmit={saveCorrection}><div className="modal-head"><div><label className="eyebrow">ATTENDANCE AUDIT</label><h2>Correct attendance</h2><p>{correction.worker_name} · {correction.worker_code}</p></div><button type="button" className="icon-button" onClick={()=>setCorrection(null)}><X/></button></div><label className="form-label">Punch-in *</label><input className="form-input" type="datetime-local" required value={correctionIn} onChange={e=>setCorrectionIn(e.target.value)}/><label className="form-label">Punch-out (leave blank if still open)</label><input className="form-input" type="datetime-local" value={correctionOut} onChange={e=>setCorrectionOut(e.target.value)}/><label className="form-label">Reason for correction *</label><textarea className="form-input" required minLength={5} rows={3} value={correctionReason} onChange={e=>setCorrectionReason(e.target.value)} placeholder="Explain why this attendance record needs correction"/><div className="modal-actions"><button type="button" className="secondary" onClick={()=>setCorrection(null)}>Cancel</button><button className="primary" disabled={correctionSaving}>{correctionSaving?"Saving…":"Save correction"}</button></div></form></div>}
 {siteModal&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setSiteModal(false);}}><form className="worker-modal" onSubmit={saveSite}><div className="modal-head"><div><label className="eyebrow">SITE DIRECTORY</label><h2>{editingSite?"Edit site":"Add construction site"}</h2><p>Site name and address only. No GPS data is collected.</p></div><button type="button" className="icon-button" onClick={()=>setSiteModal(false)}><X/></button></div>
 <label className="form-label">Site name *</label><input className="form-input" required value={siteForm.site_name} onChange={e=>setSiteForm({...siteForm,site_name:e.target.value})} placeholder="e.g. Siddartha Layout"/>
 <label className="form-label">Address / area</label><textarea className="form-input" rows={3} value={siteForm.address} onChange={e=>setSiteForm({...siteForm,address:e.target.value})} placeholder="Enter site address or locality"/>
{error&&<div className="auth-error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setSiteModal(false)}>Cancel</button><button className="primary" disabled={siteSaving}>{siteSaving?"Saving…":editingSite?"Save site":"Create site"}</button></div></form></div>}
 {resetWorker&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!resetSaving)setResetWorker(null);}}><form className="worker-modal" onSubmit={resetWorkerPin}><div className="modal-head"><div><label className="eyebrow">SECURE WORKER ACCESS</label><h2>Reset worker PIN</h2><p>{resetWorker.full_name} · {resetWorker.worker_code}</p></div><button type="button" className="icon-button" onClick={()=>setResetWorker(null)} disabled={resetSaving}><X/></button></div><label className="form-label">New 6-digit PIN *</label><input className="form-input" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} pattern="[0-9]{6}" required value={resetPin} onChange={e=>setResetPin(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="Enter new 6-digit PIN"/><p className="modal-hint">This replaces the painter's current PIN immediately. Share the new PIN privately with the painter.</p>{error&&<div className="auth-error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setResetWorker(null)} disabled={resetSaving}>Cancel</button><button className="primary" disabled={resetSaving||resetPin.length!==6}>{resetSaving?"Resetting…":"Reset PIN"}</button></div></form></div>}
{loginWorker&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!loginSaving)setLoginWorker(null);}}><form className="worker-modal" onSubmit={createWorkerLogin}><div className="modal-head"><div><label className="eyebrow">SECURE WORKER ACCESS</label><h2>Create worker login</h2><p>{loginWorker.full_name} · {loginWorker.worker_code}</p></div><button type="button" className="icon-button" onClick={()=>setLoginWorker(null)} disabled={loginSaving}><X/></button></div><label className="form-label">Set a 6-digit PIN *</label><input className="form-input" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} pattern="[0-9]{6}" required value={loginPin} onChange={e=>setLoginPin(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="Enter 6-digit PIN"/><p className="modal-hint">The painter will sign in using this Worker ID and PIN. Share the PIN privately. PainterTrack does not store the PIN in its business tables.</p>{error&&<div className="auth-error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setLoginWorker(null)} disabled={loginSaving}>Cancel</button><button className="primary" disabled={loginSaving||loginPin.length!==6}>{loginSaving?"Creating login…":"Create login"}</button></div></form></div>}
 {modal&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(false);}}><form className="worker-modal" onSubmit={saveWorker}><div className="modal-head"><div><label className="eyebrow">WORKFORCE ROSTER</label><h2>{editing?"Edit painter":"Add new painter"}</h2><p>{editing?`Worker ID: ${editing.worker_code}`:"A unique Worker ID will be generated automatically."}</p></div><button type="button" className="icon-button" onClick={()=>setModal(false)}><X/></button></div>
 <label className="form-label">Painter full name *</label><input className="form-input" required value={form.full_name} onChange={e=>setForm({...form,full_name:e.target.value})} placeholder="Enter full name"/><label className="form-label">Phone number</label><input className="form-input" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="Optional phone number"/>
 <div className="form-grid"><div><label className="form-label">Daily salary (₹) *</label><input className="form-input" type="number" min="1" step="0.01" required value={form.daily_salary} onChange={e=>setForm({...form,daily_salary:e.target.value})} placeholder="e.g. 850"/></div><div><label className="form-label">Joining date</label><input className="form-input" type="date" value={form.joining_date} onChange={e=>setForm({...form,joining_date:e.target.value})}/></div></div>
 <label className="form-label">Worker login PIN (optional, 6 digits)</label><input className="form-input" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} pattern="[0-9]{6}" value={form.pin} onChange={e=>setForm({...form,pin:e.target.value.replace(/\D/g,"").slice(0,6)})} placeholder="Set a 6-digit PIN"/><p className="modal-hint">If you set a PIN, PainterTrack creates a Worker ID + PIN login securely. If you leave it blank, you can create the painter record without enabling login. Existing logins cannot be reset from this form yet.</p>
 <label className="form-label">Current site assignment (optional)</label><select className="form-input" value={form.site_id} onChange={e=>setForm({...form,site_id:e.target.value})}><option value="">No site assigned</option>{sites.map(s=><option key={s.id} value={s.id}>{s.site_name}</option>)}</select><p className="modal-hint">You can change this assignment whenever the painter moves to another site. Past attendance records will not be changed. The painter can still select the actual site when punching in. No GPS is collected.</p>
 <div className="modal-actions"><button type="button" className="secondary" onClick={()=>setModal(false)}>Cancel</button><button className="primary" disabled={saving}>{saving?"Saving…":editing?"Save changes":"Create painter"}</button></div></form></div>}
 
 {paymentModal&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setPaymentModal(null);}}><form className="worker-modal" onSubmit={recordPayment}><div className="modal-head"><div><label className="eyebrow">PAYROLL PAYMENT</label><h2>Record actual payment</h2><p>{paymentModal.worker?.full_name} · Balance ₹{Number(paymentModal.remaining).toLocaleString("en-IN")}</p></div><button type="button" className="icon-button" onClick={()=>setPaymentModal(null)}><X/></button></div><label className="form-label">Amount paid (₹) *</label><input className="form-input" type="number" min="0.01" step="0.01" max={paymentModal.remaining} required value={paymentForm.amount} onChange={e=>setPaymentForm({...paymentForm,amount:e.target.value})}/><div className="form-grid"><div><label className="form-label">Payment method *</label><select className="form-input" value={paymentForm.payment_method} onChange={e=>setPaymentForm({...paymentForm,payment_method:e.target.value})}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option></select></div><div><label className="form-label">Actual payment date & time *</label><input className="form-input" type="datetime-local" required value={paymentForm.paid_at} onChange={e=>setPaymentForm({...paymentForm,paid_at:e.target.value})}/></div></div><label className="form-label">Transaction reference (optional)</label><input className="form-input" value={paymentForm.transaction_reference} onChange={e=>setPaymentForm({...paymentForm,transaction_reference:e.target.value})} placeholder="UPI reference / bank reference / note"/>{error&&<div className="auth-error">{error}</div>}<p className="modal-hint">Record this only after the money has actually been paid. Multiple partial payments are supported.</p><div className="modal-actions"><button type="button" className="secondary" onClick={()=>setPaymentModal(null)}>Cancel</button><button className="primary" disabled={payrollBusy}>{payrollBusy?"Saving…":"Save payment"}</button></div></form></div>}
 {advanceModal&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setAdvanceModal(false);}}><form className="worker-modal" onSubmit={saveAdvance}><div className="modal-head"><div><label className="eyebrow">WORKER ADVANCE</label><h2>Record advance</h2><p>Record money already given to the painter.</p></div><button type="button" className="icon-button" onClick={()=>setAdvanceModal(false)}><X/></button></div><label className="form-label">Painter *</label><select className="form-input" required value={advanceForm.worker_id} onChange={e=>setAdvanceForm({...advanceForm,worker_id:e.target.value})}><option value="">Select painter</option>{workers.filter(w=>w.is_active).map(w=><option key={w.id} value={w.id}>{w.worker_code} · {w.full_name}</option>)}</select><div className="form-grid"><div><label className="form-label">Amount (₹) *</label><input className="form-input" type="number" min="0.01" step="0.01" required value={advanceForm.amount} onChange={e=>setAdvanceForm({...advanceForm,amount:e.target.value})}/></div><div><label className="form-label">Date *</label><input className="form-input" type="date" required value={advanceForm.advance_date} onChange={e=>setAdvanceForm({...advanceForm,advance_date:e.target.value})}/></div></div><label className="form-label">Payment method</label><select className="form-input" value={advanceForm.payment_method} onChange={e=>setAdvanceForm({...advanceForm,payment_method:e.target.value})}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option></select><label className="form-label">Notes (optional)</label><textarea className="form-input" rows={3} value={advanceForm.notes} onChange={e=>setAdvanceForm({...advanceForm,notes:e.target.value})}/>{error&&<div className="auth-error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setAdvanceModal(false)}>Cancel</button><button className="primary" disabled={saving}>{saving?"Saving…":"Record advance"}</button></div></form></div>}
 </div>;
}
async function compressSelfie(file:File):Promise<Blob>{
 const bitmap=await createImageBitmap(file);const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
 const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
 const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Could not process selfie image.");ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 let quality=.84;let blob:Blob|null=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",quality));
 while(blob&&blob.size>350*1024&&quality>.66){quality=Math.max(.66,quality-.06);blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",quality));}
 if(!blob)throw new Error("Your browser could not create a WebP image.");return blob;
}
function initials(s:string){return s.trim().split(/\s+/).slice(0,2).map(x=>x[0]?.toUpperCase()||"").join("")||"NP";}
function exportCSV(rows:Worker[]){const data=[["Worker ID","Full name","Phone","Joining date","Daily salary","Site","Active"],...rows.map(w=>[w.worker_code,w.full_name,w.phone||"",w.joining_date||"",w.daily_salary??"",w.site_name||"",w.is_active?"Yes":"No"])];const csv=data.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(",")).join("\r\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="naksha-painters.csv";a.click();URL.revokeObjectURL(url);}
function Brand(){return <div className="brand auth-brand"><div className="mark"><Paintbrush/></div><div><b>NAKSHA</b><small>PAINTINGS</small></div></div>;}
