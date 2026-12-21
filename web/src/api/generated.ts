// Generated from api/openapi.yaml. Do not edit.

export type Airing = {
  id: number;
  channelId: number;
  title: string;
  subtitle?: string;
  description?: string;
  category?: string;
  programId?: string;
  new?: boolean;
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  season?: number;
  episode?: number;
  episodeLabel?: string;
  originalAir?: string;
  seriesId?: string;
  live?: boolean;
  premiere?: boolean;
  finale?: boolean;
  rating?: string;
  cast?: string;
  gameId?: string;
  guideSource?: string;
  cc?: boolean;
  video?: string;
  audio?: string;
  guideNumber?: string;
  channelName?: string;
  start: string;
  end: string;
};

export type Caps = {
  platform: string;
  video: string[];
  audio: string[];
  maxHeight?: number;
  network?: string;
  alternates?: boolean;
};

export type CatalogBackup = {
  name: string;
  kind: string;
  takenAt: string;
  bytes: number;
};

export type Channel = {
  id: number;
  deviceId: string;
  guideNumber: string;
  guideName: string;
  displayNumber: string;
  displayName: string;
  videoCodec?: string;
  audioCodec?: string;
  hd: boolean;
  favorite: boolean;
  enabled: boolean;
  hidden: boolean;
  present: boolean;
  guideKey?: string;
  artUrl?: string;
  artWidth?: number;
  artHeight?: number;
  network?: string;
  protected?: boolean;
  captions?: boolean;
  audio?: string;
  signal?: SignalReading;
  standard?: string;
  twinId?: number;
  twinChoice?: string;
  playsAs?: number;
  sameAs?: number;
  soundSwapped?: boolean;
  soundCheckedAt?: string;
  soundCheckedBy?: string;
};

export type ChannelPatch = {
  favorite?: boolean;
  enabled?: boolean;
  hidden?: boolean;
  customName?: string;
  customNumber?: string;
  guideKey?: string;
  twinChoice?: string;
  soundSwapped?: boolean;
};

export type ChannelSignal = {
  channelId: number;
  number: string;
  name: string;
  frequencyHz?: number;
  strength?: number;
  quality?: number;
  symbol?: number;
  verdict?: string;
  tip?: string;
  live?: boolean;
  checkedAt?: string;
};

export type ClientDevice = {
  id: string;
  name: string;
  kind: string;
  scopes: string[];
  createdAt: string;
  lastSeenAt?: string;
  revokedAt?: string;
};

export type ClientSeat = {
  auth: string;
  device?: ClientDevice;
};

export type CloudflareProblem = {
  code: string;
  message: string;
};

export type CloudflareStatus = {
  state: string;
  purpose?: string;
  loginUrl?: string;
  expiresAt?: string;
  zone?: CloudflareZone;
  hostname?: string;
  step?: string;
  error?: CloudflareProblem;
  dnsLeft?: string;
  managed: boolean;
  tunnel: TunnelStatus;
};

export type CloudflareZone = {
  id: string;
  name?: string;
};

export type Device = {
  deviceId: string;
  friendlyName: string;
  modelNumber?: string;
  firmwareName?: string;
  firmwareVersion?: string;
  upgradeAvailable?: string;
  baseUrl: string;
  lineupUrl?: string;
  tunerCount: number;
  priority?: number;
  lastSeen?: string;
  note?: string;
  offline?: boolean;
  retired?: boolean;
};

export type DeviceHealth = {
  deviceId: string;
  model: string;
  firmwareVersion: string;
  tuners: TunerLock[];
  error?: string;
  noStatus?: boolean;
  tunerCount?: number;
  streams?: number;
};

export type DirectStatus = {
  enabled: boolean;
  state: string;
  name?: string;
  url?: string;
  expires?: string;
  trusted: boolean;
  addresses: string[];
  lastError?: string;
  errorAt?: string;
  reason?: string;
};

export type Event = {
  id: number;
  at: string;
  kind: string;
  message: string;
};

export type FrameListFrames = {
  at: number;
  earlier?: boolean;
  id: number;
  sweep?: boolean;
};

export type FrameList = {
  channels: number[];
  frames?: FrameListFrames[];
  noSignal?: number[];
};

