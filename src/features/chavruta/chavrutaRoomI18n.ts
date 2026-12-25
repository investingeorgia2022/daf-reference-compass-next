import { normalizeChavrutaLang } from './chavrutaPrompt';

export type RoomUiLang = 'ka' | 'en' | 'he' | 'ru' | 'fr' | 'es' | 'de';

export interface ChavrutaRoomStrings {
  // General & Header
  studyRoomTitle: string;
  studyRoomsSubtitle: string;
  close: string;
  back: string;
  connected: string;
  connecting: string;
  reconnecting: string;
  disconnected: string;
  errorState: string;
  collapse: string;
  expand: string;
  videoSection: string;
  videoTab: string;
  panelModeCollapsed: string;
  panelModeHalf: string;
  panelModeFull: string;
  cyclePanelSize: string;
  moreActions: string;
  roomInfo: string;
  primaryLink: string;
  backupLink: string;
  openBackupUrl: string;
  backupLinkHint: string;
  scrollLeft: string;
  scrollRight: string;
  toggleDetailsStrip: string;
  participantsCount: (count: number) => string;
  locked: string;
  copyInviteLink: string;
  copyInviteCode: string;
  linkCopied: string;
  codeCopied: string;
  shareInvite: string;
  layoutSpotlight: string;
  layoutGallery: string;
  enterFullscreen: string;
  exitFullscreen: string;
  retry: string;
  dismiss: string;
  loading: string;
  refresh: string;

  // Dock / Control Bar
  camera: string;
  cameraOn: string;
  cameraOff: string;
  mic: string;
  micOn: string;
  micOff: string;
  shareScreen: string;
  stopScreenShare: string;
  participants: string;
  chat: string;
  whiteboard: string;
  dafSync: string;
  dafSyncOn: string;
  dafSyncOff: string;
  aiRabbi: string;
  createRoom: string;
  joinRoom: string;
  inviteLink: string;
  settings: string;
  hostControls: string;
  leave: string;
  raiseHand: string;
  lowerHand: string;
  sources: string;
  visualStudio: string;
  deviceSettings: string;
  aiSettings: string;

  // Bottom Status Bar
  qualityExcellent: string;
  qualityGood: string;
  qualityPoor: string;
  qualityLost: string;
  qualityUnknown: string;
  secureConnection: string;
  insecureConnection: string;
  livekitConnected: string;
  livekitConnecting: string;
  livekitUnavailable: string;
  livekitLabel: string;

  // Device settings popover
  cameraDevice: string;
  micDevice: string;
  defaultDevice: string;
  noDevicesFound: string;
  refreshDevices: string;
  geminiApiKeySettings: string;
  deviceSwitchFailed: string;

  // Video tile
  you: string;
  handBadge: string;
  screenBadge: string;
  screenShareBadge: string;
  withRabbiBadge: string;
  hostRole: string;
  cohostRole: string;
  mutedLabel: string;
  unmutedLabel: string;
  cameraOffLabel: string;
  screenShareActive: (name: string) => string;
  viaLiveKit: string;
  viaWebRtc: string;

  // Synced Daf Strip
  dafLabel: string;
  updatedBy: (name: string) => string;
  syncMyDaf: string;
  returnToHost: string;
  followingHost: string;
  followHostOff: string;

  // AI Rabbi Stage
  rabbiSharedTitle: string;
  rabbiStart: string;
  rabbiStop: string;
  rabbiRetry: string;
  rabbiSpeak: string;
  rabbiListening: string;
  rabbiInterrupt: string;
  rabbiAskPlaceholder: string;
  rabbiDisabledByHost: string;
  rabbiFloorTakenBy: (name: string) => string;
  visualOfferTitle: string;
  visualOfferShow: string;
  visualOfferDismiss: string;

  // Chat & Participants Drawer
  chatTab: string;
  participantsTab: string;
  chatPlaceholder: string;
  askRabbiPlaceholder: string;
  chatTargetRoom: string;
  chatTargetRabbi: string;
  send: string;
  emptyChat: string;
  inviteCardTitle: string;
  inviteCodeLabel: string;
  raisedHandsQueue: string;
  grantFloor: string;
  releaseFloor: string;
  muteParticipant: string;
  promoteCohost: string;
  demoteCohost: string;
  removeParticipant: string;
  rabbiQuestionBadge: string;
  rabbiReplyBadge: string;

  // Host Menu
  muteAll: string;
  lockRoom: string;
  unlockRoom: string;
  allowSelfUnmuteLabel: string;
  allowAskRabbiLabel: string;
  allowScreenShareLabel: string;
  deleteRoom: string;
  deleteRoomConfirm: string;

  // Lobby / Create / Pre-join
  createNewRoom: string;
  inviteInputPlaceholder: string;
  joinByCode: string;
  publicRooms: string;
  noPublicRooms: string;
  noPublicRoomsHint: string;
  join: string;
  livekitSetupHint: string;
  wsNotConfiguredWarning: string;
  yourName: string;
  namePlaceholder: string;
  roomTitleLabel: string;
  roomTitlePlaceholder: (folio: string) => string;
  visibility: string;
  visibilityPublic: string;
  visibilityPrivate: string;
  studyLevel: string;
  createAllowSelfUnmute: string;
  createAllowAskRabbi: string;
  createAndEnter: string;
  enterRoom: string;
  invalidInviteCode: string;
  invalidApiResponse: (status: number) => string;
  invalidJsonResponse: (status: number) => string;

  // Exact Media & LiveKit Diagnostics / Errors
  errMicPermissionDenied: string;
  errCamPermissionDenied: string;
  errMicNotFound: string;
  errCamNotFound: string;
  errMicInUse: string;
  errCamInUse: string;
  errDeviceUnsupported: string;
  errInsecureContext: string;
  errConstraints: string;
  errMicGeneric: (detail: string) => string;
  errCamGeneric: (detail: string) => string;
  errPublishDenied: string;
  errLiveKitTokenUnavailable: (detail?: string) => string;
  errLiveKitTokenUnreachable: string;
  errLiveKitConnectFailed: (detail: string) => string;
  errHostMutedMic: string;
  errHostBlockedScreenShare: string;
  errScreenShareUnsupported: string;
  errScreenShareFailed: (detail: string) => string;
  errScreenNoVideoTrack: string;
  errStartRabbiFirst: string;
  errRabbiMicFailed: string;
  errRoomStorageUnavailable: string;
  errRoomStorageAuthFailed: string;
  errRoomStorageSchemaMissing: string;
  retryLoadRooms: string;

