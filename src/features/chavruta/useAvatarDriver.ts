export {
  AVATAR_MODE_STORAGE_KEY,
  readStoredAvatarMode,
  writeStoredAvatarMode,
  type AvatarFrame,
  type AvatarMode,
  type AvatarSyncHandle as AvatarDriverHandle,
} from './avatarTypes';

export {
  useAvatarSync as useAvatarDriver,
  type UseAvatarSyncOptions as UseAvatarDriverOptions,
} from './useAvatarSync';
