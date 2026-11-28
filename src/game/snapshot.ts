/** Reject stale HTTP/poll responses which may arrive after newer SSE snapshots. */
export function isNewerSnapshot(current: {version:number;serverNow:number}|null, next: {version:number;serverNow:number}):boolean {
 return current===null || next.version>current.version || (next.version===current.version && next.serverNow>=current.serverNow);
}
