import { describe, it, expect } from 'vitest';
import { extractRepeatFromTitle } from '@jotter/title-parser';

describe('@jotter/title-parser weekday recurrence', () => {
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

  it('respects ignoredKeywords in extractRepeatFromTitle', () => {
    const res = extractRepeatFromTitle('Meeting every monday', 'en', new Set(['every monday']));
    expect(res.repeat).toBeNull();
    expect(res.cleanTitle).toBe('Meeting every monday');
  });
});
