import type PocketBase from 'pocketbase';
import { abortable } from './abortable.ts';
export interface DriveEstimate { seconds: number; distanceMeters: number; fetchedAt: number }
export { TRAFFIC_REFRESH_MS } from './traffic-poller.ts';
export function routeConfigured(origin?: string, destination?: string) {
  return Boolean(origin?.trim() && destination?.trim());
}
export function driveDuration(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}
export function driveArrival(seconds:number, departureTime:number, clock:{timezone?:string;format?:'12'|'24'}={}) {
  const departure=new Date(departureTime), arrival=new Date(departureTime+seconds*1000);
  let zone=clock.timezone || undefined;
  try { new Intl.DateTimeFormat('en-US',{timeZone:zone}); } catch { zone=undefined; }
  const day=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'numeric',day:'numeric'});
  return new Intl.DateTimeFormat('en-US',{
    timeZone:zone,hour:'numeric',minute:'2-digit',
    ...(clock.format==='24'?{hourCycle:'h23' as const}:{hour12:true}),
    ...(day.format(departure)!==day.format(arrival)?{month:'short' as const,day:'numeric'}:{}),
  }).format(arrival);
}
export function mapsRoute(origin: string, destination: string) {
  return 'https://www.google.com/maps/dir/?' + new URLSearchParams({ api:'1', origin, destination, travelmode:'driving' });
}
export function estimateRequest(client: PocketBase, path: string, signal: AbortSignal, settings?: { origin?: string; destination?: string; avoidTolls?:boolean }) {
  return abortable(() => client.send<DriveEstimate>(path, { method:settings ? 'POST' : 'GET', ...(settings ? { body:settings } : {}), signal, requestKey:null }), signal);
}
