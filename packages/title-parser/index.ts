interface DateRule {
  pattern: RegExp;
  getDate: (matches: RegExpExecArray) => Date;
}

/** `de`, `de-DE`, `de-AT`, ... */
const isGerman = (locale: string) => locale.toLowerCase().startsWith('de');

const formatDate = (date: Date): string => {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const addMonthsClamped = (base: Date, months: number): Date => {
  const targetYear = base.getFullYear();
  const targetMonth = base.getMonth() + months;
  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  return new Date(targetYear, targetMonth, Math.min(base.getDate(), lastDay));
};

const getRules = (locale: string): DateRule[] => {
  const isDe = isGerman(locale);

  const rules: DateRule[] = [
    // 1. Explicit dates (German/European style): 21.5.2026, 21.5.26, 21.5.
    {
      pattern: /(?:^|\s)(\d{1,2})\.(\d{1,2})\.(?:(\d{4}|\d{2}))?(?=\s|$)/i,
      getDate: (match) => {
        const day = parseInt(match[1], 10);
        const month = parseInt(match[2], 10);
        let year = match[3] ? parseInt(match[3], 10) : null;

        const now = new Date();
        if (year === null) {
          year = now.getFullYear();
          const target = new Date(year, month - 1, day);
          const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          if (target < todayZero) {
            target.setFullYear(year + 1);
          }
          return target;
        } else {
          if (year < 100) {
            year += 2000;
          }
          return new Date(year, month - 1, day);
        }
      },
    },
    // 2. Explicit dates (US style, slash): 5/21/2026, 5/21/26, 5/21
    {
      pattern: /(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?=\s|$)/i,
      getDate: (match) => {
        const month = parseInt(match[1], 10);
        const day = parseInt(match[2], 10);
        let year = match[3] ? parseInt(match[3], 10) : null;

        const now = new Date();
        if (year === null) {
          year = now.getFullYear();
          const target = new Date(year, month - 1, day);
          const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          if (target < todayZero) {
            target.setFullYear(year + 1);
          }
          return target;
        } else {
          if (year < 100) {
            year += 2000;
          }
          return new Date(year, month - 1, day);
        }
      },
    },
    // 3. Today / Heute
    {
      pattern: isDe ? /(?:^|\s)(heute|heu)(?=\s|$)/i : /(?:^|\s)(today|tod)(?=\s|$)/i,
      getDate: () => new Date(),
    },
    // 4. Tomorrow / Morgen
    {
      pattern: isDe ? /(?:^|\s)(morgen|mor)(?=\s|$)/i : /(?:^|\s)(tomorrow|tom)(?=\s|$)/i,
      getDate: () => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        return d;
      },
    },
    // 4b. Day after tomorrow / Übermorgen
    {
      pattern: isDe ? /(?:^|\s)(\u00fcbermorgen)(?=\s|$)/i : /(?:^|\s)((?:the\s+)?day after tomorrow)(?=\s|$)/i,
      getDate: () => {
        const d = new Date();
        d.setDate(d.getDate() + 2);
        return d;
      },
    },
    // 5. Next week / Nächste Woche
    {
      pattern: isDe ? /(?:^|\s)(n\u00e4chste woche|n\u00e4c)(?=\s|$)/i : /(?:^|\s)(next week|nex)(?=\s|$)/i,
      getDate: () => {
        const d = new Date();
        d.setDate(d.getDate() + 7);
        return d;
      },
    },
    // 6. Next month / Nächster Monat
    {
      pattern: isDe ? /(?:^|\s)(n\u00e4chster monat|nmo)(?=\s|$)/i : /(?:^|\s)(next month|nmt)(?=\s|$)/i,
      getDate: () => addMonthsClamped(new Date(), 1),
    },
    // 7. In X days / In X Tagen
    {
      pattern: isDe ? /(?:^|\s)(in\s+(\d+)\s+tage?n?)(?=\s|$)/i : /(?:^|\s)(in\s+(\d+)\s+days?)(?=\s|$)/i,
      getDate: (m: RegExpMatchArray) => {
        const d = new Date();
        d.setDate(d.getDate() + parseInt(m[2], 10));
        return d;
      },
    },
    // 8. In X weeks / In X Wochen
    {
      pattern: isDe ? /(?:^|\s)(in\s+(\d+)\s+wochen?)(?=\s|$)/i : /(?:^|\s)(in\s+(\d+)\s+weeks?)(?=\s|$)/i,
      getDate: (m: RegExpMatchArray) => {
        const d = new Date();
        d.setDate(d.getDate() + parseInt(m[2], 10) * 7);
        return d;
      },
    },
    // 9. In X months / In X Monaten
    {
      pattern: isDe ? /(?:^|\s)(in\s+(\d+)\s+monate?n?)(?=\s|$)/i : /(?:^|\s)(in\s+(\d+)\s+months?)(?=\s|$)/i,
      getDate: (m: RegExpMatchArray) => addMonthsClamped(new Date(), parseInt(m[2], 10)),
    },
    // 10. In X years / In X Jahren
    {
      pattern: isDe ? /(?:^|\s)(in\s+(\d+)\s+jahre?n?)(?=\s|$)/i : /(?:^|\s)(in\s+(\d+)\s+years?)(?=\s|$)/i,
      getDate: (m: RegExpMatchArray) => addMonthsClamped(new Date(), parseInt(m[2], 10) * 12),
    },
  ];

  // Weekdays
  const weekdays = isDe
    ? [
        { name: 'sonntag', abbr: 'so', day: 0 },
        { name: 'montag', abbr: 'mo', day: 1 },
        { name: 'dienstag', abbr: 'di', day: 2 },
        { name: 'mittwoch', abbr: 'mi', day: 3 },
        { name: 'donnerstag', abbr: 'do', day: 4 },
        { name: 'freitag', abbr: 'fr', day: 5 },
        { name: 'samstag', abbr: 'sa', day: 6 },
      ]
    : [
        { name: 'sunday', abbr: 'sun', day: 0 },
        { name: 'monday', abbr: 'mon', day: 1 },
        { name: 'tuesday', abbr: 'tue', day: 2 },
        { name: 'wednesday', abbr: 'wed', day: 3 },
        { name: 'thursday', abbr: 'thu', day: 4 },
        { name: 'friday', abbr: 'fri', day: 5 },
        { name: 'saturday', abbr: 'sat', day: 6 },
      ];

  weekdays.forEach(({ name, abbr, day }) => {
    rules.push({
      pattern: new RegExp(
        isDe
          ? `(?:^|\\s)(n\\u00e4chst(?:e|en|er)\\s+(?:${name}|${abbr}))(?=\\s|$)`
          : `(?:^|\\s)(next\\s+(?:${name}|${abbr}))(?=\\s|$)`,
        'i'
      ),
      getDate: () => {
        const d = new Date();
        const currentDay = d.getDay();
        let diff = day - currentDay;
        if (diff <= 0) {
          diff += 7;
        }
        diff += 7;
        d.setDate(d.getDate() + diff);
        return d;
      },
    });
    rules.push({
      pattern: new RegExp(`(?:^|\\s)(${name}|${abbr})(?=\\s|$)`, 'i'),
      getDate: () => {
        const d = new Date();
        const currentDay = d.getDay();
        let diff = day - currentDay;
        if (diff <= 0) {
          diff += 7;
        }
        d.setDate(d.getDate() + diff);
        return d;
      },
    });
  });

  return rules;
};