  // Admin Tools
  adminTools: string;
  adminKeyLabel: string;
  adminKeyPlaceholder: string;
  adminCheckRooms: string;
  adminDeleteAll: string;
  adminDeleteAllConfirm: string;
  adminDeletedResult: (count: number) => string;
  adminSummaryText: (total: number, pub: number, priv: number, expired: number) => string;
  adminInvalidKey: string;
  adminNotConfigured: string;
}

const KA_STRINGS: ChavrutaRoomStrings = {
  studyRoomTitle: 'სასწავლო ოთახი',
  studyRoomsSubtitle: 'კამერა · ხმა · საერთო AI რაბი · სინქრონული დაფი · 20 მონაწილემდე',
  close: 'დახურვა',
  back: 'უკან',
  connected: 'დაკავშირებულია',
  connecting: 'უკავშირდება…',
  reconnecting: 'თავიდან უკავშირდება…',
  disconnected: 'გათიშულია',
  errorState: 'შეცდომა',
  collapse: 'ჩაკეცვა',
  expand: 'გაშლა',
  videoSection: 'ვიდეო / მონაწილეები',
  videoTab: 'ვიდეო',
  panelModeCollapsed: 'ჩაკეცილი',
  panelModeHalf: 'ნახევარი ეკრანი',
  panelModeFull: 'სრული ეკრანი',
  cyclePanelSize: 'პანელის ზომის შეცვლა',
  moreActions: 'მენიუ',
  roomInfo: 'ოთახის დეტალები',
  primaryLink: 'ძირითადი',
  backupLink: 'სარეზერვო',
  openBackupUrl: 'სარეზერვო მისამართზე გადასვლა',
  backupLinkHint: 'თუ daf.linguavision.net არ იხსნება 5G/iPhone-ზე, გამოიყენეთ სარეზერვო ბმული',
  scrollLeft: 'მარცხნივ',
  scrollRight: 'მარჯვნივ',
  toggleDetailsStrip: 'დაფი და AI რაბი',
  participantsCount: (n) => `${n} მონაწილე`,
  locked: 'დაკეტილია',
  copyInviteLink: 'მოწვევის ბმულის კოპირება',
  copyInviteCode: 'მოწვევის კოდის კოპირება',
  linkCopied: 'ბმული დაკოპირდა',
  codeCopied: 'კოდი დაკოპირდა',
  shareInvite: 'გაზიარება',
  layoutSpotlight: 'სპოტლაითი',
  layoutGallery: 'გალერეა',
  enterFullscreen: 'სრულ ეკრანზე',
  exitFullscreen: 'სრული ეკრანიდან გამოსვლა',
  retry: 'ხელახლა',
  dismiss: 'დახურვა',
  loading: 'იტვირთება…',
  refresh: 'განახლება',

  camera: 'კამერა',
  cameraOn: 'კამერა ჩართულია',
  cameraOff: 'კამერა გამორთულია',
  mic: 'მიკროფონი',
  micOn: 'მიკროფონი ჩართულია',
  micOff: 'მიკროფონი გამორთულია',
  shareScreen: 'ეკრანი',
  stopScreenShare: 'გაზიარების შეჩერება',
  participants: 'მონაწილეები',
  chat: 'ჩატი',
  whiteboard: 'დაფა',
  dafSync: 'დაფის სინქრონი',
  dafSyncOn: 'დაფა სინქრონშია',
  dafSyncOff: 'ავტო-სინქრონი გამორთულია',
  aiRabbi: 'AI რაბი',
  createRoom: 'ოთახის შექმნა',
  joinRoom: 'შესვლა',
  inviteLink: 'მოწვევა',
  settings: 'პარამეტრები',
  hostControls: 'მართვა',
  leave: 'გასვლა',
  raiseHand: 'ხელი',
  lowerHand: 'ხელის დაწევა',
  sources: 'წყაროები',
  visualStudio: 'ვიზუალი',
  deviceSettings: 'კამერა და მიკროფონი',
  aiSettings: 'AI გასაღები',

  qualityExcellent: 'შესანიშნავი კავშირი',
  qualityGood: 'კარგი კავშირი',
  qualityPoor: 'სუსტი კავშირი',
  qualityLost: 'კავშირი შეწყდა',
  qualityUnknown: 'კავშირი მოწმდება',
  secureConnection: 'დაცული კავშირი',
  insecureConnection: 'არადაცული კავშირი',
  livekitConnected: 'LiveKit',
  livekitConnecting: 'LiveKit…',
  livekitUnavailable: 'მხოლოდ ჩატი',
  livekitLabel: 'LiveKit',

  cameraDevice: 'კამერის მოწყობილობა',
  micDevice: 'მიკროფონის მოწყობილობა',
  defaultDevice: 'ნაგულისხმევი მოწყობილობა',
  noDevicesFound: 'მოწყობილობა ვერ მოიძებნა',
  refreshDevices: 'სიის განახლება',
  geminiApiKeySettings: 'Gemini API გასაღების პარამეტრები',
  deviceSwitchFailed: 'მოწყობილობის შეცვლა ვერ მოხერხდა.',

  you: 'თქვენ',
  handBadge: 'ხელი',
  screenBadge: 'ეკრანი',
  screenShareBadge: 'ეკრანის გაზიარება',
  withRabbiBadge: 'რაბისთან',
  hostRole: 'მასპინძელი',
  cohostRole: 'თანამასპინძელი',
  mutedLabel: 'დადუმებულია',
  unmutedLabel: 'მიკროფონი ჩართულია',
  cameraOffLabel: 'კამერა გამორთულია',
  screenShareActive: (name) => `${name} აზიარებს ეკრანს`,
  viaLiveKit: 'LiveKit',
  viaWebRtc: 'WebRTC',

  dafLabel: 'დაფი',
  updatedBy: (name) => `განაახლა: ${name}`,
  syncMyDaf: 'ჩემი დაფის სინქრონი',
  returnToHost: 'მასპინძელთან დაბრუნება',
  followingHost: 'მიჰყვება მასპინძელს',
  followHostOff: 'თავისუფალი ნავიგაცია',

  rabbiSharedTitle: 'საერთო AI რაბი',
  rabbiStart: 'რაბის ჩართვა',
  rabbiStop: 'რაბის გაჩერება',
  rabbiRetry: 'ხელახლა',
  rabbiSpeak: 'რაბისთან საუბარი',
  rabbiListening: 'გისმენთ…',
  rabbiInterrupt: 'შეწყვეტა',
  rabbiAskPlaceholder: 'დაუსვით კითხვა AI რაბის…',
  rabbiDisabledByHost: 'მასპინძელმა დროებით გამორთო კითხვები AI რაბისთვის.',
  rabbiFloorTakenBy: (name) => `საუბრობს: ${name}`,
  visualOfferTitle: 'რაბი გთავაზობთ ვიზუალურ ახსნას',
  visualOfferShow: 'ჩვენება',
  visualOfferDismiss: 'არა',

  chatTab: 'ჩატი',
  participantsTab: 'მონაწილეები',
  chatPlaceholder: 'შეტყობინება ოთახში…',
  askRabbiPlaceholder: 'კითხვა AI რაბის…',
  chatTargetRoom: 'ოთახი',
  chatTargetRabbi: 'AI რაბი',
  send: 'გაგზავნა',
  emptyChat: 'ჯერ შეტყობინებები არ არის — დაიწყეთ სწავლა!',
  inviteCardTitle: 'მოწვევის ბმული',
  inviteCodeLabel: 'კოდი',
  raisedHandsQueue: 'აწეული ხელები',
  grantFloor: 'სიტყვის მიცემა',
  releaseFloor: 'სიტყვის ჩამორთმევა',
  muteParticipant: 'დადუმება',
  promoteCohost: 'თანამასპინძლად',
  demoteCohost: 'მონაწილედ',
  removeParticipant: 'გაძევება',
  rabbiQuestionBadge: 'კითხვა რაბის',
  rabbiReplyBadge: 'AI რაბი',

  muteAll: 'ყველას დადუმება',
  lockRoom: 'ოთახის დაკეტვა',
  unlockRoom: 'ოთახის გახსნა',
  allowSelfUnmuteLabel: 'მიკროფონის თავისუფალი ჩართვა',
  allowAskRabbiLabel: 'კითხვები AI რაბისთვის',
  allowScreenShareLabel: 'ეკრანის გაზიარება',
  deleteRoom: 'ოთახის წაშლა',
  deleteRoomConfirm: 'ნამდვილად წაშალოთ?',

  createNewRoom: 'ახალი ოთახის შექმნა',
  inviteInputPlaceholder: 'მოწვევის კოდი ან ბმული (მაგ: ABCD-1234)',
  joinByCode: 'კოდით / ბმულით შესვლა',
  publicRooms: 'საჯარო ოთახები',
  noPublicRooms: 'ამჟამად ღია საჯარო ოთახები არ არის.',
  noPublicRoomsHint: 'შექმენით პირველი ოთახი და გაუზიარეთ ბმული სხვებს.',
  join: 'შესვლა',
  livekitSetupHint:
    'შენიშვნა: ჩატი, ხელის აწევა, დაფის სინქრონი და AI რაბი მუშაობს დაუყოვნებლივ. მრავალმომხმარებლიანი ვიდეო/ხმისთვის საჭიროა LiveKit კონფიგურაცია სერვერზე.',
  wsNotConfiguredWarning:
    'ამ დომეინზე რეალურ დროში სასწავლო ოთახის WebSocket სერვერი ჯერ არ არის კონფიგურირებული.',
  yourName: 'თქვენი სახელი',
  namePlaceholder: 'მაგ: დავითი',
  roomTitleLabel: 'ოთახის სათაური',
  roomTitlePlaceholder: (folio) => `${folio} — საერთო სწავლა`,
  visibility: 'ხილვადობა',
  visibilityPublic: 'საჯარო',
  visibilityPrivate: 'ბმულით',
  studyLevel: 'სწავლის დონე',
  createAllowSelfUnmute: 'მონაწილეებს შეუძლიათ მიკროფონის თავისუფლად ჩართვა',
  createAllowAskRabbi: 'მონაწილეებს შეუძლიათ კითხვის დასმა AI რაბისთვის',
  createAndEnter: 'ოთახის შექმნა და შესვლა',
  enterRoom: 'შესვლა ოთახში',
  invalidInviteCode: 'შეიყვანეთ მოწვევის კოდი ან სრული ბმული.',
  invalidApiResponse: (s) => `სერვერის API პასუხი არასწორია (HTTP ${s}).`,
  invalidJsonResponse: (s) => `სერვერის JSON პასუხის წაკითხვა ვერ მოხერხდა (HTTP ${s}).`,

  errMicPermissionDenied: 'მიკროფონის ნებართვა უარყოფილია — ჩართეთ ბრაუზერის პარამეტრებში.',
  errCamPermissionDenied: 'კამერის ნებართვა უარყოფილია — ჩართეთ ბრაუზერის პარამეტრებში.',
  errMicNotFound: 'მიკროფონი ვერ მოიძებნა — შეამოწმეთ მოწყობილობის მიერთება.',
  errCamNotFound: 'კამერა ვერ მოიძებნა — შეამოწმეთ მოწყობილობის მიერთება.',
  errMicInUse: 'მიკროფონი სხვა აპლიკაციის მიერ არის დაკავებული.',
  errCamInUse: 'კამერა სხვა აპლიკაციის მიერ არის დაკავებული.',
  errDeviceUnsupported: 'კამერა/მიკროფონი მიუწვდომელია ამ ბრაუზერში.',
  errInsecureContext: 'კამერისა და მიკროფონისთვის საჭიროა დაცული HTTPS კავშირი.',
  errConstraints: 'მოწყობილობის პარამეტრები ვერ დაკმაყოფილდა — სცადეთ სხვა კამერა ან მიკროფონი.',
  errMicGeneric: (d) => `მიკროფონის ჩართვა ვერ მოხერხდა${d ? ` (${d})` : ''}.`,
  errCamGeneric: (d) => `კამერის ჩართვა ვერ მოხერხდა${d ? ` (${d})` : ''}.`,
  errPublishDenied: 'ამ ოთახში ვიდეო/ხმის გამოქვეყნება შეზღუდულია მასპინძლის მიერ.',
  errLiveKitTokenUnavailable: (d) =>
    `ვიდეო/ხმის სერვერის ტოკენი ვერ მივიღეთ${d ? ` (${d})` : ''} — ჩატი, დაფა და AI რაბი მუშაობს.`,
  errLiveKitTokenUnreachable:
    'ვიდეო/ხმის ტოკენის სერვერთან დაკავშირება ვერ მოხერხდა — შეამოწმეთ ქსელი.',
  errLiveKitConnectFailed: (d) =>
    `LiveKit ვიდეო/ხმის არხთან კავშირი ვერ შედგა${d ? ` (${d})` : ''}.`,
  errHostMutedMic: 'მასპინძელმა დროებით შეზღუდა მიკროფონის ჩართვა.',
  errHostBlockedScreenShare: 'მასპინძელმა დროებით შეზღუდა ეკრანის გაზიარება.',
  errScreenShareUnsupported: 'ეკრანის გაზიარება მიუწვდომელია ამ ბრაუზერში ან მოწყობილობაზე.',
  errScreenShareFailed: (d) => `ეკრანის გაზიარება ვერ მოხერხდა${d ? ` (${d})` : ''}.`,
  errScreenNoVideoTrack: 'ეკრანის ვიდეო ნაკადი ვერ მოიძებნა.',
  errStartRabbiFirst: 'ჯერ ჩართეთ საერთო AI რაბი.',
  errRabbiMicFailed: 'მიკროფონზე წვდომა ვერ მოხერხდა რაბისთან სასაუბროდ.',
  errRoomStorageUnavailable: 'ოთახების საცავი დროებით მიუწვდომელია.',
  errRoomStorageAuthFailed:
    'ოთახების მონაცემთა ბაზის გასაღები არასწორია ან არ შეესაბამება პროექტს. შეამოწმეთ SUPABASE_SERVICE_ROLE_KEY (sefkyueigdnjgiirshll) და სცადეთ ხელახლა.',
  errRoomStorageSchemaMissing:
    'ოთახების მონაცემთა ბაზის ცხრილი ჯერ არ არის შექმნილი. გაუშვით chavruta_rooms მიგრაცია და სცადეთ ხელახლა.',
  retryLoadRooms: 'ხელახლა ცდა',

  adminTools: 'ადმინი',
  adminKeyLabel: 'ადმინისტრატორის გასაღები',
  adminKeyPlaceholder: 'შეიყვანეთ სერვერის გასაღები…',
  adminCheckRooms: 'რაოდენობის ნახვა',
  adminDeleteAll: 'ყველა ოთახის წაშლა',
  adminDeleteAllConfirm: 'დადასტურება: წაიშალოს ყველა',
  adminDeletedResult: (count) => `წაიშალა ${count} ოთახი.`,
  adminSummaryText: (total, pub, priv, expired) =>
    `სულ: ${total} · საჯარო: ${pub} · დახურული: ${priv} · ვადაგასული: ${expired}`,
  adminInvalidKey: 'ადმინისტრატორის გასაღები არასწორია.',
  adminNotConfigured: 'სერვერზე CHAVRUTA_ADMIN_KEY არ არის კონფიგურირებული.',
};

