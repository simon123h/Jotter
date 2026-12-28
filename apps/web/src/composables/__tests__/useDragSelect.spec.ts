import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ref } from 'vue';
import { useDragSelect } from '../useDragSelect';

const makeCard = (id: string, rect: { left: number; top: number; right: number; bottom: number }) => {
  const el = document.createElement('div');
  el.className = 'task-card';
  el.setAttribute('data-task-id', id);
  el.getBoundingClientRect = () =>
    ({
      ...rect,
      width: rect.right - rect.left,
      height: rect.bottom - rect.top,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(el);
  return el;
};

describe('useDragSelect', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    window.dispatchEvent(new MouseEvent('mouseup'));
  });

  it('ignores non-primary clicks and interactive targets', () => {
    const selectedIds = ref(new Set(['keep']));
    const { active, dragSelectStyle, onMouseDown } = useDragSelect({ selectedIds });

    const btn = document.createElement('button');
    document.body.appendChild(btn);

    onMouseDown(new MouseEvent('mousedown', { button: 2, clientX: 0, clientY: 0 }));
    expect(selectedIds.value).toEqual(new Set(['keep']));

    const btnEvent = new MouseEvent('mousedown', { button: 0, clientX: 0, clientY: 0 });
    Object.defineProperty(btnEvent, 'target', { value: btn });
    onMouseDown(btnEvent);
    expect(selectedIds.value).toEqual(new Set(['keep']));
    expect(active.value).toBe(false);
    expect(dragSelectStyle.value).toEqual({});
  });

  it('selects overlapping cards after passing the drag threshold and clears on mouseup', () => {
    makeCard('a', { left: 10, top: 10, right: 50, bottom: 50 });
    makeCard('b', { left: 200, top: 200, right: 250, bottom: 250 });

    const selectedIds = ref(new Set(['old']));
    const { active, dragSelectStyle, onMouseDown } = useDragSelect({ selectedIds });

    const start = new MouseEvent('mousedown', { button: 0, clientX: 0, clientY: 0 });
    Object.defineProperty(start, 'target', { value: document.body });
    onMouseDown(start);

    // Below threshold: stays inactive
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 2, clientY: 2 }));
    expect(active.value).toBe(false);

    // Past threshold covering card 'a' only
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 60, clientY: 60 }));
    expect(active.value).toBe(true);
    expect(dragSelectStyle.value).toMatchObject({ left: '0px', top: '0px', width: '60px', height: '60px' });
    expect(selectedIds.value).toEqual(new Set(['a']));

    window.dispatchEvent(new MouseEvent('mouseup'));
    expect(active.value).toBe(false);
  });

  it('accumulates selection when shift is held', () => {
    makeCard('a', { left: 10, top: 10, right: 50, bottom: 50 });
    const selectedIds = ref(new Set(['existing']));
    const { onMouseDown } = useDragSelect({ selectedIds });

    const start = new MouseEvent('mousedown', { button: 0, clientX: 0, clientY: 0, shiftKey: true });
    Object.defineProperty(start, 'target', { value: document.body });
    onMouseDown(start);

    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 60, clientY: 60, shiftKey: true }));
    expect(selectedIds.value).toEqual(new Set(['existing', 'a']));
  });
});
