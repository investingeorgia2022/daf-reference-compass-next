export {
  AVATAR_MODE_STORAGE_KEY,
  createDefaultVisemes,
  readStoredAvatarMode,
  writeStoredAvatarMode,
  type AvatarFrame,
  type AvatarMode,
  type AvatarVisemes,
  type AvatarSyncHandle as AvatarDriverHandle,
} from './avatarTypes';

export { AvatarController } from './AvatarController';

export {
  useAvatarSync as useAvatarDriver,
  type UseAvatarSyncOptions as UseAvatarDriverOptions,
} from './useAvatarSync';