const EN_STRINGS: ChavrutaRoomStrings = {
  studyRoomTitle: 'Study Room',
  studyRoomsSubtitle: 'Camera · Voice · Shared AI Rabbi · Synced Daf · Up to 20 learners',
  close: 'Close',
  back: 'Back',
  connected: 'Connected',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  disconnected: 'Disconnected',
  errorState: 'Error',
  collapse: 'Collapse',
  expand: 'Expand',
  videoSection: 'Video / Participants',
  videoTab: 'Video',
  panelModeCollapsed: 'Collapsed',
  panelModeHalf: 'Half screen',
  panelModeFull: 'Full screen',
  cyclePanelSize: 'Cycle panel size',
  moreActions: 'More',
  roomInfo: 'Room details',
  primaryLink: 'Primary',
  backupLink: 'Backup',
  openBackupUrl: 'Open backup address',
  backupLinkHint: 'If daf.linguavision.net fails to resolve on 5G/iPhone, use the backup link',
  scrollLeft: 'Scroll left',
  scrollRight: 'Scroll right',
  toggleDetailsStrip: 'Daf & AI Rabbi',
  participantsCount: (n) => `${n} ${n === 1 ? 'participant' : 'participants'}`,
  locked: 'Locked',
  copyInviteLink: 'Copy invite link',
  copyInviteCode: 'Copy invite code',
  linkCopied: 'Link copied',
  codeCopied: 'Code copied',
  shareInvite: 'Share',
  layoutSpotlight: 'Spotlight',
  layoutGallery: 'Gallery',
  enterFullscreen: 'Enter fullscreen',
  exitFullscreen: 'Exit fullscreen',
  retry: 'Retry',
  dismiss: 'Dismiss',
  loading: 'Loading…',
  refresh: 'Refresh',

  camera: 'Camera',
  cameraOn: 'Camera on',
  cameraOff: 'Camera off',
  mic: 'Mic',
  micOn: 'Microphone on',
  micOff: 'Microphone muted',
  shareScreen: 'Share Screen',
  stopScreenShare: 'Stop Sharing',
  participants: 'Participants',
  chat: 'Chat',
  whiteboard: 'Daf Sync',
  dafSync: 'Daf Sync',
  dafSyncOn: 'Daf auto-sync on',
  dafSyncOff: 'Daf auto-sync off',
  aiRabbi: 'AI Rabbi',
  createRoom: 'Create Room',
  joinRoom: 'Join Room',
  inviteLink: 'Invite Link',
  settings: 'Settings',
  hostControls: 'Host',
  leave: 'Leave',
  raiseHand: 'Hand',
  lowerHand: 'Lower Hand',
  sources: 'Sources',
  visualStudio: 'Visual',
  deviceSettings: 'Camera & Mic',
  aiSettings: 'AI Key',

  qualityExcellent: 'Excellent connection',
  qualityGood: 'Good connection',
  qualityPoor: 'Weak connection',
  qualityLost: 'Connection lost',
  qualityUnknown: 'Checking connection',
  secureConnection: 'Secure connection',
  insecureConnection: 'Unsecured connection',
  livekitConnected: 'LiveKit',
  livekitConnecting: 'LiveKit…',
  livekitUnavailable: 'Chat only',
  livekitLabel: 'LiveKit',

  cameraDevice: 'Camera device',
  micDevice: 'Microphone device',
  defaultDevice: 'Default device',
  noDevicesFound: 'No devices found',
  refreshDevices: 'Refresh devices',
  geminiApiKeySettings: 'Gemini API key settings',
  deviceSwitchFailed: 'Could not switch device.',

  you: 'You',
  handBadge: 'Hand',
  screenBadge: 'Screen',
  screenShareBadge: 'Screen Share',
  withRabbiBadge: 'With Rabbi',
  hostRole: 'Host',
  cohostRole: 'Co-host',
  mutedLabel: 'Muted',
  unmutedLabel: 'Unmuted',
  cameraOffLabel: 'Camera off',
  screenShareActive: (name) => `${name} is sharing screen`,
  viaLiveKit: 'LiveKit',
  viaWebRtc: 'WebRTC',

  dafLabel: 'Daf',
  updatedBy: (name) => `Updated by ${name}`,
  syncMyDaf: 'Sync my daf',
  returnToHost: 'Return to host',
  followingHost: 'Following host',
  followHostOff: 'Free browsing',

  rabbiSharedTitle: 'Shared AI Rabbi',
  rabbiStart: 'Start Rabbi',
  rabbiStop: 'Stop Rabbi',
  rabbiRetry: 'Retry',
  rabbiSpeak: 'Speak to Rabbi',
  rabbiListening: 'Listening…',
  rabbiInterrupt: 'Interrupt',
  rabbiAskPlaceholder: 'Ask AI Rabbi…',
  rabbiDisabledByHost: 'The host temporarily disabled AI Rabbi questions.',
  rabbiFloorTakenBy: (name) => `Speaking: ${name}`,
  visualOfferTitle: 'The Rabbi suggests a visual explanation',
  visualOfferShow: 'Show',
  visualOfferDismiss: 'Dismiss',

  chatTab: 'Chat',
  participantsTab: 'Participants',
  chatPlaceholder: 'Message the room…',
  askRabbiPlaceholder: 'Ask AI Rabbi…',
  chatTargetRoom: 'Room',
  chatTargetRabbi: 'AI Rabbi',
  send: 'Send',
  emptyChat: 'No messages yet — start studying!',
  inviteCardTitle: 'Invite link',
  inviteCodeLabel: 'Code',
  raisedHandsQueue: 'Raised hands',
  grantFloor: 'Grant floor',
  releaseFloor: 'Release floor',
  muteParticipant: 'Mute',
  promoteCohost: 'Make co-host',
  demoteCohost: 'Make participant',
  removeParticipant: 'Remove',
  rabbiQuestionBadge: 'Question to Rabbi',
  rabbiReplyBadge: 'AI Rabbi',

  muteAll: 'Mute all',
  lockRoom: 'Lock room',
  unlockRoom: 'Unlock room',
  allowSelfUnmuteLabel: 'Allow self-unmute',
  allowAskRabbiLabel: 'Allow asking AI Rabbi',
  allowScreenShareLabel: 'Allow screen sharing',
  deleteRoom: 'Delete room',
  deleteRoomConfirm: 'Confirm delete?',

  createNewRoom: 'Create new room',
  inviteInputPlaceholder: 'Invite code or full link (e.g. ABCD-1234)',
  joinByCode: 'Join with code / link',
  publicRooms: 'Public rooms',
  noPublicRooms: 'No open public rooms right now.',
  noPublicRoomsHint: 'Create the first room and share the link with others.',
  join: 'Join',
  livekitSetupHint:
    'Note: Chat, hand raising, daf sync, and AI Rabbi work immediately. Multi-user video/voice requires LiveKit configuration on the server.',
  wsNotConfiguredWarning:
    'Real-time study room WebSocket server is not configured on this domain yet.',
  yourName: 'Your name',
  namePlaceholder: 'e.g. David',
  roomTitleLabel: 'Room title',
  roomTitlePlaceholder: (folio) => `${folio} — Group study`,
  visibility: 'Visibility',
  visibilityPublic: 'Public',
  visibilityPrivate: 'Invite only',
  studyLevel: 'Study level',
  createAllowSelfUnmute: 'Participants can unmute themselves freely',
  createAllowAskRabbi: 'Participants can ask the AI Rabbi',
  createAndEnter: 'Create & enter room',
  enterRoom: 'Enter room',
  invalidInviteCode: 'Enter an invite code or full room link.',
  invalidApiResponse: (s) => `Invalid server API response (HTTP ${s}).`,
  invalidJsonResponse: (s) => `Could not read server JSON response (HTTP ${s}).`,

  errMicPermissionDenied: 'Microphone permission denied — allow it in browser settings.',
  errCamPermissionDenied: 'Camera permission denied — allow it in browser settings.',
  errMicNotFound: 'No microphone found — check your connected device.',
  errCamNotFound: 'No camera found — check your connected device.',
  errMicInUse: 'Microphone is already in use by another application.',
  errCamInUse: 'Camera is already in use by another application.',
  errDeviceUnsupported: 'Camera/microphone is unavailable in this browser.',
  errInsecureContext: 'Camera and microphone require a secure HTTPS connection.',
  errConstraints: 'Requested device settings are not supported — try another device.',
  errMicGeneric: (d) => `Could not enable microphone${d ? ` (${d})` : ''}.`,
  errCamGeneric: (d) => `Could not enable camera${d ? ` (${d})` : ''}.`,
  errPublishDenied: 'Publishing audio/video is restricted by the host in this room.',
  errLiveKitTokenUnavailable: (d) =>
    `Could not obtain LiveKit token${d ? ` (${d})` : ''} — chat, daf sync, and AI Rabbi still work.`,
  errLiveKitTokenUnreachable:
    'Could not reach the LiveKit token server — check your network connection.',
  errLiveKitConnectFailed: (d) =>
    `Could not connect to LiveKit video/audio${d ? ` (${d})` : ''}.`,
  errHostMutedMic: 'The host temporarily restricted unmuting.',
  errHostBlockedScreenShare: 'The host temporarily restricted screen sharing.',
  errScreenShareUnsupported: 'Screen sharing is unavailable in this browser or device.',
  errScreenShareFailed: (d) => `Could not start screen sharing${d ? ` (${d})` : ''}.`,
  errScreenNoVideoTrack: 'No video track found for screen sharing.',
  errStartRabbiFirst: 'Start the shared AI Rabbi first.',
  errRabbiMicFailed: 'Could not access microphone to speak with the Rabbi.',
  errRoomStorageUnavailable: 'Room storage is temporarily unavailable.',
  errRoomStorageAuthFailed:
    'Chavruta room database credentials were rejected. Verify SUPABASE_SERVICE_ROLE_KEY matches project sefkyueigdnjgiirshll and retry.',
  errRoomStorageSchemaMissing:
    'The Chavruta rooms database table is not initialized yet. Apply the chavruta_rooms migration and retry.',
  retryLoadRooms: 'Retry',

  adminTools: 'Admin',
  adminKeyLabel: 'Administrator key',
  adminKeyPlaceholder: 'Enter server admin key…',
  adminCheckRooms: 'Check room count',
  adminDeleteAll: 'Delete all rooms',
  adminDeleteAllConfirm: 'Confirm: delete all',
  adminDeletedResult: (count) => `Deleted ${count} rooms.`,
  adminSummaryText: (total, pub, priv, expired) =>
    `Total: ${total} · Public: ${pub} · Private: ${priv} · Expired: ${expired}`,
  adminInvalidKey: 'Invalid administrator key.',
  adminNotConfigured: 'CHAVRUTA_ADMIN_KEY is not configured on the server.',
};

