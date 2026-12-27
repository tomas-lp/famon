import homeSvg from 'pixelarticons/svg/home.svg?raw';
import usersSvg from 'pixelarticons/svg/users.svg?raw';
import chatSvg from 'pixelarticons/svg/message-text.svg?raw';
import userSvg from 'pixelarticons/svg/user.svg?raw';
import gearSvg from 'pixelarticons/svg/settings-cog.svg?raw';
import pinSvg from 'pixelarticons/svg/map-pin.svg?raw';
import eyeSvg from 'pixelarticons/svg/eye.svg?raw';
import eyeOffSvg from 'pixelarticons/svg/eye-off.svg?raw';
import collapseSvg from 'pixelarticons/svg/collapse.svg?raw';
import sendSvg from 'pixelarticons/svg/send.svg?raw';
import musicSvg from 'pixelarticons/svg/music.svg?raw';
import cursorSvg from 'pixelarticons/svg/cursor-minimal.svg?raw';
import powerSvg from 'pixelarticons/svg/power.svg?raw';
import logoutSvg from 'pixelarticons/svg/logout.svg?raw';
import loginSvg from 'pixelarticons/svg/login.svg?raw';
import chevronDownSvg from 'pixelarticons/svg/chevron-down.svg?raw';
import undoSvg from 'pixelarticons/svg/undo.svg?raw';
import downloadSvg from 'pixelarticons/svg/download.svg?raw';
import refreshSvg from 'pixelarticons/svg/refresh.svg?raw';
import closeSvg from 'pixelarticons/svg/close.svg?raw';
import checkSvg from 'pixelarticons/svg/check.svg?raw';

import laptopSvg from 'pixelarticons/svg/laptop.svg?raw';
import gamepadSvg from 'pixelarticons/svg/gamepad.svg?raw';
import headphoneSvg from 'pixelarticons/svg/headphone.svg?raw';
import micSvg from 'pixelarticons/svg/mic.svg?raw';
import bookOpenSvg from 'pixelarticons/svg/book-open.svg?raw';
import coffeeSvg from 'pixelarticons/svg/coffee.svg?raw';
import sofaSvg from 'pixelarticons/svg/sofa.svg?raw';
import moonSvg from 'pixelarticons/svg/moon.svg?raw';
import handSvg from 'pixelarticons/svg/hand.svg?raw';
import fireSvg from 'pixelarticons/svg/fire.svg?raw';
import laughSvg from 'pixelarticons/svg/laugh.svg?raw';
import heartSvg from 'pixelarticons/svg/heart.svg?raw';

import { REACTION_META, type ActivityCategory, type ReactionId } from '../types/famon';

export interface IconProps {
  className?: string;
}

function normalizeSvg(raw: string): string {
  return raw.replace(
    /<svg([^>]*)>/,
    '<svg$1 style="width:100%;height:100%;display:block;shape-rendering:crispEdges">',
  );
}

const ICONS = {
  home: normalizeSvg(homeSvg),
  users: normalizeSvg(usersSvg),
  chat: normalizeSvg(chatSvg),
  avatar: normalizeSvg(userSvg),
  gear: normalizeSvg(gearSvg),
  pin: normalizeSvg(pinSvg),
  eye: normalizeSvg(eyeSvg),
  eyeOff: normalizeSvg(eyeOffSvg),
  collapse: normalizeSvg(collapseSvg),
  send: normalizeSvg(sendSvg),
  music: normalizeSvg(musicSvg),
  cursor: normalizeSvg(cursorSvg),
  power: normalizeSvg(powerSvg),
  logout: normalizeSvg(logoutSvg),
  login: normalizeSvg(loginSvg),
  chevronDown: normalizeSvg(chevronDownSvg),
  undo: normalizeSvg(undoSvg),
  download: normalizeSvg(downloadSvg),
  refresh: normalizeSvg(refreshSvg),
  close: normalizeSvg(closeSvg),
  check: normalizeSvg(checkSvg),
  coding: normalizeSvg(laptopSvg),
  gaming: normalizeSvg(gamepadSvg),
  musicAct: normalizeSvg(headphoneSvg),
  meeting: normalizeSvg(micSvg),
  studying: normalizeSvg(bookOpenSvg),
  eating: normalizeSvg(coffeeSvg),
  chill: normalizeSvg(sofaSvg),
  afk: normalizeSvg(moonSvg),
  wave: normalizeSvg(handSvg),
  fire: normalizeSvg(fireSvg),
  laugh: normalizeSvg(laughSvg),
  heart: normalizeSvg(heartSvg),
};

