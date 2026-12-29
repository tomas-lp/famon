import homeSvg from 'pixelarticons/svg/home.svg?raw';
import usersSvg from 'pixelarticons/svg/users.svg?raw';
import chatSvg from 'pixelarticons/svg/message-text.svg?raw';
import userSvg from 'pixelarticons/svg/user.svg?raw';
import gearSvg from 'pixelarticons/svg/settings-cog.svg?raw';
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

const PIN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" viewBox="0 0 24 24">' +
  '<path d="M6 2h12v2H6zM8 4h2v6H8zm6 0h2v6h-2zM6 10h2v2H6zm10 0h2v2h-2zM4 12h16v2H4zm7 2h2v8h-2z"/>' +
  '</svg>';

const PIN_OFF_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" viewBox="0 0 24 24">' +
  '<path d="M6 2h12v2H6zM8 4h2v3H8zm6 0h2v6h-2zM6 10h2v2H6zm10 0h2v2h-2zM4 12h8v2H4zm12 0h4v2h-4zm-5 2h2v8h-2z"/>' +
  '<path d="M2 2h2v2H2zm2 2h2v2H4zm2 2h2v2H6zm2 2h2v2H8zm2 2h2v2h-2zm2 2h2v2h-2zm2 2h2v2h-2zm2 2h2v2h-2zm2 2h2v2h-2zm2 2h2v2h-2z"/>' +
  '</svg>';

const ICONS = {
  home: normalizeSvg(homeSvg),
  users: normalizeSvg(usersSvg),
  chat: normalizeSvg(chatSvg),
  avatar: normalizeSvg(userSvg),
  gear: normalizeSvg(gearSvg),
  pin: normalizeSvg(PIN_SVG),
  pinOff: normalizeSvg(PIN_OFF_SVG),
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
export function PxStar({ className = 'w-4 h-4' }: IconProps) {
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
      aria-hidden="true"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        style={{ width: '100%', height: '100%', display: 'block', shapeRendering: 'crispEdges' }}
      >
        <g fill="#facc15">
          <rect x="11" y="3" width="2" height="4" />
          <rect x="9" y="7" width="6" height="2" />
          <rect x="3" y="9" width="18" height="2" />
          <rect x="5" y="11" width="14" height="2" />
          <rect x="7" y="13" width="10" height="3" />
          <rect x="5" y="16" width="5" height="2" />
          <rect x="14" y="16" width="5" height="2" />
          <rect x="5" y="18" width="3" height="2" />
          <rect x="16" y="18" width="3" height="2" />
        </g>
        <g fill="#fef9c3">
          <rect x="11" y="5" width="2" height="2" />
          <rect x="5" y="9" width="6" height="2" />
          <rect x="7" y="11" width="2" height="2" />
        </g>
        <g fill="#eab308">
          <rect x="15" y="11" width="4" height="2" />
          <rect x="14" y="13" width="3" height="3" />
          <rect x="16" y="16" width="3" height="4" />
          <rect x="5" y="18" width="3" height="2" />
        </g>
        <path
          fill="#5c3116"
          d="M5 20H8V22H3V16H5V20ZM21 22H16V20H19V16H21V22ZM10 20H8V18H10V20ZM16 20H14V18H16V20ZM14 18H10V16H14V18ZM7 16H5V13H7V16ZM19 16H17V13H19V16ZM5 13H3V11H5V13ZM21 13H19V11H21V13ZM9 9H3V11H1V7H9V9ZM23 11H21V9H15V7H23V11ZM11 7H9V3H11V7ZM15 7H13V3H15V7ZM13 3H11V1H13V3Z"
        />
      </svg>
    </span>
  );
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
  return <RawIcon html={ICONS.pinOff} className={`opacity-65 ${className}`} />;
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