/** The word that makes the date after it a deadline, in the language of the title: `until friday`, `bis freitag`. */
const deadlineWord = (locale: string) => (isGerman(locale) ? 'bis' : 'until');

interface DateFound {
  rule: DateRule;
  match: RegExpExecArray;
  /** Where the words that make it a deadline start (`!` or `until `), or the date itself when there are none. */
  start: number;
  end: number;
  /** The start of the date alone. */
  dateStart: number;
  deadline: boolean;
}

/**
 * Where a rule finds its date in the title, and whether a deadline marker stands in front of it: `!` right before the
 * date (`!friday`), or the word `until` (`bis` in German) and a space. The marker is part of what was found.
 */
function locateDate(title: string, rule: DateRule, pattern: RegExp, locale: string): DateFound | null {
  // `!friday` is written without a space, which the rules need in front of a date: this reads it as ` friday`
  const readable = title.replace(/(^|\s)!(?=\S)/g, '$1 ');
  const match = pattern.exec(readable);
  if (!match) return null;
  const dateStart = match.index + match[0].length - match[0].trimStart().length;
  const end = match.index + match[0].length;

  let start = dateStart;
  if (title[dateStart - 1] === '!' && (dateStart === 1 || /\s/.test(title[dateStart - 2]))) {
    start = dateStart - 1;
  } else {
    const word = new RegExp(`(^|\\s)${deadlineWord(locale)}\\s+$`, 'i').exec(readable.slice(0, dateStart));
    if (word) start = word.index + word[1].length;
  }
  return { rule, match, start, end, dateStart, deadline: start !== dateStart };
}

