import {Injectable,Logger,OnModuleDestroy,OnModuleInit} from "@nestjs/common";
import {ConfigService} from "@nestjs/config";
import {TvImportRunsService} from "./tv-import-runs.service";
import {TvImportExecutionService} from "./tv-import-execution.service";
import {DatabaseService} from "../database/database.service";
import {readTvAutomaticSchedule,parisScheduleParts,tvTimePattern} from "./tv-automatic-schedule";

/** Daily Paris time; preserve a 60-minute dispatch window for temporary contention. */
export function dailyTvImportIsDue(now:Date,target:number|string="04:00"):boolean{
 const localTime=typeof target==="number" ? String(target).padStart(2,"0")+":00" : target;
 if(!tvTimePattern.test(localTime))return false;
 const mins=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3));
 const delta=mins(parisScheduleParts(now).time)-mins(localTime);
 return delta>=0 && delta<60;
}

/** Automatically starts a seven-day private EPG refresh once a day.
 * Off by default. Uses the production authorization gates and the existing
 * DB-wide queue lock and per-day idempotence before starting the worker.
 * Never switches public schedule pointers or bypasses rights checks.
 */
@Injectable()
export class TvImportScheduler implements OnModuleInit,OnModuleDestroy {
 private readonly logger=new Logger(TvImportScheduler.name);
 private timer:ReturnType<typeof setInterval>|undefined;
 private inProgress=false;
 constructor(
  private readonly config:ConfigService,
  private readonly runs:TvImportRunsService,
  private readonly execution:TvImportExecutionService,
  private readonly db:DatabaseService,
 ){}
 onModuleInit(){
  this.timer=setInterval(()=>{void this.tick().catch(error=>this.logFailure(error));},60_000);
  this.timer.unref();
  void this.tick().catch(error=>this.logFailure(error));
 }
 onModuleDestroy():void{
  if(this.timer)clearInterval(this.timer);
  this.timer=undefined;
 }
 private logFailure(error:unknown){
  this.logger.warn("Automatic TV import skipped or failed: "+(error instanceof Error?error.message:String(error)));
 }
 async tick(now=new Date()):Promise<boolean>{
  if(!this.execution.readiness().ready||this.inProgress)return false;
  this.inProgress=true;
  try{
   const schedule=await readTvAutomaticSchedule(this.db,this.config);
   if(!schedule.configured||!dailyTvImportIsDue(now,schedule.localTime))return false;
   const run=await this.runs.create({trigger:"AUTOMATIC",days:7,mode:"STAGING"});
   // A previous instance may already have created/started this day's run.
   // Never start it a second time when the idempotence guard returns it.
   if("alreadyScheduled" in run && run.alreadyScheduled)return false;
   try {
    await this.execution.startRun(run.id,"STAGING");
   } catch(error) {
    // A scheduler-created run must not remain indefinitely QUEUED
    // when dispatch fails before the worker has claimed it.
    await this.runs.failUnstartedRun(run.id).catch(()=>undefined);
    throw error;
   }
   this.logger.log("Automatic TV EPG import started: "+run.id);
   return true;
  }finally{this.inProgress=false;}
 }
}
