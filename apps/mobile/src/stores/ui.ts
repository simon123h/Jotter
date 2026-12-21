import { ref, computed } from 'vue';
import { defineStore } from 'pinia';

export type Sheet =
  | { type: 'task'; id: string }
  /** `inbox`: the task goes to the project's default column, whatever column is in view (launcher shortcut, shared text). */
  | { type: 'quickadd'; draft?: { title: string; body?: string }; inbox?: boolean }
  | { type: 'projects' }
  | { type: 'project-switch' }
  | { type: 'columns' }
  | { type: 'vaults' }
  | { type: 'filter' }
  | { type: 'sort' }
  | { type: 'horizon' }
  | { type: 'settings' }
  | { type: 'drawer' }
  /** A saved view to change, or a search to save as a new one. */
  | { type: 'view'; id?: string; query?: string }
  | { type: 'move'; ids: string[] }
  | { type: 'bulk-tags'; ids?: string[] }
  | { type: 'bulk-priority' }
  | { type: 'bulk-planned'; ids?: string[] }
  | { type: 'bulk-project' }
  | { type: 'bulk-more' };

/** Which overlay is open. One at a time; the back button closes it. */
export const useUiStore = defineStore('ui', () => {
  const sheet = ref<Sheet | null>(null);
  const toast = ref<{ message: string; action?: { label: string; run: () => void } } | null>(null);
  /** The board column in view, so quick add files a task where the user is looking. */
  const activeColumn = ref(0);
  /** The column position while swiping, fractional (1.5 is halfway to the third column): drives the tab indicator. */
  const columnProgress = ref(0);
  /** The list was scrolled down: the navigation bar steps out of the way until it is scrolled up again. */
  const navHidden = ref(false);
  /** The search field is open in the app bar. */
  const searching = ref(false);
  /** A card is being dragged: the board must not change under the finger. */
  const dragging = ref(false);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  const isOpen = computed(() => sheet.value !== null);

  const open = (next: Sheet) => {
    sheet.value = next;
  };
  const close = () => {
    sheet.value = null;
  };
  /** A message at the bottom. It wraps over several lines and stays longer the longer it is; with an action (Undo) it stays longest, since it needs a thumb. */
  const showToast = (message: string, action?: { label: string; run: () => void }) => {
    toast.value = { message, action };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.value = null), action ? 6000 : Math.max(2500, message.length * 60));
  };
  const dismissToast = () => {
    clearTimeout(toastTimer);
    toast.value = null;
  };

  return {
    sheet,
    toast,
    dismissToast,
    activeColumn,
    columnProgress,
    navHidden,
    searching,
    dragging,
    isOpen,
    open,
    close,
    showToast,
  };
});