/** Dismissed with its marker (`until friday`) or without (`friday`): either way the words stay plain text. */
function isIgnored(title: string, found: DateFound, ignored?: Set<string>): boolean {
  if (!ignored) return false;
  return ignored.has(title.slice(found.start, found.end).toLowerCase()) || ignored.has(title.slice(found.dateStart, found.end).toLowerCase());
}

export interface DateParse {
  cleanTitle: string;
  dueDate: string | null;
  plannedDate: string | null;
  /** What was read, for telling one reading from the next: both texts when the title holds a planned day and a deadline. */
  matchedKeyword: string | null;
  /** The text that set the planned day, and the one that set the deadline. */
  matchedPlanned: string | null;
  matchedDue: string | null;
}

/**
 * Reads up to two dates: the first without a marker plans the task, the first with `!` or `until` is its deadline.
 * A further date of the same kind stays in the title as plain text.
 */
export function parseDateFromTitle(title: string, locale: string, ignoredKeywords?: Set<string>): DateParse {
  const none: DateParse = { cleanTitle: title, dueDate: null, plannedDate: null, matchedKeyword: null, matchedPlanned: null, matchedDue: null };
  if (!title) return none;

  const candidates: Array<DateFound & { day: string }> = [];
  for (const rule of getRules(locale)) {
    const found = locateDate(title, rule, rule.pattern, locale);
    if (found && !isIgnored(title, found, ignoredKeywords)) candidates.push({ ...found, day: formatDate(rule.getDate(found.match)) });
  }
  // The first of each kind in the title wins, unless it overlaps the other one's words
  let planned: (DateFound & { day: string }) | null = null;
  let due: (DateFound & { day: string }) | null = null;
  for (const found of candidates.sort((x, y) => x.start - y.start)) {
    const taken = found.deadline ? due : planned;
    const other = found.deadline ? planned : due;
    if (taken || (other && found.start < other.end && other.start < found.end)) continue;
    if (found.deadline) due = found;
    else planned = found;
  }
  if (!planned && !due) return none;

  // The words go out of the title (a planned day with the space in front of it, as the rule matched it)
  const spans = [planned && { from: planned.match.index, to: planned.end }, due && { from: due.start, to: due.end }]
    .filter((x): x is { from: number; to: number } => !!x)
    .sort((x, y) => y.from - x.from);
  let clean = title;
  for (const { from, to } of spans) clean = `${clean.slice(0, from)} ${clean.slice(to)}`;
  const text = (f: DateFound | null) => (f ? title.slice(f.start, f.end) : null);

  return {
    cleanTitle: clean.replace(/\s+/g, ' ').trim(),
    dueDate: due ? due.day : null,
    plannedDate: planned ? planned.day : null,
    matchedKeyword: [text(planned), text(due)].filter(Boolean).join(' '),
    matchedPlanned: text(planned),
    matchedDue: text(due),
  };
}

export function extractTagsFromTitle(title: string, ignoredKeywords?: Set<string>): { cleanTitle: string; tags: string[] } {
  if (!title) {
    return { cleanTitle: title, tags: [] };
  }

  const tagRegex = /(?:^|\s)#([a-zA-Z0-9\u00C0-\u017F_-]+)(?=\s|$)/g;
  const tags: string[] = [];

  let cleanTitle = title.replace(tagRegex, (fullMatch, tagName) => {
    let matchedText = fullMatch;
    if (matchedText.startsWith(' ')) {
      matchedText = matchedText.substring(1);
    }
    const keyword = matchedText.toLowerCase();
    if (ignoredKeywords && ignoredKeywords.has(keyword)) {
      return fullMatch;
    }
    tags.push(tagName.toLowerCase());
    return ' ';
  });

  cleanTitle = cleanTitle.replace(/\s+/g, ' ').trim();

  return { cleanTitle, tags };
}

