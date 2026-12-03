import {
  applySession,
  awardBadges,
  emptyProgress,
  finishStation,
  graduated,
  recordAnswer,
  starsFor,
  dueItems,
  FINAL_STATION_ID,
  GRADUATION_PASS_MARK,
  BOX_DAYS,
} from './progress-engine';
import { WORLDS } from './content';

const NOW = new Date('2026-09-11T10:00:00Z');
const DAY = 86_400_000;

describe('progress-engine', () => {
  describe('starsFor (fraction 0..1)', () => {
    it('maps accuracy thresholds to stars', () => {
      expect(starsFor(1)).toBe(3);
      expect(starsFor(0.95)).toBe(3);
      expect(starsFor(0.949)).toBe(2);
      expect(starsFor(0.85)).toBe(2);
      expect(starsFor(0.849)).toBe(1);
      expect(starsFor(0.7)).toBe(1);
      expect(starsFor(0.699)).toBe(0);
      expect(starsFor(0)).toBe(0);
    });
  });

  describe('recordAnswer (Leitner SRS)', () => {
    it('promotes on correct, caps at the last box, resets on wrong', () => {
      const p = emptyProgress();
      recordAnswer(p, 'a', true, NOW);
      expect(p.srs.a.box).toBe(1);
      for (let i = 0; i < 10; i++) recordAnswer(p, 'a', true, NOW);
      expect(p.srs.a.box).toBe(BOX_DAYS.length - 1);
      recordAnswer(p, 'a', false, NOW);
      expect(p.srs.a.box).toBe(0);
      expect(p.srs.a.wrong).toBe(1);
      expect(p.srs.a.seen).toBe(12);
    });

    it('schedules the next review by box days', () => {
      const p = emptyProgress();
      recordAnswer(p, 'a', true, NOW); // box 1 -> 1 day
      expect(Date.parse(p.srs.a.due) - NOW.getTime()).toBe(BOX_DAYS[1] * DAY);
    });

    it('ignores empty keys and tracks mastery', () => {
      const p = emptyProgress();
      recordAnswer(p, '', true, NOW);
      expect(Object.keys(p.srs)).toHaveLength(0);
      recordAnswer(p, 'a', true, NOW);
      expect(p.mastery.a).toBeGreaterThan(0);
      const m = p.mastery.a;
      recordAnswer(p, 'a', false, NOW);
      expect(p.mastery.a).toBeLessThan(m);
    });

    it('dueItems returns only due, non-mastered cards', () => {
      const p = emptyProgress();
      recordAnswer(p, 'wrong', false, NOW); // box 0, due now
      recordAnswer(p, 'right', true, NOW); // box 1, due in a day
      expect(dueItems(p, 20, NOW)).toEqual(['wrong']);
      expect(dueItems(p, 20, new Date(NOW.getTime() + 2 * DAY)).sort()).toEqual(['right', 'wrong']);
    });
  });

  describe('finishStation', () => {
    it('awards stars, XP (10/correct + 40/20 bonus) and keeps the best result', () => {
      const p = emptyProgress();
      const r = finishStation(p, 'w1s1', 10, 10, 30, NOW);
      expect(r.stars).toBe(3);
      expect(r.pct).toBe(100);
      expect(r.gained).toBe(10 * 10 + 40);
      expect(p.xp).toBe(140);
      expect(p.stations.w1s1.stars).toBe(3);

      const worse = finishStation(p, 'w1s1', 5, 10, 30, NOW);
      expect(worse.stars).toBe(0);
      expect(p.stations.w1s1.stars).toBe(3); // best kept
      expect(p.stations.w1s1.best).toBe(100);
      expect(p.stations.w1s1.attempts).toBe(2);
    });

    it('handles zero total without NaN', () => {
      const p = emptyProgress();
      const r = finishStation(p, 'x', 0, 0, 0, NOW);
      expect(r.pct).toBe(0);
      expect(r.stars).toBe(0);
      expect(r.gained).toBe(0);
    });
  });

  describe('awardBadges', () => {
    it('grants first_steps and perfect once, never twice', () => {
      const p = emptyProgress();
      finishStation(p, 'w1s1', 10, 10, 20, NOW);
      expect(p.badges).toEqual(expect.arrayContaining(['first_steps', 'perfect']));
      expect(awardBadges(p)).toEqual([]);
    });

    it('grants the world badge only when every station has a star', () => {
      const p = emptyProgress();
      const w1 = WORLDS.find(w => w.id === 'w1')!;
      w1.stations.slice(1).forEach(s => finishStation(p, s.id, 8, 10, 10, NOW));
      expect(p.badges).not.toContain('letters');
      finishStation(p, w1.stations[0].id, 8, 10, 10, NOW);
      expect(p.badges).toContain('letters');
    });

    it('grants streak badges from the streak counter', () => {
      const p = emptyProgress();
      p.streak.count = 7;
      expect(awardBadges(p)).toEqual(expect.arrayContaining(['streak3', 'streak7']));
    });
  });

  describe('graduation', () => {
    it('requires the final station best >= pass mark', () => {
      const p = emptyProgress();
      expect(graduated(p)).toBe(false);
      finishStation(p, FINAL_STATION_ID, 8, 10, 10, NOW); // 80
      expect(graduated(p)).toBe(false);
      finishStation(p, FINAL_STATION_ID, 10, 10, 10, NOW);
      expect(p.stations[FINAL_STATION_ID].best).toBeGreaterThanOrEqual(GRADUATION_PASS_MARK);
      expect(graduated(p)).toBe(true);
      expect(p.badges).toContain('graduate');
    });
  });

  describe('applySession', () => {
    it('station session: updates SRS, stats, stars and XP', () => {
      const p = emptyProgress();
      const r = applySession(p, {
        stationId: 'w1s1',
        isReview: false,
        seconds: 45,
        items: [{ key: 'i1', correct: true }, { key: 'i2', correct: false }],
      }, NOW);
      expect(p.srs.i1.box).toBe(1);
      expect(p.srs.i2.box).toBe(0);
      expect(p.stats.answered).toBe(2);
      expect(p.stats.correct).toBe(1);
      expect(r.pct).toBe(50);
      expect(r.stars).toBe(0);
      expect(r.gained).toBe(10);
    });

    it('review session: 6 XP per correct, no stars, counts reviews', () => {
      const p = emptyProgress();
      const r = applySession(p, {
        stationId: null,
        isReview: true,
        seconds: 20,
        items: [{ key: 'a', correct: true }, { key: 'b', correct: true }, { key: 'c', correct: false }],
      }, NOW);
      expect(r.stars).toBe(0);
      expect(r.gained).toBe(12);
      expect(r.pct).toBe(67);
      expect(p.xp).toBe(12);
      expect(p.stats.reviews).toBe(3);
      expect(Object.keys(p.stations)).toHaveLength(0);
    });

    it('empty review session does not divide by zero', () => {
      const r = applySession(emptyProgress(), { stationId: null, isReview: true, seconds: 0, items: [] }, NOW);
      expect(r.pct).toBe(0);
      expect(r.gained).toBe(0);
    });
  });
});