export type Game = {
  id: string;
  league: string;
  name: string;
  shortName?: string;
  start: string;
  state: string;
  completed?: boolean;
  detail?: string;
  clock?: string;
  period?: number;
  broadcasts?: string[];
  teams?: SportsTeam[];
  redZone?: boolean;
  powerPlay?: boolean;
  situation?: string;
};

export type GameAlert = {
  id: string;
  kind: string;
  gameId: string;
  channelId: number;
  channel: string;
  text: string;
  detail?: string;
};

export type GuideSource = {
  source: string;
  on: boolean;
  lastOk?: string;
  next?: string;
  error?: string;
  fails?: number;
  listings?: number;
};

export type GuideSourcePull = {
  airings: number;
  channels: number;
  sources: GuideSource[];
};

export type Invite = {
  id: string;
  name: string;
  scopes: string[];
  createdAt: string;
  expiresAt: string;
};

export type InviteGrant = {
  invite: Invite;
  code: string;
  link?: string;
  appLink?: string;
};

export type Marker = {
  id: number;
  recordingId?: number;
  start: number;
  end: number;
  confidence?: number;
};

export type MediaLink = {
  url: string;
  expiresAt: string;
};

export type MosaicSession = {
  key: string;
  playlist: string;
  channelIds: number[];
  encoder: string;
  viewers: number;
};

export type MultiviewPlanBlocked = {
  channelId: number;
  holders: string[];
  reason: string;
};

export type MultiviewPlanOffers = {
  channelId: number;
  cost: string;
  label: string;
};

export type MultiviewPlanPlayable = {
  channelId: number;
  frequencyHz: number;
  shared: boolean;
};

export type MultiviewPlanStops = {
  at: string;
  channelId: number;
  reason: string;
};

export type MultiviewPlan = {
  playable: MultiviewPlanPlayable[];
  blocked: MultiviewPlanBlocked[];
  tunersNeeded: number;
  tunersFree: number;
  note?: string;
  offers?: MultiviewPlanOffers[];
  stops?: MultiviewPlanStops[];
};

export type NewPass = {
  title: string;
  kind?: string;
  duration?: number;
  date?: string;
  channelId?: number;
  padBefore?: number;
  padAfter?: number;
  airingStart?: string;
  matchKind?: string;
  priority?: number;
  episodes?: string;
  keepMode?: string;
  keepCount?: number;
  limitCount?: number;
  rerecord?: boolean;
  commercials?: boolean;
  timeStart?: string;
  timeEnd?: string;
  days?: number[];
};

export type NowChannel = {
  channelId: number;
  now?: Airing;
  next?: Airing;
  progress: number;
  art: string;
};

export type PairGrant = {
  token: string;
  device: ClientDevice;
};

export type PairPoll = {
  state: string;
  expiresAt?: string;
  token?: string;
  device?: ClientDevice;
};

export type PairTicket = {
  id: string;
  code: string;
  expiresAt: string;
  pollSecret?: string;
};

export type Pass = {
  id: number;
  title: string;
  channelId?: number;
  kind?: string;
  padBefore?: number;
  padAfter?: number;
  priority?: number;
  episodes?: string;
  keepMode?: string;
  keepCount?: number;
  limitCount?: number;
  rerecord?: boolean;
  commercials?: boolean;
  timeStart?: string;
  timeEnd?: string;
  matchKind?: string;
  days?: number[];
  airingStart?: string;
  duration?: number;
  date?: string;
};

export type PassList = {
  passes: Pass[];
};

export type PassPreview = {
  tunerCount: number;
  timeZone: string;
  utcOffset: number;
  items: PlannedAiring[];
  bumps: PlannedAiring[];
};

export type Person = {
  name: string;
  kind: string;
};

export type PictureMode = "broadcast" | "smooth" | "film";

export type PlannedAiring = {
  passId: number;
  airing: Airing;
  priority: number;
  padBefore: number;
  padAfter: number;
  conflict: boolean;
  skipped: boolean;
  reason?: string;
  waiting?: boolean;
  suggestion?: Suggestion;
  manual?: boolean;
};

export type Playback = {
  pictureMode: PictureMode;
  autoplay: string;
  layout: string;
};

export type PlaylistPickChannels = {
  id: string;
  name: string;
  number: string;
};

export type PlaylistPick = {
  pick: boolean;
  count: number;
  message: string;
  groups: string[];
  channels?: PlaylistPickChannels[];
};

export type Reception = {
  freeTuner: boolean;
  tunerAnswers: boolean;
  signalLost: boolean;
  emulator?: boolean;
};