function RawIcon({
  html,
  className = 'w-4 h-4',
}: {
  html: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function PxHome({ className }: IconProps) {
  return <RawIcon html={ICONS.home} className={className} />;
}
export function PxUsers({ className }: IconProps) {
  return <RawIcon html={ICONS.users} className={className} />;
}
export function PxChat({ className }: IconProps) {
  return <RawIcon html={ICONS.chat} className={className} />;
}
export function PxAvatar({ className }: IconProps) {
  return <RawIcon html={ICONS.avatar} className={className} />;
}
export function PxGear({ className }: IconProps) {
  return <RawIcon html={ICONS.gear} className={className} />;
}
export function PxPin({ className }: IconProps) {
  return <RawIcon html={ICONS.pin} className={className} />;
}
export function PxPinOff({ className = 'w-4 h-4' }: IconProps) {
  return <RawIcon html={ICONS.pin} className={`opacity-45 ${className}`} />;
}
export function PxShield({ className }: IconProps) {
  return <RawIcon html={ICONS.eye} className={className} />;
}
export function PxShieldOff({ className }: IconProps) {
  return <RawIcon html={ICONS.eyeOff} className={className} />;
}
export function PxMinimize({ className }: IconProps) {
  return <RawIcon html={ICONS.collapse} className={className} />;
}
export function PxSend({ className }: IconProps) {
  return <RawIcon html={ICONS.send} className={className} />;
}
export function PxMusic({ className }: IconProps) {
  return <RawIcon html={ICONS.music} className={className} />;
}
export function PxCursor({ className }: IconProps) {
  return <RawIcon html={ICONS.cursor} className={className} />;
}
export function PxPower({ className }: IconProps) {
  return <RawIcon html={ICONS.power} className={className} />;
}
export function PxDoor({ className }: IconProps) {
  return <RawIcon html={ICONS.logout} className={className} />;
}
export function PxLogin({ className }: IconProps) {
  return <RawIcon html={ICONS.login} className={className} />;
}
export function PxChevronDown({ className }: IconProps) {
  return <RawIcon html={ICONS.chevronDown} className={className} />;
}
export function PxUndo({ className }: IconProps) {
  return <RawIcon html={ICONS.undo} className={className} />;
}
export function PxDownload({ className }: IconProps) {
  return <RawIcon html={ICONS.download} className={className} />;
}
export function PxRefresh({ className }: IconProps) {
  return <RawIcon html={ICONS.refresh} className={className} />;
}
export function PxClose({ className }: IconProps) {
  return <RawIcon html={ICONS.close} className={className} />;
}
export function PxCheck({ className }: IconProps) {
  return <RawIcon html={ICONS.check} className={className} />;
}

const ACTIVITY_HTML: Record<ActivityCategory, string> = {
  coding: ICONS.coding,
  gaming: ICONS.gaming,
  music: ICONS.musicAct,
  meeting: ICONS.meeting,
  studying: ICONS.studying,
  eating: ICONS.eating,
  chill: ICONS.chill,
  afk: ICONS.afk,
};

export function PxActivityIcon({
  category,
  className = 'w-4 h-4',
}: {
  category: ActivityCategory;
  className?: string;
}) {
  return <RawIcon html={ACTIVITY_HTML[category]} className={className} />;
}

const REACTION_HTML: Record<ReactionId, string> = {
  wave: ICONS.wave,
  fire: ICONS.fire,
  laugh: ICONS.laugh,
  coffee: ICONS.eating,
  gaming: ICONS.gaming,
  heart: ICONS.heart,
};

export function PxReactionIcon({
  id,
  className = 'w-4 h-4',
}: {
  id: ReactionId;
  className?: string;
}) {
  return (
    <span style={{ color: REACTION_META[id].color }} className="inline-flex items-center justify-center">
      <RawIcon html={REACTION_HTML[id]} className={className} />
    </span>
  );
}
