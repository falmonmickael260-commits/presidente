import { describe, expect, it } from 'vitest';
import { isNewerSnapshot } from './snapshot';
describe('authoritative table snapshots',()=>{
 it('ignores a delayed action or poll even when its clock is later',()=>expect(isNewerSnapshot({version:12,serverNow:100},{version:11,serverNow:110})).toBe(false));
 it('ignores older same-version messages',()=>expect(isNewerSnapshot({version:12,serverNow:100},{version:12,serverNow:99})).toBe(false));
 it('accepts new versions and first snapshots',()=>{expect(isNewerSnapshot({version:12,serverNow:100},{version:13,serverNow:101})).toBe(true);expect(isNewerSnapshot(null,{version:0,serverNow:1})).toBe(true)});
});