export type Recording = {
  id: number;
  channelId: number;
  guideNumber: string;
  title: string;
  subtitle?: string;
  description?: string;
  category?: string;
  programId?: string;
  gameId?: string;
  passId?: number;
  status: string;
  error?: string;
  partial?: boolean;
  startedAt: string;
  endsAt?: string;
  endedAt?: string;
  bytes?: number;
  position?: number;
  durationSec?: number;
  watched?: number;
  keep?: boolean;
  file?: string;
  missing?: boolean;
  season?: number;
  episode?: number;
  episodeLabel?: string;
  originalAir?: string;
  progressAt?: string;
  introStart?: number;
  introEnd?: number;
  creditsStart?: number;
  health?: RecordingHealth;
};

export type RecordingHealth = {
  continuityErrors: number;
  transportErrors: number;
  syncLosses: number;
  packets: number;
  gaps?: number;
  lostSeconds?: number;
  damaged?: boolean;
};

export type RemoteCheck = {
  remoteUrl: string;
  state: string;
};

export type RemoteStatus = {
  remoteUrl: string;
  configured: string;
  tokenSet: boolean;
  tunnel: TunnelStatus;
  deviceAuth: boolean;
  invites: Invite[];
  here: boolean;
};

export type RoomState = {
  room: string;
  channelId?: number;
  mode: string;
  anchorServer: number;
  anchorMedia: number;
  rate: number;
  latency: string;
  latencyMs?: number;
  version: number;
  members: number;
  timing?: boolean;
  syncRound?: number;
  synced?: boolean;
  people?: Person[];
};

export type RoomTiming = {
  room: string;
  version: number;
  aligned: boolean;
  screens: ScreenTiming[];
};

export type SDAccount = {
  lineups: string[];
  maxLineups: number;
  expires?: string;
};

export type SDLineup = {
  id: string;
  name: string;
  transport: string;
  location?: string;
};

export type Screen = {
  id: string;
  name: string;
  kind: string;
  channelId?: number;
};

export type ScreenTiming = {
  id: string;
  name: string;
  state: string;
  mode: string;
  drift?: number;
  delay: number;
  buffer: number;
  correction: string;
};

export type SearchAiring = {
  audio?: string;
  cast?: string;
  category?: string;
  cc?: boolean;
  channelId: number;
  channelName?: string;
  description?: string;
  end: string;
  episode?: number;
  episodeLabel?: string;
  finale?: boolean;
  gameId?: string;
  guideNumber?: string;
  guideSource?: string;
  id: number;
  imageHeight?: number;
  imageUrl?: string;
  imageWidth?: number;
  live?: boolean;
  new?: boolean;
  originalAir?: string;
  premiere?: boolean;
  programId?: string;
  rating?: string;
  season?: number;
  seriesId?: string;
  start: string;
  subtitle?: string;
  title: string;
  video?: string;
};

export type SearchChannel = {
  id: number;
  number: string;
  name: string;
  network?: string;
  logo?: string;
  standard?: string;
  onNow?: Airing;
};

export type ServerInfo = {
  id: string;
  name: string;
  version: string;
  apiVersion: number;
  encoder?: string;
  tunerCount?: number;
  features: string[];
  minAppVersion?: string;
  discoveryKey?: string;
  update?: ServerUpdate;
  castAppId?: string;
  secureUrl?: string;
  timeZone?: string;
  timeZoneValid?: boolean;
  utcOffsetMinutes?: number;
  country?: string;
};

export type ServerUpdate = {
  version: string;
  notesUrl: string;
  message: string;
  install?: string;
  howTo?: string;
};

export type Settings = {
  layout?: string;
  profile?: string;
  audio?: string;
  encoder?: string;
  watermarkGB?: string;
  bufferMinutes?: string;
  writeNfo?: string;
  deleteWatchedDays?: string;
  makeRoom?: string;
  protectFavorites?: string;
  folderLayout?: string;
  gameAlerts?: string;
  pictureMode?: PictureMode;
  adaptive?: string;
  autoplay?: string;
  hdhrEmulate?: string;
  deviceAuth?: string;
  remoteUrl?: string;
  tunnelToken?: string;
  tunnelTokenSet?: string;
  deviceToken?: string;
  exportMosaics?: string;
  setupComplete?: string;
  needsSetup?: string;
  lastGuidePull?: string;
  nextGuidePull?: string;
  lastManualGuidePull?: string;
  lastGuideError?: string;
  lastGuideErrorAt?: string;
  hideScores?: string;
  liveScores?: string;
  checkUpdates?: string;
  stillSweep?: string;
  sdUser?: string;
  sdPassword?: string;
  sdLineup?: string;
  sdPasswordSet?: string;
  guideUrl?: string;
  tmdbKey?: string;
  tmdbKeySet?: string;
  sportsdbKey?: string;
  sportsdbKeySet?: string;
};