export function extractBucketFromTitle(
  title: string,
  bucketNames: string[],
  ignoredKeywords?: Set<string>
): { cleanTitle: string; bucket: string | null } {
  if (!title || !bucketNames || bucketNames.length === 0) {
    return { cleanTitle: title, bucket: null };
  }

  const bucketRegex = /(?:^|\s)\/([a-zA-Z0-9\u00C0-\u017F_-]+)(?=\s|$)/g;
  let foundBucket: string | null = null;

  let cleanTitle = title.replace(bucketRegex, (fullMatch, name) => {
    let matchedText = fullMatch;
    if (matchedText.startsWith(' ')) {
      matchedText = matchedText.substring(1);
    }
    const keyword = matchedText.toLowerCase();
    if (ignoredKeywords && ignoredKeywords.has(keyword)) {
      return fullMatch;
    }

    const matchedName = name.toLowerCase();
    const matchedBucket = bucketNames.find((b) => b.toLowerCase() === matchedName);
    if (matchedBucket) {
      foundBucket = matchedBucket;
      return fullMatch.startsWith(' ') ? ' ' : '';
    }
    return fullMatch;
  });

  cleanTitle = cleanTitle.replace(/\s+/g, ' ').trim();

  return { cleanTitle, bucket: foundBucket };
}

export function extractPriorityFromTitle(
  title: string,
  ignoredKeywords?: Set<string>
): { cleanTitle: string; priority: string | null; matchedPriority: string | null } {
  if (!title) {
    return { cleanTitle: title, priority: null, matchedPriority: null };
  }

  // Matches p0, p1, p2, p3, p4 (case-insensitive) optionally slash-prefixed as a standalone word
  const priorityRegex = /(?:^|\s)\/?([pP]([0-4]))(?=\s|$)/;
  const match = priorityRegex.exec(title);

  if (match) {
    let matchedText = match[0];
    if (matchedText.startsWith(' ')) {
      matchedText = matchedText.substring(1);
    }
    const keyword = matchedText.toLowerCase();
    if (ignoredKeywords && ignoredKeywords.has(keyword)) {
      return { cleanTitle: title, priority: null, matchedPriority: null };
    }

    const matchedPriority = match[1]; // e.g. "p1"
    const level = match[2]; // e.g. "1"
    let priorityVal = '';
    if (level === '4') priorityVal = 'low';
    else if (level === '3') priorityVal = 'medium';
    else if (level === '2') priorityVal = 'high';
    else if (level === '1') priorityVal = 'urgent';

    // Remove the keyword from the title
    let cleanTitle = title.replace(priorityRegex, ' ');
    cleanTitle = cleanTitle.replace(/\s+/g, ' ').trim();

    return { cleanTitle, priority: priorityVal, matchedPriority };
  }

  return { cleanTitle: title, priority: null, matchedPriority: null };
}

export type ParsedWeekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface ParsedRepeat {
  every: number;
  unit: 'day' | 'week' | 'month' | 'year';
  weekdays?: ParsedWeekday[];
}