const HE_STRINGS: ChavrutaRoomStrings = {
  studyRoomTitle: 'חדר לימוד',
  studyRoomsSubtitle: 'מצלמה · קול · רב AI משותף · דף מסונכרן · עד 20 לומדים',
  close: 'סגירה',
  back: 'חזרה',
  connected: 'מחובר',
  connecting: 'מתחבר…',
  reconnecting: 'מתחבר מחדש…',
  disconnected: 'מנותק',
  errorState: 'שגיאה',
  collapse: 'כיווץ',
  expand: 'הרחבה',
  videoSection: 'וידאו / משתתפים',
  videoTab: 'וידאו',
  panelModeCollapsed: 'מכווץ',
  panelModeHalf: 'חצי מסך',
  panelModeFull: 'מסך מלא',
  cyclePanelSize: 'שנה גודל חלונית',
  moreActions: 'עוד',
  roomInfo: 'פרטי החדר',
  primaryLink: 'ראשי',
  backupLink: 'גיבוי',
  openBackupUrl: 'פתיחה בכתובת גיבוי',
  backupLinkHint: 'אם daf.linguavision.net אינו נפתח ברשת 5G/אייפון, השתמשו בקישור הגיבוי',
  scrollLeft: 'גלול שמאלה',
  scrollRight: 'גלול ימינה',
  toggleDetailsStrip: 'דף ורב AI',
  participantsCount: (n) => `${n} משתתפים`,
  locked: 'נעול',
  copyInviteLink: 'העתקת קישור הזמנה',
  copyInviteCode: 'העתקת קוד הזמנה',
  linkCopied: 'הקישור הועתק',
  codeCopied: 'הקוד הועתק',
  shareInvite: 'שיתוף',
  layoutSpotlight: 'זרקור',
  layoutGallery: 'גלריה',
  enterFullscreen: 'מסך מלא',
  exitFullscreen: 'יציאה ממסך מלא',
  retry: 'נסה שוב',
  dismiss: 'סגור',
  loading: 'טוען…',
  refresh: 'רענון',

  camera: 'מצלמה',
  cameraOn: 'מצלמה פועלת',
  cameraOff: 'מצלמה כבויה',
  mic: 'מיקרופון',
  micOn: 'מיקרופון פעיל',
  micOff: 'מיקרופון מושתק',
  shareScreen: 'שיתוף מסך',
  stopScreenShare: 'הפסק שיתוף',
  participants: 'משתתפים',
  chat: 'צ׳אט',
  whiteboard: 'סנכרון דף',
  dafSync: 'סנכרון דף',
  dafSyncOn: 'סנכרון דף פעיל',
  dafSyncOff: 'סנכרון דף כבוי',
  aiRabbi: 'רב AI',
  createRoom: 'יצירת חדר',
  joinRoom: 'הצטרפות',
  inviteLink: 'קישור הזמנה',
  settings: 'הגדרות',
  hostControls: 'ניהול',
  leave: 'עזיבה',
  raiseHand: 'יד',
  lowerHand: 'הורד יד',
  sources: 'מקורות',
  visualStudio: 'חזותי',
  deviceSettings: 'מצלמה ומיקרופון',
  aiSettings: 'מפתח AI',

  qualityExcellent: 'חיבור מצוין',
  qualityGood: 'חיבור טוב',
  qualityPoor: 'חיבור חלש',
  qualityLost: 'החיבור אבד',
  qualityUnknown: 'בודק חיבור',
  secureConnection: 'חיבור מאובטח',
  insecureConnection: 'חיבור לא מאובטח',
  livekitConnected: 'LiveKit',
  livekitConnecting: 'LiveKit…',
  livekitUnavailable: 'צ׳אט בלבד',
  livekitLabel: 'LiveKit',

  cameraDevice: 'התקן מצלמה',
  micDevice: 'התקן מיקרופון',
  defaultDevice: 'התקן ברירת מחדל',
  noDevicesFound: 'לא נמצאו התקנים',
  refreshDevices: 'רענון התקנים',
  geminiApiKeySettings: 'הגדרות מפתח Gemini API',
  deviceSwitchFailed: 'החלפת ההתקן נכשלה.',

  you: 'אתם',
  handBadge: 'יד',
  screenBadge: 'מסך',
  screenShareBadge: 'שיתוף מסך',
  withRabbiBadge: 'עם הרב',
  hostRole: 'מארח',
  cohostRole: 'מארח משנה',
  mutedLabel: 'מושתק',
  unmutedLabel: 'פעיל',
  cameraOffLabel: 'מצלמה כבויה',
  screenShareActive: (name) => `${name} משתף מסך`,
  viaLiveKit: 'LiveKit',
  viaWebRtc: 'WebRTC',

  dafLabel: 'דף',
  updatedBy: (name) => `עודכן ע״י ${name}`,
  syncMyDaf: 'סנכרן את הדף שלי',
  returnToHost: 'חזרה למארח',
  followingHost: 'עוקב אחרי המארח',
  followHostOff: 'גלישה חופשית',

  rabbiSharedTitle: 'רב AI משותף',
  rabbiStart: 'הפעל רב',
  rabbiStop: 'עצור רב',
  rabbiRetry: 'נסה שוב',
  rabbiSpeak: 'דבר אל הרב',
  rabbiListening: 'מקשיב…',
  rabbiInterrupt: 'עצור',
  rabbiAskPlaceholder: 'שאל את הרב…',
  rabbiDisabledByHost: 'המארח השבית זמנית שאלות לרב AI.',
  rabbiFloorTakenBy: (name) => `מדבר: ${name}`,
  visualOfferTitle: 'הרב מציע הסבר חזותי',
  visualOfferShow: 'הצג',
  visualOfferDismiss: 'סגור',

  chatTab: 'צ׳אט',
  participantsTab: 'משתתפים',
  chatPlaceholder: 'הודעה לחדר…',
  askRabbiPlaceholder: 'שאלה לרב AI…',
  chatTargetRoom: 'חדר',
  chatTargetRabbi: 'רב AI',
  send: 'שליחה',
  emptyChat: 'אין הודעות עדיין — התחילו ללמוד!',
  inviteCardTitle: 'קישור הזמנה',
  inviteCodeLabel: 'קוד',
  raisedHandsQueue: 'ידיים מורמות',
  grantFloor: 'תן רשות דיבור',
  releaseFloor: 'בטל רשות דיבור',
  muteParticipant: 'השתק',
  promoteCohost: 'מנה למארח משנה',
  demoteCohost: 'החזר למשתתף',
  removeParticipant: 'הסר',
  rabbiQuestionBadge: 'שאלה לרב',
  rabbiReplyBadge: 'רב AI',

  muteAll: 'השתק הכל',
  lockRoom: 'נעל חדר',
  unlockRoom: 'פתח חדר',
  allowSelfUnmuteLabel: 'אפשר ביטול השתקה עצמי',
  allowAskRabbiLabel: 'אפשר שאלות לרב AI',
  allowScreenShareLabel: 'אפשר שיתוף מסך',
  deleteRoom: 'מחק חדר',
  deleteRoomConfirm: 'לאשר מחיקה?',

  createNewRoom: 'יצירת חדר חדש',
  inviteInputPlaceholder: 'קוד הזמנה או קישור מלא (לדוגמה: ABCD-1234)',
  joinByCode: 'הצטרפות עם קוד / קישור',
  publicRooms: 'חדרים ציבוריים',
  noPublicRooms: 'אין כרגע חדרים ציבוריים פתוחים.',
  noPublicRoomsHint: 'צרו את החדר הראשון ושתפו את הקישור.',
  join: 'הצטרפות',
  livekitSetupHint:
    'הערה: הצ׳אט, הרמת יד, סנכרון הדף ורב AI פועלים מיד. וידאו ושמע רב-משתתפים דורשים הגדרת LiveKit בשרת.',
  wsNotConfiguredWarning: 'שרת WebSocket לחדר לימוד בזמן אמת אינו מוגדר עדיין בדומיין זה.',
  yourName: 'השם שלך',
  namePlaceholder: 'לדוגמה: דוד',
  roomTitleLabel: 'שם החדר',
  roomTitlePlaceholder: (folio) => `${folio} — לימוד משותף`,
  visibility: 'נראות',
  visibilityPublic: 'ציבורי',
  visibilityPrivate: 'לפי קישור',
  studyLevel: 'רמת לימוד',
  createAllowSelfUnmute: 'המשתתפים יכולים לפתוח מיקרופון בחופשיות',
  createAllowAskRabbi: 'המשתתפים יכולים לשאול את רב AI',
  createAndEnter: 'צור והיכנס לחדר',
  enterRoom: 'כניסה לחדר',
  invalidInviteCode: 'הזן קוד הזמנה או קישור מלא לחדר.',
  invalidApiResponse: (s) => `תגובת API לא תקינה מהשרת (HTTP ${s}).`,
  invalidJsonResponse: (s) => `לא ניתן לקרוא תגובת JSON מהשרת (HTTP ${s}).`,

  errMicPermissionDenied: 'הרשאת המיקרופון נדחתה — אפשר אותה בהגדרות הדפדפן.',
  errCamPermissionDenied: 'הרשאת המצלמה נדחתה — אפשר אותה בהגדרות הדפדפן.',
  errMicNotFound: 'לא נמצא מיקרופון — בדוק את חיבור ההתקן.',
  errCamNotFound: 'לא נמצאה מצלמה — בדוק את חיבור ההתקן.',
  errMicInUse: 'המיקרופון בשימוש ע״י יישום אחר.',
  errCamInUse: 'המצלמה בשימוש ע״י יישום אחר.',
  errDeviceUnsupported: 'מצלמה או מיקרופון אינם זמינים בדפדפן זה.',
  errInsecureContext: 'מצלמה ומיקרופון דורשים חיבור HTTPS מאובטח.',
  errConstraints: 'הגדרות ההתקן אינן נתמכות — נסה התקן אחר.',
  errMicGeneric: (d) => `לא ניתן להפעיל מיקרופון${d ? ` (${d})` : ''}.`,
  errCamGeneric: (d) => `לא ניתן להפעיל מצלמה${d ? ` (${d})` : ''}.`,
  errPublishDenied: 'שידור וידאו/קול הוגבל ע״י המארח בחדר זה.',
  errLiveKitTokenUnavailable: (d) =>
    `לא התקבל אסימון LiveKit${d ? ` (${d})` : ''} — הצ׳אט, הדף ורב AI עדיין פעילים.`,
  errLiveKitTokenUnreachable: 'לא ניתן להגיע לשרת LiveKit — בדוק את חיבור הרשת.',
  errLiveKitConnectFailed: (d) =>
    `החיבור ל-LiveKit נכשל${d ? ` (${d})` : ''}.`,
  errHostMutedMic: 'המארח הגביל זמנית את פתיחת המיקרופון.',
  errHostBlockedScreenShare: 'המארח הגביל זמנית את שיתוף המסך.',
  errScreenShareUnsupported: 'שיתוף מסך אינו זמין בדפדפן או במכשיר זה.',
  errScreenShareFailed: (d) => `לא ניתן להתחיל שיתוף מסך${d ? ` (${d})` : ''}.`,
  errScreenNoVideoTrack: 'לא נמצא ערוץ וידאו לשיתוף המסך.',
  errStartRabbiFirst: 'הפעל תחילה את רב AI המשותף.',
  errRabbiMicFailed: 'לא ניתן לגשת למיקרופון לשיחה עם הרב.',
  errRoomStorageUnavailable: 'אחסון החדרים אינו זמין זמנית.',
  errRoomStorageAuthFailed:
    'מפתח הגישה למסד נתוני החדרים נדחה. יש לוודא ש-SUPABASE_SERVICE_ROLE_KEY תואם לפרויקט sefkyueigdnjgiirshll ולנסות שוב.',
  errRoomStorageSchemaMissing:
    'טבלת החדרים במסד הנתונים עדיין לא אותחלה. יש להריץ את המיגרציה של chavruta_rooms ולנסות שוב.',
  retryLoadRooms: 'נסה שוב',

  adminTools: 'מנהל',
  adminKeyLabel: 'מפתח מנהל',
  adminKeyPlaceholder: 'הזן מפתח מנהל שרת…',
  adminCheckRooms: 'בדיקת כמות חדרים',
  adminDeleteAll: 'מחיקת כל החדרים',
  adminDeleteAllConfirm: 'אישור: מחק הכל',
  adminDeletedResult: (count) => `נמחקו ${count} חדרים.`,
  adminSummaryText: (total, pub, priv, expired) =>
    `סה"כ: ${total} · ציבוריים: ${pub} · פרטיים: ${priv} · פגי תוקף: ${expired}`,
  adminInvalidKey: 'מפתח מנהל שגוי.',
  adminNotConfigured: 'CHAVRUTA_ADMIN_KEY אינו מוגדר בשרת.',
};

