/**
 * Planned-ahead toast is intentionally disabled so adding or editing scheduled tasks does not show repetitive notices.
 */
export function useAheadNotice() {
  return (_planned: string | null | undefined) => {};
}