export function extractRepeatFromTitle(
  title: string,
  locale: string,
  ignoredKeywords?: Set<string>
): { cleanTitle: string; repeat: ParsedRepeat | null; matchedKeyword: string | null } {
  const norm = locale.toLowerCase();
  const isDe = isGerman(locale);
  const isFr = norm.startsWith('fr');
  const isEs = norm.startsWith('es');
  const rules: { pattern: RegExp; repeat: ParsedRepeat }[] = isDe
    ? [
        { pattern: /(?:^|\s)(jeden zweiten tag)(?=\s|$)/i, repeat: { every: 2, unit: 'day' } },
        { pattern: /(?:^|\s)(jede zweite woche)(?=\s|$)/i, repeat: { every: 2, unit: 'week' } },
        { pattern: /(?:^|\s)(jeden zweiten monat)(?=\s|$)/i, repeat: { every: 2, unit: 'month' } },
        { pattern: /(?:^|\s)(jedes zweite jahr)(?=\s|$)/i, repeat: { every: 2, unit: 'year' } },
        { pattern: /(?:^|\s)(jeden werktag|werktags)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'] } },
        { pattern: /(?:^|\s)(jeden montag|montags)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['mon'] } },
        { pattern: /(?:^|\s)(jeden dienstag|dienstags)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['tue'] } },
        { pattern: /(?:^|\s)(jeden mittwoch|mittwochs)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['wed'] } },
        { pattern: /(?:^|\s)(jeden donnerstag|donnerstags)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['thu'] } },
        { pattern: /(?:^|\s)(jeden freitag|freitags)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['fri'] } },
        { pattern: /(?:^|\s)(jeden samstag|samstags)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['sat'] } },
        { pattern: /(?:^|\s)(jeden sonntag|sonntags)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['sun'] } },
        { pattern: /(?:^|\s)(jede[nr] tag)(?=\s|$)/i, repeat: { every: 1, unit: 'day' } },
        { pattern: /(?:^|\s)(jede woche)(?=\s|$)/i, repeat: { every: 1, unit: 'week' } },
        { pattern: /(?:^|\s)(jeden monat)(?=\s|$)/i, repeat: { every: 1, unit: 'month' } },
        { pattern: /(?:^|\s)(jedes jahr)(?=\s|$)/i, repeat: { every: 1, unit: 'year' } },
      ]
    : isFr
      ? [
          { pattern: /(?:^|\s)(tous les deux jours)(?=\s|$)/i, repeat: { every: 2, unit: 'day' } },
          { pattern: /(?:^|\s)(toutes les deux semaines)(?=\s|$)/i, repeat: { every: 2, unit: 'week' } },
          { pattern: /(?:^|\s)(tous les deux mois)(?=\s|$)/i, repeat: { every: 2, unit: 'month' } },
          { pattern: /(?:^|\s)(tous les deux ans)(?=\s|$)/i, repeat: { every: 2, unit: 'year' } },
          {
            pattern: /(?:^|\s)(tous les jours ouvr[ée]s|jours ouvrables)(?=\s|$)/i,
            repeat: { every: 1, unit: 'week', weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'] },
          },
          { pattern: /(?:^|\s)(tous les lundis|chaque lundi)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['mon'] } },
          { pattern: /(?:^|\s)(tous les mardis|chaque mardi)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['tue'] } },
          { pattern: /(?:^|\s)(tous les mercredis|chaque mercredi)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['wed'] } },
          { pattern: /(?:^|\s)(tous les jeudis|chaque jeudi)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['thu'] } },
          { pattern: /(?:^|\s)(tous les vendredis|chaque vendredi)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['fri'] } },
          { pattern: /(?:^|\s)(tous les samedis|chaque samedi)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['sat'] } },
          { pattern: /(?:^|\s)(tous les dimanches|chaque dimanche)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['sun'] } },
          { pattern: /(?:^|\s)(tous les jours|chaque jour)(?=\s|$)/i, repeat: { every: 1, unit: 'day' } },
          { pattern: /(?:^|\s)(toutes les semaines|chaque semaine)(?=\s|$)/i, repeat: { every: 1, unit: 'week' } },
          { pattern: /(?:^|\s)(tous les mois|chaque mois)(?=\s|$)/i, repeat: { every: 1, unit: 'month' } },
          { pattern: /(?:^|\s)(tous les ans|chaque ann[ée]e)(?=\s|$)/i, repeat: { every: 1, unit: 'year' } },
        ]
      : isEs
        ? [
            { pattern: /(?:^|\s)(cada dos d[ií]as)(?=\s|$)/i, repeat: { every: 2, unit: 'day' } },
            { pattern: /(?:^|\s)(cada dos semanas)(?=\s|$)/i, repeat: { every: 2, unit: 'week' } },
            { pattern: /(?:^|\s)(cada dos meses)(?=\s|$)/i, repeat: { every: 2, unit: 'month' } },
            { pattern: /(?:^|\s)(cada dos a[nñ]os)(?=\s|$)/i, repeat: { every: 2, unit: 'year' } },
            {
              pattern: /(?:^|\s)(entre semana|d[ií]as laborables)(?=\s|$)/i,
              repeat: { every: 1, unit: 'week', weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'] },
            },
            { pattern: /(?:^|\s)(todos los lunes|cada lunes)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['mon'] } },
            { pattern: /(?:^|\s)(todos los martes|cada martes)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['tue'] } },
            { pattern: /(?:^|\s)(todos los mi[eé]rcoles|cada mi[eé]rcoles)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['wed'] } },
            { pattern: /(?:^|\s)(todos los jueves|cada jueves)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['thu'] } },
            { pattern: /(?:^|\s)(todos los viernes|cada viernes)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['fri'] } },
            { pattern: /(?:^|\s)(todos los s[aá]bados|cada s[aá]bado)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['sat'] } },
            { pattern: /(?:^|\s)(todos los domingos|cada domingo)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['sun'] } },
            { pattern: /(?:^|\s)(todos los d[ií]as|cada d[ií]a)(?=\s|$)/i, repeat: { every: 1, unit: 'day' } },
            { pattern: /(?:^|\s)(todas las semanas|cada semana)(?=\s|$)/i, repeat: { every: 1, unit: 'week' } },
            { pattern: /(?:^|\s)(todos los meses|cada mes)(?=\s|$)/i, repeat: { every: 1, unit: 'month' } },
            { pattern: /(?:^|\s)(todos los a[nñ]os|cada a[nñ]o)(?=\s|$)/i, repeat: { every: 1, unit: 'year' } },
          ]
        : [
            { pattern: /(?:^|\s)(every other day)(?=\s|$)/i, repeat: { every: 2, unit: 'day' } },
            { pattern: /(?:^|\s)(every other week)(?=\s|$)/i, repeat: { every: 2, unit: 'week' } },
            { pattern: /(?:^|\s)(every other month)(?=\s|$)/i, repeat: { every: 2, unit: 'month' } },
            { pattern: /(?:^|\s)(every other year)(?=\s|$)/i, repeat: { every: 2, unit: 'year' } },
            {
              pattern: /(?:^|\s)(every weekday|weekdays)(?=\s|$)/i,
              repeat: { every: 1, unit: 'week', weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'] },
            },
            { pattern: /(?:^|\s)(every monday|every mon)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['mon'] } },
            { pattern: /(?:^|\s)(every tuesday|every tue)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['tue'] } },
            { pattern: /(?:^|\s)(every wednesday|every wed)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['wed'] } },
            { pattern: /(?:^|\s)(every thursday|every thu)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['thu'] } },
            { pattern: /(?:^|\s)(every friday|every fri)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['fri'] } },
            { pattern: /(?:^|\s)(every saturday|every sat)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['sat'] } },
            { pattern: /(?:^|\s)(every sunday|every sun)(?=\s|$)/i, repeat: { every: 1, unit: 'week', weekdays: ['sun'] } },
            { pattern: /(?:^|\s)(every day)(?=\s|$)/i, repeat: { every: 1, unit: 'day' } },
            { pattern: /(?:^|\s)(every week)(?=\s|$)/i, repeat: { every: 1, unit: 'week' } },
            { pattern: /(?:^|\s)(every month)(?=\s|$)/i, repeat: { every: 1, unit: 'month' } },
            { pattern: /(?:^|\s)(every year)(?=\s|$)/i, repeat: { every: 1, unit: 'year' } },
          ];

  for (const rule of rules) {
    const match = title.match(rule.pattern);
    if (match) {
      const matchedText = match[1];
      if (ignoredKeywords?.has(matchedText.toLowerCase())) continue;
      const cleanTitle = title.replace(rule.pattern, ' ').replace(/\s+/g, ' ').trim();
      return { cleanTitle, repeat: rule.repeat, matchedKeyword: matchedText };
    }
  }
  return { cleanTitle: title, repeat: null, matchedKeyword: null };
}

