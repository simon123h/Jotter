import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  extractBucketFromTitle,
  extractPriorityFromTitle,
  extractRepeatFromTitle,
  extractTagsFromTitle,
  getKeywordMatches,
  parseDateFromTitle,
  parseTitleState,
} from '@jotter/shared/title-parser';

describe('@jotter/shared/title-parser weekday recurrence', () => {
  it('parses English weekday and workweek rules', () => {
    expect(extractRepeatFromTitle('Standup every monday', 'en')).toEqual({
      cleanTitle: 'Standup',
      repeat: { every: 1, unit: 'week', weekdays: ['mon'] },
      matchedKeyword: 'every monday',
    });
    expect(extractRepeatFromTitle('Check inbox every weekday', 'en')).toEqual({
      cleanTitle: 'Check inbox',
      repeat: { every: 1, unit: 'week', weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'] },
      matchedKeyword: 'every weekday',
    });
    expect(extractRepeatFromTitle('Trash every fri', 'en').repeat).toEqual({
      every: 1,
      unit: 'week',
      weekdays: ['fri'],
    });
  });

  it('parses German weekday and workweek rules', () => {
    expect(extractRepeatFromTitle('Müll rausbringen jeden montag', 'de')).toEqual({
      cleanTitle: 'Müll rausbringen',
      repeat: { every: 1, unit: 'week', weekdays: ['mon'] },
      matchedKeyword: 'jeden montag',
    });
    expect(extractRepeatFromTitle('Post prüfen jeden werktag', 'de').repeat).toEqual({
      every: 1,
      unit: 'week',
      weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'],
    });
    expect(extractRepeatFromTitle('Sport mittwochs', 'de').repeat).toEqual({
      every: 1,
      unit: 'week',
      weekdays: ['wed'],
    });
  });

  it('parses French weekday and workweek rules', () => {
    expect(extractRepeatFromTitle('Réunion chaque lundi', 'fr')).toEqual({
      cleanTitle: 'Réunion',
      repeat: { every: 1, unit: 'week', weekdays: ['mon'] },
      matchedKeyword: 'chaque lundi',
    });
    expect(extractRepeatFromTitle('Trier mails tous les jours ouvrés', 'fr').repeat).toEqual({
      every: 1,
      unit: 'week',
      weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'],
    });
  });

  it('parses Spanish weekday and workweek rules', () => {
    expect(extractRepeatFromTitle('Revisión cada martes', 'es')).toEqual({
      cleanTitle: 'Revisión',
      repeat: { every: 1, unit: 'week', weekdays: ['tue'] },
      matchedKeyword: 'cada martes',
    });
    expect(extractRepeatFromTitle('Revisar correo entre semana', 'es').repeat).toEqual({
      every: 1,
      unit: 'week',
      weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'],
    });
    expect(extractRepeatFromTitle('Clase todos los miércoles', 'es').repeat).toEqual({
      every: 1,
      unit: 'week',
      weekdays: ['wed'],
    });
  });

  it('parses interval rules across locales and returns null when unmatched', () => {
    expect(extractRepeatFromTitle('Water plants every other day', 'en').repeat).toEqual({ every: 2, unit: 'day' });
    expect(extractRepeatFromTitle('Sync every week', 'en').repeat).toEqual({ every: 1, unit: 'week' });
    expect(extractRepeatFromTitle('Budget jeden zweiten monat', 'de').repeat).toEqual({ every: 2, unit: 'month' });
    expect(extractRepeatFromTitle('Bilan tous les deux ans', 'fr').repeat).toEqual({ every: 2, unit: 'year' });
    expect(extractRepeatFromTitle('Pago cada mes', 'es').repeat).toEqual({ every: 1, unit: 'month' });
    expect(extractRepeatFromTitle('Just a normal task', 'en')).toEqual({
      cleanTitle: 'Just a normal task',
      repeat: null,
      matchedKeyword: null,
    });
  });

  it('respects ignoredKeywords in extractRepeatFromTitle', () => {
    const res = extractRepeatFromTitle('Meeting every monday', 'en', new Set(['every monday']));
    expect(res.repeat).toBeNull();
    expect(res.cleanTitle).toBe('Meeting every monday');
  });
});

describe('@jotter/shared/title-parser date parsing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Wednesday, 2026-06-10 12:00 local time
    vi.setSystemTime(new Date(2026, 5, 10, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns empty result for empty title or title without dates', () => {
    expect(parseDateFromTitle('', 'en')).toEqual({
      cleanTitle: '',
      dueDate: null,
      plannedDate: null,
      matchedKeyword: null,
      matchedPlanned: null,
      matchedDue: null,
    });
    expect(parseDateFromTitle('Plain task', 'en').plannedDate).toBeNull();
  });

  it('parses explicit German/European dates (full year, 2-digit year, rollover)', () => {
    expect(parseDateFromTitle('Tax 21.5.2027', 'de').plannedDate).toBe('2027-05-21');
    expect(parseDateFromTitle('Tax 21.5.27', 'de').plannedDate).toBe('2027-05-21');
    // Past day in current year rolls over to next year
    expect(parseDateFromTitle('Birthday 1.2.', 'de').plannedDate).toBe('2027-02-01');
    // Future day in current year stays in current year
    expect(parseDateFromTitle('Party 20.12.', 'de').plannedDate).toBe('2026-12-20');
  });

  it('parses explicit US slash dates (full year, 2-digit year, rollover)', () => {
    expect(parseDateFromTitle('Tax 5/21/2027', 'en').plannedDate).toBe('2027-05-21');
    expect(parseDateFromTitle('Tax 5/21/27', 'en').plannedDate).toBe('2027-05-21');
    expect(parseDateFromTitle('Review 2/1', 'en').plannedDate).toBe('2027-02-01');
    expect(parseDateFromTitle('Launch 12/20', 'en').plannedDate).toBe('2026-12-20');
  });

  it('parses relative keywords in English and German', () => {
    expect(parseDateFromTitle('Call today', 'en').plannedDate).toBe('2026-06-10');
    expect(parseDateFromTitle('Call tomorrow', 'en').plannedDate).toBe('2026-06-11');
    expect(parseDateFromTitle('Call day after tomorrow', 'en').plannedDate).toBe('2026-06-12');
    expect(parseDateFromTitle('Call next week', 'en').plannedDate).toBe('2026-06-17');
    expect(parseDateFromTitle('Call next month', 'en').plannedDate).toBe('2026-07-10');
    expect(parseDateFromTitle('Call in 3 days', 'en').plannedDate).toBe('2026-06-13');
    expect(parseDateFromTitle('Call in 2 weeks', 'en').plannedDate).toBe('2026-06-24');
    expect(parseDateFromTitle('Call in 2 months', 'en').plannedDate).toBe('2026-08-10');
    expect(parseDateFromTitle('Call in 1 year', 'en').plannedDate).toBe('2027-06-10');

    expect(parseDateFromTitle('Anruf heute', 'de').plannedDate).toBe('2026-06-10');
    expect(parseDateFromTitle('Anruf morgen', 'de').plannedDate).toBe('2026-06-11');
    expect(parseDateFromTitle('Anruf mor', 'de').plannedDate).toBe('2026-06-11');
    expect(parseDateFromTitle('Call Tom', 'en')).toMatchObject({ cleanTitle: 'Call Tom', plannedDate: null, dueDate: null });
    expect(parseDateFromTitle('Anruf übermorgen', 'de').plannedDate).toBe('2026-06-12');
    expect(parseDateFromTitle('Anruf nächste woche', 'de').plannedDate).toBe('2026-06-17');
    expect(parseDateFromTitle('Anruf nächster monat', 'de').plannedDate).toBe('2026-07-10');
    expect(parseDateFromTitle('Anruf in 4 tagen', 'de').plannedDate).toBe('2026-06-14');
    expect(parseDateFromTitle('Anruf in 2 wochen', 'de').plannedDate).toBe('2026-06-24');
    expect(parseDateFromTitle('Anruf in 3 monaten', 'de').plannedDate).toBe('2026-09-10');
    expect(parseDateFromTitle('Anruf in 2 jahren', 'de').plannedDate).toBe('2028-06-10');
  });

  it('clamps month and year arithmetic to the end of shorter target months', () => {
    vi.setSystemTime(new Date(2026, 0, 31, 12, 0, 0));
    expect(parseDateFromTitle('Pay rent next month', 'en').plannedDate).toBe('2026-02-28');
    expect(parseDateFromTitle('Miete nächster monat', 'de').plannedDate).toBe('2026-02-28');
    expect(parseDateFromTitle('Review in 1 month', 'en').plannedDate).toBe('2026-02-28');
    expect(parseDateFromTitle('Review in 3 months', 'en').plannedDate).toBe('2026-04-30');

    vi.setSystemTime(new Date(2024, 0, 31, 12, 0, 0));
    expect(parseDateFromTitle('Pay rent next month', 'en').plannedDate).toBe('2024-02-29');

    vi.setSystemTime(new Date(2024, 1, 29, 12, 0, 0));
    expect(parseDateFromTitle('Annual check in 1 year', 'en').plannedDate).toBe('2025-02-28');
  });

  it('parses weekdays and next weekday in English and German', () => {
    // 2026-06-10 is Wednesday -> Friday is 2026-06-12, next Friday is 2026-06-19
    expect(parseDateFromTitle('Demo friday', 'en').plannedDate).toBe('2026-06-12');
    expect(parseDateFromTitle('Demo next friday', 'en').plannedDate).toBe('2026-06-19');
    // Wednesday wraps to next week
    expect(parseDateFromTitle('Standup wednesday', 'en').plannedDate).toBe('2026-06-17');
    expect(parseDateFromTitle('Standup nächsten montag', 'de').plannedDate).toBe('2026-06-22');
    expect(parseDateFromTitle('Termin freitag', 'de').plannedDate).toBe('2026-06-12');
  });

  it('distinguishes planned dates from deadline markers (! and until/bis)', () => {
    const bang = parseDateFromTitle('Ship report !friday', 'en');
    expect(bang).toEqual({
      cleanTitle: 'Ship report',
      dueDate: '2026-06-12',
      plannedDate: null,
      matchedKeyword: '!friday',
      matchedPlanned: null,
      matchedDue: '!friday',
    });

    const both = parseDateFromTitle('Draft tomorrow until friday', 'en');
    expect(both).toEqual({
      cleanTitle: 'Draft',
      plannedDate: '2026-06-11',
      dueDate: '2026-06-12',
      matchedKeyword: 'tomorrow until friday',
      matchedPlanned: 'tomorrow',
      matchedDue: 'until friday',
    });

    const de = parseDateFromTitle('Bericht bis freitag', 'de');
    expect(de.dueDate).toBe('2026-06-12');
    expect(de.matchedDue).toBe('bis freitag');
    expect(de.cleanTitle).toBe('Bericht');
  });

  it('respects ignoredKeywords for dates with or without deadline marker', () => {
    expect(parseDateFromTitle('Ship !friday', 'en', new Set(['!friday'])).dueDate).toBeNull();
    expect(parseDateFromTitle('Ship until friday', 'en', new Set(['friday'])).dueDate).toBeNull();
  });
});

