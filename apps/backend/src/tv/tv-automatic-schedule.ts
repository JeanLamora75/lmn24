import { ConflictException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DatabaseService } from "../database/database.service";

const KEY = "tvAutomaticSchedule";
export const tvTimePattern = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
export type TvAutomaticSchedule = { configured: boolean; localTime: string; version: string | null };
const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export function parisScheduleParts(now: Date) {
  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return { date: get("year")+"-"+get("month")+"-"+get("day"), time: get("hour")+":"+get("minute") };
}
export function nextTvSchedule(now: Date, localTime: string, lastRunDate?: string): Date | null {
  if (!tvTimePattern.test(localTime)) return null;
  const start = Math.floor(now.getTime()/60_000)*60_000 + 60_000;
  for (let i=0; i<3*24*60; i++) {
    const candidate = new Date(start+i*60_000);
    const p = parisScheduleParts(candidate);
    if (p.time === localTime && p.date !== lastRunDate) return candidate;
  }
  return null;
}
export async function readTvAutomaticSchedule(db: DatabaseService, config: ConfigService): Promise<TvAutomaticSchedule> {
  const row = await db.prisma.setting.findFirst({
    where: { key: KEY, scope: "GLOBAL", scopeId: null },
    select: { value: true, type: true },
  });
  if (!row) return { configured: config.get<string>("TV_IMPORT_AUTOMATIC_ENABLED")==="true", localTime:"04:00", version:null };
  const match = /^(true|false)\|(([01][0-9]|2[0-3]):[0-5][0-9])$/.exec(row.value);
  if (row.type !== "STRING" || !match) throw new ServiceUnavailableException("Configuration EPG invalide.");
  return { configured: match[1]==="true", localTime:match[2]!, version:row.value };
}
export async function writeTvAutomaticSchedule(db: DatabaseService, configured: boolean, localTime: string, expectedVersion: string | null) {
  const value = String(configured)+"|"+localTime;
  const count = expectedVersion === null
    ? await db.prisma.$executeRaw`INSERT INTO public.setting ("key","value","type","scope","description")
        VALUES (${KEY},${value},'STRING','GLOBAL','Planification automatique EPG')
        ON CONFLICT ("key") WHERE "scope"='GLOBAL' DO NOTHING`
    : (await db.prisma.setting.updateMany({
        where:{key:KEY,scope:"GLOBAL",scopeId:null,type:"STRING",value:expectedVersion}, data:{value},
      })).count;
  if (count !== 1) throw new ConflictException("Les paramètres EPG ont changé. Actualisez la page.");
}