export function parseTitleState(
  title: string,
  locale: string,
  bucketNames?: string[],
  ignoredKeywords?: string[] | Set<string>
): {
  cleanTitle: string;
  dueDate: string | null;
  plannedDate: string | null;
  matchedKeyword: string | null;
  matchedPlanned: string | null;
  matchedDue: string | null;
  tags: string[];
  bucket: string | null;
  priority: string | null;
  matchedPriority: string | null;
  repeat: ParsedRepeat | null;
  matchedRepeat: string | null;
} {
  const ignoredSet = ignoredKeywords ? (ignoredKeywords instanceof Set ? ignoredKeywords : new Set(ignoredKeywords)) : new Set<string>();

  const tagsResult = extractTagsFromTitle(title, ignoredSet);
  const bucketResult = extractBucketFromTitle(tagsResult.cleanTitle, bucketNames || [], ignoredSet);
  const priorityResult = extractPriorityFromTitle(bucketResult.cleanTitle, ignoredSet);
  const repeatResult = extractRepeatFromTitle(priorityResult.cleanTitle, locale, ignoredSet);
  const dateResult = parseDateFromTitle(repeatResult.cleanTitle, locale, ignoredSet);

  return {
    cleanTitle: dateResult.cleanTitle,
    dueDate: dateResult.dueDate,
    plannedDate: dateResult.plannedDate,
    matchedKeyword: dateResult.matchedKeyword,
    matchedPlanned: dateResult.matchedPlanned,
    matchedDue: dateResult.matchedDue,
    tags: tagsResult.tags,
    bucket: bucketResult.bucket,
    priority: priorityResult.priority,
    matchedPriority: priorityResult.matchedPriority,
    repeat: repeatResult.repeat,
    matchedRepeat: repeatResult.matchedKeyword,
  };
}

