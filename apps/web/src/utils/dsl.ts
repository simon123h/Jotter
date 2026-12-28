import { parseQuery, stringifyQuery } from '@jotter/shared/task-filter';

/** The search query language lives in packages/shared/task-filter, shared with the mobile app. */
export const parseDSL = parseQuery;
export const stringifyDSL = stringifyQuery;