export type SetupFinish = {
  running: boolean;
  ready?: string;
  channelId?: number;
  steps: SetupStep[];
  needsGuide?: boolean;
  timeZone?: string;
  utcOffset?: number;
};

export type SetupStep = {
  id: string;
  title: string;
  state: string;
  detail?: string;
};

export type SignalReading = {
  quality: number;
  strength: number;
  at: string;
};

export type Slot = {
  recordingId: number;
  title: string;
  start: string;
  end: string;
};

export type Source = {
  id: number;
  kind: string;
  name: string;
  url?: string;
  xmltvUrl?: string;
  enabled: boolean;
  stableKey?: string;
  priority?: number;
  tunerCount?: number;
  streamLimit?: number;
  streamFormat?: string;
  hasGuide?: boolean;
  needsTuner?: boolean;
  refresh?: string;
  lastRefresh?: string;
  health?: string;
  streamsInUse?: number;
  deviceId?: string;
  groups?: string;
  start?: number;
};

export type SportsTeam = {
  name: string;
  short?: string;
  abbr?: string;
  score?: string;
  home?: boolean;
  color?: string;
  altColor?: string;
  logo?: string;
};

export type StorageKeep = {
  id: number;
  keep: number;
};

export type StoragePlan = {
  deleteWatchedDays: number;
  makeRoom: boolean;
  protectFavorites: boolean;
  watermarkGB: number;
  freeBytes: number;
  reserveBytes: number;
  shortBytes: number;
  covers: boolean;
  roomNote?: string;
  remove: StoragePlanItem[];
  held: StoragePlanItem[];
  again: StoragePlanItem[];
};

export type StoragePlanItem = {
  id: number;
  title: string;
  bytes: number;
  rule: string;
  reason: string;
  when?: string;
};

export type StorageShow = {
  title: string;
  count: number;
  bytes: number;
  oldest: string;
  newest: string;
  pass?: StorageKeep;
};

export type StorageShows = {
  shows: StorageShow[];
};

export type StreamInfo = {
  rendition: string;
  video: string;
  audio: string;
  mode?: PictureMode;
  reason: string;
  sourceVideo?: string;
  sourceAudio?: string;
  encoder?: string;
  scan?: string;
  sourceWidth?: number;
  sourceHeight?: number;
  sourceFps?: string;
  outputWidth?: number;
  outputHeight?: number;
  outputFps?: string;
  bitrate?: string;
  decode?: string;
};

export type Suggestion = {
  channelId: number;
  guideNumber?: string;
  title: string;
  start: string;
  end: string;
};

export type TeamFollow = {
  id?: number;
  name: string;
  short?: string;
  abbr?: string;
  league?: string;
  logo?: string;
  color?: string;
  record?: boolean;
};

export type TeamList = {
  teams: TeamFollow[];
};

export type Tuner = {
  index: number;
  guide?: string;
  name?: string;
  target?: string;
  ours: boolean;
  strength?: number;
  quality?: number;
  symbol?: number;
  viewers?: number;
};

export type TunerLock = {
  index: number;
  locked: boolean;
};

export type TunnelStatus = {
  state: string;
  message?: string;
  hostnames?: string[];
  connections: number;
  since?: string;
};

export type VirtualChannel = {
  id: number;
  number: string;
  name: string;
  orderMode?: string;
  ruleTitle?: string;
  recordings: number[];
};

export type WatchSession = {
  channelId: number;
  playlist: string;
  mainPlaylist?: string;
  rendition: string;
  stream: StreamInfo;
  profile?: string;
  audio?: string;
  encoder: string;
  picture?: PictureMode;
  videoMode?: string;
  shared: boolean;
  viewers: number;
  frequencyHz?: number;
  program?: number;
  hints?: string[];
  tuners?: Tuner[];
  boot?: string;
};