export interface KeywordMatch {
  start: number;
  end: number;
  text: string;
  type: 'tag' | 'bucket' | 'priority' | 'date';
  keyword: string;
}

export function getKeywordMatches(title: string, locale: string, bucketNames: string[], ignoredKeywords?: Set<string>): KeywordMatch[] {
  const matches: KeywordMatch[] = [];
  if (!title) return matches;

  const hasOverlap = (start: number, end: number) => {
    return matches.some((m) => start < m.end && m.start < end);
  };

  // 1. Tags
  const tagRegex = /(?:^|\s)#([a-zA-Z0-9\u00C0-\u017F_-]+)/g;
  let match;
  while ((match = tagRegex.exec(title)) !== null) {
    let matchedText = match[0];
    let start = match.index;
    if (matchedText.startsWith(' ')) {
      start += 1;
      matchedText = matchedText.substring(1);
    }
    const end = start + matchedText.length;
    const keyword = matchedText.toLowerCase();

    if (ignoredKeywords && ignoredKeywords.has(keyword)) {
      continue;
    }
    if (!hasOverlap(start, end)) {
      matches.push({ start, end, text: matchedText, type: 'tag', keyword });
    }
  }

  // 2. Buckets
  const bucketRegex = /(?:^|\s)\/([a-zA-Z0-9\u00C0-\u017F_-]+)/g;
  while ((match = bucketRegex.exec(title)) !== null) {
    let matchedText = match[0];
    let start = match.index;
    if (matchedText.startsWith(' ')) {
      start += 1;
      matchedText = matchedText.substring(1);
    }
    const end = start + matchedText.length;
    const name = match[1].toLowerCase();
    const matchedBucket = bucketNames.find((b) => b.toLowerCase() === name);

    if (matchedBucket) {
      const keyword = matchedText.toLowerCase();
      if (ignoredKeywords && ignoredKeywords.has(keyword)) {
        continue;
      }
      if (!hasOverlap(start, end)) {
        matches.push({ start, end, text: matchedText, type: 'bucket', keyword });
      }
    }
  }

  // 3. Priorities
  const priorityRegex = /(?:^|\s)\/?([pP]([0-4]))/g;
  while ((match = priorityRegex.exec(title)) !== null) {
    let matchedText = match[0];
    let start = match.index;
    if (matchedText.startsWith(' ')) {
      start += 1;
      matchedText = matchedText.substring(1);
    }
    const end = start + matchedText.length;
    const keyword = matchedText.toLowerCase();

    if (ignoredKeywords && ignoredKeywords.has(keyword)) {
      continue;
    }
    if (!hasOverlap(start, end)) {
      matches.push({ start, end, text: matchedText, type: 'priority', keyword });
    }
  }

  // 4. Dates, with the marker that makes one a deadline
  for (const rule of getRules(locale)) {
    const rulePattern = new RegExp(rule.pattern.source, rule.pattern.flags.includes('g') ? rule.pattern.flags : rule.pattern.flags + 'g');
    let found: DateFound | null;
    while ((found = locateDate(title, rule, rulePattern, locale)) !== null) {
      const text = title.slice(found.start, found.end);
      const keyword = text.toLowerCase();
      if (isIgnored(title, found, ignoredKeywords)) {
        continue;
      }
      if (!hasOverlap(found.start, found.end)) {
        matches.push({ start: found.start, end: found.end, text, type: 'date', keyword });
      }
    }
  }

  // 5. Repeat keywords
  const repeatResult = extractRepeatFromTitle(title, locale, ignoredKeywords);
  if (repeatResult.matchedKeyword) {
    const idx = title.toLowerCase().indexOf(repeatResult.matchedKeyword.toLowerCase());
    if (idx !== -1 && !hasOverlap(idx, idx + repeatResult.matchedKeyword.length)) {
      const text = title.slice(idx, idx + repeatResult.matchedKeyword.length);
      matches.push({ start: idx, end: idx + text.length, text, type: 'date', keyword: text.toLowerCase() });
    }
  }

  return matches.sort((a, b) => a.start - b.start);
}