describe('@jotter/shared/title-parser tags, buckets, priorities, state, and matches', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 10, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('extracts tags and respects ignoredKeywords', () => {
    expect(extractTagsFromTitle('', undefined)).toEqual({ cleanTitle: '', tags: [] });
    expect(extractTagsFromTitle('Fix #Backend #UI bug', new Set(['#ui']))).toEqual({
      cleanTitle: 'Fix #UI bug',
      tags: ['backend'],
    });
  });

  it('extracts matching buckets only and respects ignoredKeywords', () => {
    expect(extractBucketFromTitle('', ['todo'])).toEqual({ cleanTitle: '', bucket: null });
    expect(extractBucketFromTitle('Task /unknown', ['todo'])).toEqual({
      cleanTitle: 'Task /unknown',
      bucket: null,
    });
    expect(extractBucketFromTitle('Task /Todo', ['todo'])).toEqual({
      cleanTitle: 'Task',
      bucket: 'todo',
    });
    expect(extractBucketFromTitle('Task /todo', ['todo'], new Set(['/todo']))).toEqual({
      cleanTitle: 'Task /todo',
      bucket: null,
    });
  });

  it('extracts priorities p1-p4 and respects ignoredKeywords', () => {
    expect(extractPriorityFromTitle('')).toEqual({ cleanTitle: '', priority: null, matchedPriority: null });
    expect(extractPriorityFromTitle('Alert p1')).toEqual({ cleanTitle: 'Alert', priority: 'urgent', matchedPriority: 'p1' });
    expect(extractPriorityFromTitle('Alert /P2')).toEqual({ cleanTitle: 'Alert', priority: 'high', matchedPriority: 'P2' });
    expect(extractPriorityFromTitle('Alert p3')).toEqual({ cleanTitle: 'Alert', priority: 'medium', matchedPriority: 'p3' });
    expect(extractPriorityFromTitle('Alert p4')).toEqual({ cleanTitle: 'Alert', priority: 'low', matchedPriority: 'p4' });
    expect(extractPriorityFromTitle('Alert p1', new Set(['p1']))).toEqual({
      cleanTitle: 'Alert p1',
      priority: null,
      matchedPriority: null,
    });
    expect(extractPriorityFromTitle('No priority')).toEqual({
      cleanTitle: 'No priority',
      priority: null,
      matchedPriority: null,
    });
  });

  it('combines all parsers in parseTitleState', () => {
    const state = parseTitleState('Write docs #dev /todo p2 tomorrow !friday every week #ignored', 'en', ['todo', 'done'], ['#ignored']);
    expect(state.cleanTitle).toBe('Write docs #ignored');
    expect(state.tags).toEqual(['dev']);
    expect(state.bucket).toBe('todo');
    expect(state.priority).toBe('high');
    expect(state.matchedPriority).toBe('p2');
    expect(state.plannedDate).toBe('2026-06-11');
    expect(state.dueDate).toBe('2026-06-12');
    expect(state.repeat).toEqual({ every: 1, unit: 'week' });
    expect(state.matchedRepeat).toBe('every week');
  });

  it('returns sorted non-overlapping spans from getKeywordMatches', () => {
    expect(getKeywordMatches('', 'en', ['todo'])).toEqual([]);
    const matches = getKeywordMatches('Ship #release /todo p1 tomorrow !friday every week #skip', 'en', ['todo'], new Set(['#skip']));
    expect(matches.map((m) => [m.type, m.text])).toEqual([
      ['tag', '#release'],
      ['bucket', '/todo'],
      ['priority', 'p1'],
      ['date', 'tomorrow'],
      ['date', '!friday'],
      ['date', 'every week'],
    ]);
  });
});
