import { buildQuestions, reviewQuestions } from './activities';
import { WORLDS, LETTERS } from './content';
import type { Question } from './activities';

const RUNS = 3;

function checkQuestion(q: Question, where: string) {
  expect(typeof q.key).toBe('string');
  expect(q.key.length).toBeGreaterThan(0);

  if (q.options && q.answer !== undefined && q.mode !== 'order') {
    const ids = q.options.map(o => o.id);
    // The correct answer is always among the options.
    expect({ where, present: ids.includes(q.answer) }).toEqual({ where, present: true });
    // No duplicate option ids.
    expect({ where, unique: new Set(ids).size === ids.length }).toEqual({ where, unique: true });
  }

  if (q.mode === 'order' && q.answerOrder && q.tiles) {
    const tileIds = q.tiles.map(t => t.id).sort();
    expect({ where, same: [...q.answerOrder].sort() }).toEqual({ where, same: tileIds });
  }
}

describe('Qaida invariants', () => {
  const stations = WORLDS.flatMap(w => w.stations.map(s => ({ world: w.id, station: s })));

  it('has stations to test', () => {
    expect(stations.length).toBeGreaterThan(20);
  });

  it.each(stations.map(s => [s.station.id, s] as const))(
    'station %s builds valid questions every run',
    (_id, { world, station }) => {
      for (let run = 0; run < RUNS; run++) {
        const qs = buildQuestions(station, world);
        expect(qs.length).toBeGreaterThan(0);
        qs.forEach(q => checkQuestion(q, `${station.id}#${run}`));
      }
    },
  );

  it('review questions for letters include the correct letter with 4 unique options', () => {
    for (let run = 0; run < 12; run++) {
      const L = LETTERS[Math.floor(Math.random() * LETTERS.length)];
      const [q] = reviewQuestions([`letter:${L.id}`], 1);
      expect(q.answer).toBe(L.id);
      expect(q.options!.some(o => o.id === L.id)).toBe(true);
      expect(q.options!.length).toBe(4);
      expect(new Set(q.options!.map(o => o.id)).size).toBe(4);
    }
  });
});