const RU_OVERRIDES: Partial<ChavrutaRoomStrings> = {
  studyRoomTitle: 'Учебная комната',
  connected: 'Подключено',
  connecting: 'Подключение…',
  reconnecting: 'Переподключение…',
  disconnected: 'Отключено',
  participantsCount: (n) => `${n} уч.`,
  camera: 'Камера',
  mic: 'Микрофон',
  shareScreen: 'Экран',
  participants: 'Участники',
  chat: 'Чат',
  whiteboard: 'Доска / Даф',
  aiRabbi: 'AI Раввин',
  createRoom: 'Создать',
  joinRoom: 'Войти',
  inviteLink: 'Ссылка',
  settings: 'Настройки',
  leave: 'Выйти',
  qualityGood: 'Хорошая связь',
  qualityExcellent: 'Отличная связь',
  qualityPoor: 'Слабая связь',
  secureConnection: 'Защищено',
  you: 'Вы',
  handBadge: 'Рука',
  send: 'Отправить',
  join: 'Войти',
  refresh: 'Обновить',
  deleteRoom: 'Удалить комнату',
  deleteRoomConfirm: 'Удалить?',
};

const FR_OVERRIDES: Partial<ChavrutaRoomStrings> = {
  studyRoomTitle: 'Salle d’étude',
  connected: 'Connecté',
  connecting: 'Connexion…',
  participantsCount: (n) => `${n} part.`,
  camera: 'Caméra',
  mic: 'Micro',
  shareScreen: 'Partager',
  participants: 'Participants',
  chat: 'Chat',
  whiteboard: 'Synchro Daf',
  aiRabbi: 'Rabbin IA',
  createRoom: 'Créer',
  joinRoom: 'Rejoindre',
  inviteLink: 'Lien',
  settings: 'Réglages',
  leave: 'Quitter',
  qualityGood: 'Bonne connexion',
  qualityExcellent: 'Excellente connexion',
  qualityPoor: 'Connexion faible',
  secureConnection: 'Connexion sécurisée',
  you: 'Vous',
  deleteRoom: 'Supprimer la salle',
  deleteRoomConfirm: 'Confirmer ?',
};

