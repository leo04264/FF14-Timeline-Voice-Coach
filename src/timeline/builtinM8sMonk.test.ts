import { describe, expect, it, vi } from 'vitest';
import payload from '../../public/timelines/m8s-d1-monk.json';
import manifest from '../../public/timelines/index.json';
import { loadBuiltinTimelines } from '../storage/builtinTimelines';
import { DEFAULT_SETTINGS } from '../storage/settings';
import { buildPlaybackPlan } from './playbackPlan';
import { parseAndValidateTimeline } from './validator';
import type { PlayerProfile } from './types';

const name = 'm8s-d1-monk.json';
const parsed = parseAndValidateTimeline(payload);
if (!parsed.ok) throw new Error('M8S D1 MNK 格式無效');
const { timeline } = parsed;
const profile: PlayerProfile = { position: 'D1', job: 'MNK' };
const planFor = (player = profile, selected = ['d1-standard', 'd1-monk']) =>
  buildPlaybackPlan({
    timeline, profile: player, enabledTrackIds: selected,
    countdownMs: timeline.encounter.countdownMs, audio: DEFAULT_SETTINGS.audio,
    collisionWindowMs: 3_000, maxLateMs: DEFAULT_SETTINGS.maxLateMs,
    sessionOffsetMs: 0, speechSupported: true,
  });

describe('M8S D1 武僧內建軸', () => {
  it('經內建清單載入 V2 資料', async () => {
    expect(manifest.filter(file => file === name)).toHaveLength(1);
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => ({
      ok: true,
      json: async () => String(input).endsWith('timelines/index.json') ? [name] : payload,
    })));
    try {
      const [entry] = await loadBuiltinTimelines();
      expect(entry?.status).toBe('valid');
      expect(entry?.id).toBe('builtin-m8s-d1-monk');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('兩軌一起起跑，不需要開王機制軌，也沒有 3 秒內的聲音碰撞', () => {
    const plan = planFor();
    expect(plan.canStart).toBe(true);
    expect(plan.errors).toEqual([]);
    expect(plan.cues).toHaveLength(61);
    expect(plan.warnings.map(w => w.code)).not.toContain('plan.collisions');
    expect(plan.cues[0]?.triggerMs).toBe(-9_000);
    expect(plan.cues.find(c => c.eventId === 'm8s-d1-mnk-return')?.triggerMs).toBe(248_500);
    expect(plan.cues.find(c => c.eventId === 'm8s-d1-mnk-p2-start')?.triggerMs).toBe(442_500);
    const cue = (id: string) => plan.cues.find(c => c.eventId === 'm8s-d1-mnk-' + id);
    expect(cue('odd')).toMatchObject({ triggerMs: 57_500, text: '紅蓮快好' });
    expect(cue('decay')?.triggerMs).toBe(62_000);
    expect(cue('p2-tether-branch')).toMatchObject({
      triggerMs: 560_500, text: '左先二接四引，送 D 二；右先一引三接，送主坦。',
    });
    expect(cue('p2-tether-pass')).toBeUndefined();
    expect(planFor(profile, ['boss-mechanics', 'd1-standard', 'd1-monk']).cues).toEqual(plan.cues);
  });

  it('D2 武僧與 D1 其他職業不會收到這份語音', () => {
    expect(planFor({ position: 'D2', job: 'MNK' }).cues).toHaveLength(0);
    expect(planFor({ position: 'D1', job: 'DRG' }).cues).toHaveLength(0);
  });
});
