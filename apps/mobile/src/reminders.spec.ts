import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { capacitorKeyValue } from '@/data/keyValue';

const localNotificationsMock = vi.hoisted(() => ({
  getPending: vi.fn(),
  cancel: vi.fn(),
  createChannel: vi.fn(),
  checkExactNotificationSetting: vi.fn(),
  changeExactNotificationSetting: vi.fn(),
  schedule: vi.fn(),
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: localNotificationsMock,
}));

import {
  MemoryNotifications,
  armReminders,
  capacitorNotifications,
  forgetArmedReminders,
  localDateTime,
  notifications,
  reminderDate,
  reminderId,
  resetExactAlarmPromptGuard,
} from './reminders';
import type { UpcomingReminder } from '@/data/repository';

const reminder = (taskId: string, at: string): UpcomingReminder => ({
  projectId: 'work',
  projectTitle: 'Work',
  taskId,
  title: `Task ${taskId}`,
  at,
});

let port: MemoryNotifications;
const original = notifications.port;

beforeEach(() => {
  port = new MemoryNotifications();
  notifications.port = port;
  forgetArmedReminders();
});
afterEach(() => {
  notifications.port = original;
});

describe('reminder ids and times', () => {
  it('gives the same reminder the same positive id, and others other ids', () => {
    const a = reminderId({ projectId: 'work', taskId: 'a', at: '2030-05-01T09:00' });
    expect(a).toBe(reminderId({ projectId: 'work', taskId: 'a', at: '2030-05-01T09:00' }));
    expect(a).not.toBe(reminderId({ projectId: 'work', taskId: 'a', at: '2030-05-01T09:01' }));
    expect(a).not.toBe(reminderId({ projectId: 'home', taskId: 'a', at: '2030-05-01T09:00' }));
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(2 ** 31);
  });

  it('reads a floating time as the wall clock of the device, and writes it back the same', () => {
    const date = reminderDate('2030-05-01T09:30');
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes()]).toEqual([2030, 4, 1, 9, 30]);
    expect(localDateTime(date)).toBe('2030-05-01T09:30');
  });
});

describe('arming reminders', () => {
  it('arms nothing without permission, and what is still to come with it', async () => {
    await armReminders(async () => [reminder('a', '2030-05-01T09:00')]);
    expect(port.armed).toEqual([]);

    port.state = 'granted';
    await armReminders(async () => [reminder('a', '2030-05-01T09:00'), reminder('b', '2030-05-02T09:00')]);
    expect(port.armed.map((r) => r.taskId)).toEqual(['a', 'b']);
    expect(port.armed[0]!.id).toBe(reminderId(port.armed[0]!));
  });

  it('replaces what was armed, and leaves it alone when the plan did not change', async () => {
    port.state = 'granted';
    let calls = 0;
    const replace = port.replaceAll.bind(port);
    port.replaceAll = async (items) => {
      calls++;
      await replace(items);
    };

    await armReminders(async () => [reminder('a', '2030-05-01T09:00')]);
    await armReminders(async () => [reminder('a', '2030-05-01T09:00')]);
    expect(calls).toBe(1);

    await armReminders(async () => [reminder('a', '2030-05-03T09:00')]);
    expect(calls).toBe(2);
    expect(port.armed.map((r) => r.at)).toEqual(['2030-05-03T09:00']);
  });

  it('arms one plan at a time, so a second arming waits for a first the system keeps waiting', async () => {
    port.state = 'granted';
    let release: () => void = () => undefined;
    const events: string[] = [];
    port.replaceAll = async (items) => {
      events.push(`start ${items[0]!.at}`);
      if (items[0]!.at === '2030-05-01T09:00') await new Promise<void>((resolve) => (release = resolve));
      events.push(`end ${items[0]!.at}`);
    };

    const first = armReminders(async () => [reminder('a', '2030-05-01T09:00')]);
    const second = armReminders(async () => [reminder('a', '2030-05-01T09:20')]);
    await new Promise((r) => setTimeout(r, 10));
    expect(events).toEqual(['start 2030-05-01T09:00']);

    release();
    await Promise.all([first, second]);
    expect(events).toEqual(['start 2030-05-01T09:00', 'end 2030-05-01T09:00', 'start 2030-05-01T09:20', 'end 2030-05-01T09:20']);
  });

  it('never gives two reminders the same id', async () => {
    port.state = 'granted';
    // The same reminder twice hashes to the same id
    await armReminders(async () => [reminder('a', '2030-05-01T09:00'), reminder('a', '2030-05-01T09:00')]);

    expect(new Set(port.armed.map((r) => r.id)).size).toBe(2);
  });

  it('survives a notification system that fails, and tries again next time', async () => {
    port.state = 'granted';
    port.replaceAll = async () => {
      throw new Error('boom');
    };
    await expect(armReminders(async () => [reminder('a', '2030-05-01T09:00')])).resolves.toBeUndefined();

    port.replaceAll = MemoryNotifications.prototype.replaceAll.bind(port);
    await armReminders(async () => [reminder('a', '2030-05-01T09:00')]);
    expect(port.armed).toHaveLength(1);
  });
});