const ES_OVERRIDES: Partial<ChavrutaRoomStrings> = {
  studyRoomTitle: 'Sala de estudio',
  connected: 'Conectado',
  connecting: 'Conectando…',
  participantsCount: (n) => `${n} part.`,
  camera: 'Cámara',
  mic: 'Micrófono',
  shareScreen: 'Pantalla',
  participants: 'Participantes',
  chat: 'Chat',
  whiteboard: 'Sincr. Daf',
  aiRabbi: 'Rabino IA',
  createRoom: 'Crear',
  joinRoom: 'Unirse',
  inviteLink: 'Enlace',
  settings: 'Ajustes',
  leave: 'Salir',
  qualityGood: 'Buena conexión',
  qualityExcellent: 'Excelente conexión',
  qualityPoor: 'Conexión débil',
  secureConnection: 'Conexión segura',
  you: 'Tú',
  deleteRoom: 'Eliminar sala',
  deleteRoomConfirm: '¿Confirmar?',
};

const DE_OVERRIDES: Partial<ChavrutaRoomStrings> = {
  studyRoomTitle: 'Lernraum',
  connected: 'Verbunden',
  connecting: 'Verbinde…',
  participantsCount: (n) => `${n} Teiln.`,
  camera: 'Kamera',
  mic: 'Mikrofon',
  shareScreen: 'Bildschirm',
  participants: 'Teilnehmer',
  chat: 'Chat',
  whiteboard: 'Daf-Sync',
  aiRabbi: 'KI-Rabbi',
  createRoom: 'Erstellen',
  joinRoom: 'Beitreten',
  inviteLink: 'Einladen',
  settings: 'Einstellungen',
  leave: 'Verlassen',
  qualityGood: 'Gute Verbindung',
  qualityExcellent: 'Sehr gute Verbindung',
  qualityPoor: 'Schwache Verbindung',
  secureConnection: 'Sichere Verbindung',
  you: 'Sie',
  deleteRoom: 'Raum löschen',
  deleteRoomConfirm: 'Bestätigen?',
};

