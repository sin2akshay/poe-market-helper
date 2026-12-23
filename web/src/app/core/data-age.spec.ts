import { ageLabel, isStale } from './data-age';

describe('data age', () => {
  const now = 1_700_000_000_000;
  const ago = (minutes: number) => now - minutes * 60_000;

  it('labels minutes, hours and days', () => {
    expect(ageLabel(ago(5), now)).toBe('5 min old');
    expect(ageLabel(ago(375), now)).toBe('6 h 15 min old');
    expect(ageLabel(ago(3 * 24 * 60), now)).toBe('3 days old');
  });

  it('warns after two hours', () => {
    expect(isStale(ago(120), now)).toBeFalse();
    expect(isStale(ago(121), now)).toBeTrue();
  });
});