describe('exact alarm prompt behavior', () => {
  beforeEach(async () => {
    resetExactAlarmPromptGuard();
    await capacitorKeyValue.remove('jotter_lite_exact_alarm_asked');
    localNotificationsMock.getPending.mockReset().mockResolvedValue({ notifications: [] });
    localNotificationsMock.cancel.mockReset().mockResolvedValue(undefined);
    localNotificationsMock.createChannel.mockReset().mockResolvedValue(undefined);
    localNotificationsMock.checkExactNotificationSetting.mockReset();
    localNotificationsMock.changeExactNotificationSetting.mockReset();
    localNotificationsMock.schedule.mockReset().mockResolvedValue({ notifications: [] });
  });

  it('prompts for exact alarms only once when not granted, then schedules inexact without prompting again', async () => {
    localNotificationsMock.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'denied' });
    localNotificationsMock.changeExactNotificationSetting.mockResolvedValue({ exact_alarm: 'denied' });

    await capacitorNotifications.replaceAll([{ ...reminder('a', '2030-05-01T09:00'), id: 1 }]);
    expect(localNotificationsMock.changeExactNotificationSetting).toHaveBeenCalledTimes(1);
    expect(localNotificationsMock.schedule.mock.calls[0]![0].notifications[0]).toMatchObject({ isExactNotification: false });
    expect(await capacitorKeyValue.get('jotter_lite_exact_alarm_asked')).toBe('1');

    // Second call in the same session must not prompt again
    await capacitorNotifications.replaceAll([{ ...reminder('a', '2030-05-01T09:00'), id: 1 }]);
    expect(localNotificationsMock.changeExactNotificationSetting).toHaveBeenCalledTimes(1);
    expect(localNotificationsMock.schedule.mock.calls[1]![0].notifications[0]).toMatchObject({ isExactNotification: false });

    // Even after a cold restart (in-memory guard cleared), persisted flag prevents another prompt
    resetExactAlarmPromptGuard();
    await capacitorNotifications.replaceAll([{ ...reminder('a', '2030-05-01T09:00'), id: 1 }]);
    expect(localNotificationsMock.changeExactNotificationSetting).toHaveBeenCalledTimes(1);
    expect(localNotificationsMock.schedule.mock.calls[2]![0].notifications[0]).toMatchObject({ isExactNotification: false });
  });

  it('uses exact alarms immediately when the user grants permission from the prompt', async () => {
    localNotificationsMock.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'denied' });
    localNotificationsMock.changeExactNotificationSetting.mockResolvedValue({ exact_alarm: 'granted' });

    await capacitorNotifications.replaceAll([{ ...reminder('a', '2030-05-01T09:00'), id: 1 }]);
    expect(localNotificationsMock.changeExactNotificationSetting).toHaveBeenCalledTimes(1);
    expect(localNotificationsMock.schedule.mock.calls[0]![0].notifications[0]).toMatchObject({ isExactNotification: true });
  });

  it('uses exact alarms without prompting when permission is already granted', async () => {
    localNotificationsMock.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'granted' });

    await capacitorNotifications.replaceAll([{ ...reminder('a', '2030-05-01T09:00'), id: 1 }]);
    expect(localNotificationsMock.changeExactNotificationSetting).not.toHaveBeenCalled();
    expect(localNotificationsMock.schedule.mock.calls[0]![0].notifications[0]).toMatchObject({ isExactNotification: true });
  });

  it('falls back to inexact alarms if checking exact alarm setting fails', async () => {
    localNotificationsMock.checkExactNotificationSetting.mockRejectedValue(new Error('unsupported'));

    await capacitorNotifications.replaceAll([{ ...reminder('a', '2030-05-01T09:00'), id: 1 }]);
    expect(localNotificationsMock.schedule.mock.calls[0]![0].notifications[0]).toMatchObject({ isExactNotification: false });
  });
});