const ROOM_STRINGS_MAP: Record<RoomUiLang, ChavrutaRoomStrings> = {
  ka: KA_STRINGS,
  en: EN_STRINGS,
  he: HE_STRINGS,
  ru: { ...EN_STRINGS, ...RU_OVERRIDES },
  fr: { ...EN_STRINGS, ...FR_OVERRIDES },
  es: { ...EN_STRINGS, ...ES_OVERRIDES },
  de: { ...EN_STRINGS, ...DE_OVERRIDES },
};

export function getRoomStrings(lang?: string): ChavrutaRoomStrings {
  const normalized = normalizeChavrutaLang(lang ?? 'ka') as RoomUiLang;
  return ROOM_STRINGS_MAP[normalized] ?? KA_STRINGS;
}

export function isRtlLang(lang?: string): boolean {
  return normalizeChavrutaLang(lang ?? 'ka') === 'he';
}

export function formatRoomDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function classifyMediaError(
  err: unknown,
  kind: 'camera' | 'microphone',
  lang?: string
): string {
  const s = getRoomStrings(lang);
  const name =
    err instanceof Error
      ? err.name
      : typeof err === 'object' && err !== null && 'name' in err
        ? String((err as { name?: unknown }).name ?? '')
        : '';
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : '';
  const detail = [name, rawMessage].filter(Boolean).join(': ').slice(0, 120);
  const lower = `${name} ${rawMessage}`.toLowerCase();

  if (lower.includes('insufficient permissions') || lower.includes('canpublish') || lower.includes('permission to publish')) {
    return s.errPublishDenied;
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || lower.includes('permission denied')) {
    return kind === 'camera' ? s.errCamPermissionDenied : s.errMicPermissionDenied;
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || lower.includes('requested device not found')) {
    return kind === 'camera' ? s.errCamNotFound : s.errMicNotFound;
  }
  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    lower.includes('could not start video source') ||
    lower.includes('device in use')
  ) {
    return kind === 'camera' ? s.errCamInUse : s.errMicInUse;
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return s.errConstraints;
  }
  if (name === 'SecurityError' || lower.includes('secure context')) {
    return s.errInsecureContext;
  }
  if (name === 'NotSupportedError' || lower.includes('getusermedia is not implemented')) {
    return s.errDeviceUnsupported;
  }

  return kind === 'camera' ? s.errCamGeneric(detail) : s.errMicGeneric(detail);
}

export function classifyLiveKitConnectError(err: unknown, lang?: string): string {
  const s = getRoomStrings(lang);
  const rawMessage = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const detail = rawMessage.replace(/Bearer\s+\S+/gi, '[redacted]').replace(/token=\S+/gi, 'token=[redacted]').slice(0, 140);
  return s.errLiveKitConnectFailed(detail);
}
