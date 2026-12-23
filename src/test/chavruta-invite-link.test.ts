import { describe, expect, it } from 'vitest';
import {
  CHAVRUTA_ROOM_QUERY_PARAM,
  DEFAULT_CHAVRUTA_BACKUP_ORIGIN,
  buildRoomBackupInviteUrl,
  buildRoomInviteUrl,
  extractInviteCodeFromInput,
  getConfiguredBackupOrigin,
} from '../features/chavruta/roomTypes';

describe('Chavruta Live invite-by-link helpers', () => {
  it('builds a full shareable invite URL preserving the current page and setting chavrutaRoom', () => {
    const url = buildRoomInviteUrl('ABCD-1234');
    expect(url).toContain(`${CHAVRUTA_ROOM_QUERY_PARAM}=ABCD-1234`);
  });

  it('builds a backup invite URL on the verified workers.dev origin or valid override', () => {
    expect(getConfiguredBackupOrigin()).toBe(DEFAULT_CHAVRUTA_BACKUP_ORIGIN);
    const defaultBackup = buildRoomBackupInviteUrl('ABCD-1234');
    expect(defaultBackup.startsWith(`${DEFAULT_CHAVRUTA_BACKUP_ORIGIN}/`)).toBe(true);
    expect(defaultBackup).toContain(`${CHAVRUTA_ROOM_QUERY_PARAM}=ABCD-1234`);

    const customBackup = buildRoomBackupInviteUrl('XY12-34ZZ', 'https://alt.example.org');
    expect(customBackup.startsWith('https://alt.example.org/')).toBe(true);
    expect(customBackup).toContain(`${CHAVRUTA_ROOM_QUERY_PARAM}=XY12-34ZZ`);

    expect(getConfiguredBackupOrigin('not-a-valid-url')).toBe(DEFAULT_CHAVRUTA_BACKUP_ORIGIN);
  });

  it('extracts invite code cleanly from bare codes, full URLs, query strings, and hash links', () => {
    expect(extractInviteCodeFromInput('abcd-1234')).toBe('ABCD-1234');
    expect(extractInviteCodeFromInput('  XY78-90PQ  ')).toBe('XY78-90PQ');
    expect(
      extractInviteCodeFromInput('https://daf.linguavision.net/?chavrutaRoom=ab12-cd34&lang=ka'),
    ).toBe('AB12-CD34');
    expect(
      extractInviteCodeFromInput('https://daf.linguavision.net/talmud?foo=1&chavrutaRoom=room-5566#top'),
    ).toBe('ROOM-5566');
    expect(extractInviteCodeFromInput('?chavrutaRoom=ZX99-1122')).toBe('ZX99-1122');
    expect(extractInviteCodeFromInput('#chavrutaRoom=MN44-5566')).toBe('MN44-5566');
    expect(extractInviteCodeFromInput('')).toBe('');
    expect(extractInviteCodeFromInput(null)).toBe('');
  });
});
