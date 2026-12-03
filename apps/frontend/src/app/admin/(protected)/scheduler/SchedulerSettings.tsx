"use client";
import { AdminIcon } from "@/components/admin/AdminIcon";
import { AdminPageHeading } from "@/components/admin/AdminWorkspace";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type Type = "INFOS" | "VIDEOS" | "WEATHER" | "HOROSCOPE_IMPORT";
type Config = {
  parserType: Type; isEnabled: boolean; intervalMinutes: number | null;
  localTime: string | null; timezone: string; nextDueAt: string | null;
  lastScheduledAt: string | null; updatedAt: string;
};
type TvGuideSchedule={enabled:boolean;configured:boolean;ready:boolean;missingFlags:string[];
 localTime:string;timezone:string;requestedDays:number;managedBy:"DATABASE";version:string|null;nextDueAt:string|null};
const names: Record<Type,string> = {
  INFOS:"Actualités RSS/XML", VIDEOS:"Vidéos YouTube",
  WEATHER:"Météo mondiale", HOROSCOPE_IMPORT:"Import Horoscope",
};
const order: Type[] = ["INFOS","VIDEOS","WEATHER","HOROSCOPE_IMPORT"];
export function SchedulerSettings() {
  const router = useRouter();
  const [rows,setRows] = useState<Config[]>([]);
  const [tvGuide,setTvGuide] = useState<TvGuideSchedule|null>(null);
  const [draft,setDraft] = useState<Record<string,string>>({});
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState<Type|"TV_EPG"|null>(null);
  const [enabledDraft,setEnabledDraft] = useState<Record<string,boolean>>({});
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const load = useCallback(async () => {
    const res = await fetch("/api/admin/scheduler-settings",{cache:"no-store"});
    if (res.status===401) { router.replace("/admin/login"); return; }
    if(!res.ok) throw new Error("Impossible de récupérer la configuration du planificateur.");
    const body=await res.json() as {configured:Config[];tvGuide?:TvGuideSchedule};
    if(!Array.isArray(body.configured)) throw new Error("Configuration incorrecte.");
    setRows(body.configured);
    setTvGuide(body.tvGuide??null);
    setEnabledDraft({...Object.fromEntries(body.configured.map(x=>[x.parserType,x.isEnabled])),TV_EPG:body.tvGuide?.configured??false});
    setDraft({...Object.fromEntries(body.configured.map(x=>[
      x.parserType, x.parserType==="HOROSCOPE_IMPORT" ? x.localTime??"06:15" : String(x.intervalMinutes??60)
    ])),TV_EPG:body.tvGuide?.localTime??"04:00"});
  }, [router]);
  useEffect(()=>{let live=true;void (async()=>{try{await load()}catch(e){if(live)setError(String(e))}finally{if(live)setLoading(false)}})();return()=>{live=false};},[load]);
  async function save(row:Config) {
    setError("");setNotice("");
    const horoscope=row.parserType==="HOROSCOPE_IMPORT";
    const enabled=enabledDraft[row.parserType]??row.isEnabled;
    const v=draft[row.parserType]??"";
    const num=Number(v);
    if(!horoscope && (!Number.isInteger(num)||num<15||num>1440)) {
      setError("Indiquez un intervalle entier de 15 à 1440 minutes.");return;
    }
    if(horoscope && (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v)||v<"06:00")) {
      setError("L'import des horoscopes doit être prévu à partir de 06h00.");return;
    }
    setSaving(row.parserType);
    try {
      const res=await fetch("/api/admin/scheduler-settings",{
        method:"PATCH",headers:{"content-type":"application/json"},
        body:JSON.stringify({parserType:row.parserType,isEnabled:enabled,
          intervalMinutes:horoscope?null:num,localTime:horoscope?v:null,
          expectedUpdatedAt:row.updatedAt})
      });
      if(res.status===401){router.replace("/admin/login");return}
      if(!res.ok){const b=await res.json().catch(()=>({})) as {message?:string};throw new Error(b.message||"Enregistrement impossible.")}
      await load();
      setNotice(enabled ? "Configuration enregistrée : parser activé." : "Configuration enregistrée : parser désactivé.");
    }catch(e){setError(e instanceof Error?e.message:String(e))}finally{setSaving(null)}
  }
  async function saveTv() {
    if(!tvGuide)return;
    setError("");setNotice("");
    const localTime=draft.TV_EPG??"";
    if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(localTime)){
      setError("Indiquez une heure EPG valide.");return;
    }
    setSaving("TV_EPG");
    try {
      const res=await fetch("/api/admin/scheduler-settings",{
        method:"PATCH",headers:{"content-type":"application/json"},
        body:JSON.stringify({parserType:"TV_EPG",isEnabled:enabledDraft.TV_EPG??tvGuide.configured,
          localTime,expectedVersion:tvGuide.version})
      });
      if(res.status===401){router.replace("/admin/login");return}
      if(!res.ok){const b=await res.json().catch(()=>({})) as {message?:string};throw new Error(b.message||"Enregistrement EPG impossible.")}
      await load();setNotice("Configuration EPG enregistrée.");
    }catch(e){setError(e instanceof Error?e.message:String(e))}finally{setSaving(null)}
  }
  return <main className="container py-4 py-lg-5">
    <AdminPageHeading title="Automatisation des parsers" description="Préparer les horaires des moteurs de collecte existants." />
    <div role="note" className="alert alert-warning"><strong>Planification automatique.</strong> Chaque parser peut être activé séparément. Les exécutions suivent un verrou global partagé avec les lancements manuels. Les changements ne sont effectifs qu&apos;après enregistrement.</div>
    {error&&<div role="alert" className="alert alert-danger">{error}</div>}
    {notice&&<div role="status" className="alert alert-success">{notice}</div>}
    {loading&&<p>Chargement des paramètres…</p>}
    <div className="row g-3">
    {order.map(type=>{
      const row=rows.find(x=>x.parserType===type);
      if(!row)return null;
      const daily=type==="HOROSCOPE_IMPORT";
      return <div className="col-12 col-lg-6" key={type}><section className="card h-100 shadow-sm lmn-admin-form-surface">
        <div className="card-body">
          <div className="d-flex justify-content-between gap-2">
            <h2 className="h5">{names[type]}</h2>
            <span className={"badge "+(row.isEnabled?"text-bg-success":"text-bg-secondary")}>{row.isEnabled?"Activé":"Désactivé"}</span>
          </div>
          <div className="form-check form-switch mb-3">
            <input className="form-check-input" type="checkbox" role="switch"
              id={"sched-enabled-"+type} checked={enabledDraft[type]??row.isEnabled}
              disabled={saving!==null}
              onChange={e=>setEnabledDraft(old=>({...old,[type]:e.target.checked}))}/>
            <label className="form-check-label" htmlFor={"sched-enabled-"+type}>
              Activer les exécutions automatiques
            </label>
          </div>
          <label htmlFor={"sched-"+type} className="form-label">{daily?"Heure quotidienne (Europe/Paris)":"Intervalle (minutes)"}</label>
          <input id={"sched-"+type} className="form-control" type={daily?"time":"number"}
            min={daily?"06:00":15} max={daily?undefined:1440} step={daily?undefined:15}
            value={draft[type]??""} disabled={saving!==null}
            onChange={e=>setDraft(old=>({...old,[type]:e.target.value}))}/>
          <p className="text-body-secondary small mt-2 mb-2">
            {row.isEnabled ? "Planification activée. Prochaine échéance : " + (row.nextDueAt ? new Date(row.nextDueAt).toLocaleString("fr-FR") : "initialisation en cours") : "Aucune exécution automatique planifiée."}
          </p>
          <button className="btn btn-primary" type="button" disabled={saving!==null}
            onClick={()=>void save(row)}><AdminIcon name="floppy" className="me-2 align-middle" /> {saving===type?"Enregistrement…":"Enregistrer les paramètres"}</button>
        </div>
      </section></div>
    })}
      {tvGuide&&<div className="col-12 col-lg-6">
        <section className="card h-100 shadow-sm lmn-admin-form-surface">
          <div className="card-body">
            <div className="d-flex justify-content-between gap-2">
              <h2 className="h5">Guide TV — Import EPG</h2>
              <span className={"badge "+(tvGuide.enabled?"text-bg-success":"text-bg-secondary")}>
                {tvGuide.enabled?"Activé":"Désactivé"}
              </span>
            </div>
            <p className="small text-body-secondary mb-2">Import quotidien automatique des programmes TV sur {tvGuide.requestedDays} jours.</p>
            <div className="form-check form-switch mb-3">
              <input className="form-check-input" type="checkbox" role="switch" id="sched-enabled-TV_EPG"
                checked={enabledDraft.TV_EPG??tvGuide.configured} disabled={saving!==null}
                onChange={e=>setEnabledDraft(old=>({...old,TV_EPG:e.target.checked}))}/>
              <label className="form-check-label" htmlFor="sched-enabled-TV_EPG">Activer les exécutions automatiques</label>
            </div>
            <div className="mb-3">
              <label className="form-label" htmlFor="sched-TV_EPG">Heure quotidienne ({tvGuide.timezone})</label>
              <input id="sched-TV_EPG" className="form-control" type="time" value={draft.TV_EPG??tvGuide.localTime}
                disabled={saving!==null} onChange={e=>setDraft(old=>({...old,TV_EPG:e.target.value}))}/>
            </div>
            <p className="small text-body-secondary mb-2">
              {tvGuide.enabled?"Planification active. Prochaine échéance : "+(tvGuide.nextDueAt?new Date(tvGuide.nextDueAt).toLocaleString("fr-FR",{timeZone:"Europe/Paris"}):"non déterminée"):
               tvGuide.configured?"Planification configurée mais collecte non autorisée.":"Planification inactive."}
            </p>
            <button className="btn btn-primary me-2 mb-2" type="button" disabled={saving!==null} onClick={()=>void saveTv()}>
              <AdminIcon name="floppy" className="me-2 align-middle"/> {saving==="TV_EPG"?"Enregistrement…":"Enregistrer les paramètres"}
            </button>
            <Link className="btn btn-outline-primary" href="/admin/tv/imports">
              <AdminIcon name="clock-history" className="me-2 align-middle"/>
              Voir les imports Guide TV
            </Link>
          </div>
        </section>
      </div>}
    </div>
    </main>;
}
