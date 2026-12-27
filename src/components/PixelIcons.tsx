interface IconProps {
  className?: string;
}

function PxSvg({ className = 'w-4 h-4', children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function PxHome({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="7" y="1" width="2" height="2" fill="#9c3723" />
      <rect x="5" y="3" width="6" height="2" fill="#b8442a" />
      <rect x="3" y="5" width="10" height="2" fill="#c94f32" />
      <rect x="1" y="7" width="14" height="2" fill="#9c3723" />
      <rect x="3" y="9" width="10" height="6" fill="#d6954a" />
      <rect x="6" y="10" width="4" height="5" fill="#6b3b1e" />
      <rect x="7" y="11" width="2" height="4" fill="#9a5b2c" />
      <rect x="4" y="10" width="1" height="2" fill="#67b8e3" />
      <rect x="11" y="10" width="1" height="2" fill="#67b8e3" />
    </PxSvg>
  );
}

export function PxUsers({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="4" y="2" width="4" height="4" />
      <rect x="2" y="7" width="8" height="2" />
      <rect x="2" y="9" width="8" height="5" />
      <rect x="10" y="3" width="3" height="3" opacity="0.7" />
      <rect x="11" y="7" width="3" height="6" opacity="0.7" />
    </PxSvg>
  );
}

export function PxChat({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="2" y="2" width="12" height="9" />
      <rect x="4" y="11" width="3" height="2" />
      <rect x="4" y="13" width="2" height="1" />
      <rect x="4" y="5" width="8" height="1" fill="#fff4d8" />
      <rect x="4" y="7" width="6" height="1" fill="#fff4d8" />
    </PxSvg>
  );
}

export function PxAvatar({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="5" y="1" width="6" height="2" />
      <rect x="4" y="3" width="8" height="5" />
      <rect x="6" y="5" width="1" height="2" fill="#fff4d8" />
      <rect x="9" y="5" width="1" height="2" fill="#fff4d8" />
      <rect x="4" y="9" width="8" height="5" />
      <rect x="2" y="10" width="2" height="3" />
      <rect x="12" y="10" width="2" height="3" />
    </PxSvg>
  );
}

export function PxGear({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="7" y="1" width="2" height="3" />
      <rect x="7" y="12" width="2" height="3" />
      <rect x="1" y="7" width="3" height="2" />
      <rect x="12" y="7" width="3" height="2" />
      <rect x="3" y="3" width="2" height="2" />
      <rect x="11" y="3" width="2" height="2" />
      <rect x="3" y="11" width="2" height="2" />
      <rect x="11" y="11" width="2" height="2" />
      <rect x="4" y="4" width="8" height="8" />
      <rect x="6" y="6" width="4" height="4" fill="#fff4d8" />
    </PxSvg>
  );
}

export function PxPin({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="5" y="2" width="6" height="2" />
      <rect x="6" y="4" width="4" height="4" />
      <rect x="4" y="8" width="8" height="2" />
      <rect x="7" y="10" width="2" height="5" />
    </PxSvg>
  );
}

export function PxPinOff({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="5" y="2" width="6" height="2" opacity="0.45" />
      <rect x="6" y="4" width="4" height="4" opacity="0.45" />
      <rect x="4" y="8" width="8" height="2" opacity="0.45" />
      <rect x="7" y="10" width="2" height="5" opacity="0.45" />
      <rect x="2" y="2" width="2" height="2" />
      <rect x="4" y="4" width="2" height="2" />
      <rect x="6" y="6" width="2" height="2" />
      <rect x="8" y="8" width="2" height="2" />
      <rect x="10" y="10" width="2" height="2" />
      <rect x="12" y="12" width="2" height="2" />
    </PxSvg>
  );
}

export function PxShield({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="3" y="2" width="10" height="2" />
      <rect x="2" y="4" width="12" height="5" />
      <rect x="4" y="9" width="8" height="3" />
      <rect x="6" y="12" width="4" height="2" />
      <rect x="7" y="14" width="2" height="1" />
    </PxSvg>
  );
}

export function PxShieldOff({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="3" y="2" width="10" height="2" opacity="0.45" />
      <rect x="2" y="4" width="12" height="5" opacity="0.45" />
      <rect x="4" y="9" width="8" height="3" opacity="0.45" />
      <rect x="6" y="12" width="4" height="2" opacity="0.45" />
      <rect x="2" y="2" width="2" height="2" />
      <rect x="5" y="5" width="2" height="2" />
      <rect x="8" y="8" width="2" height="2" />
      <rect x="11" y="11" width="2" height="2" />
    </PxSvg>
  );
}

export function PxMinimize({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="2" y="2" width="12" height="2" />
      <rect x="2" y="12" width="12" height="2" />
      <rect x="2" y="4" width="2" height="8" />
      <rect x="12" y="4" width="2" height="8" />
      <rect x="5" y="9" width="6" height="2" />
    </PxSvg>
  );
}

export function PxSend({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="2" y="7" width="8" height="2" />
      <rect x="8" y="3" width="2" height="2" />
      <rect x="10" y="5" width="2" height="2" />
      <rect x="12" y="7" width="2" height="2" />
      <rect x="10" y="9" width="2" height="2" />
      <rect x="8" y="11" width="2" height="2" />
    </PxSvg>
  );
}

export function PxMusic({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="6" y="2" width="7" height="2" />
      <rect x="6" y="4" width="2" height="8" />
      <rect x="11" y="4" width="2" height="7" />
      <rect x="3" y="10" width="4" height="3" />
      <rect x="9" y="9" width="4" height="3" />
    </PxSvg>
  );
}

export function PxCursor({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="3" y="2" width="2" height="11" />
      <rect x="5" y="4" width="2" height="7" />
      <rect x="7" y="6" width="2" height="5" />
      <rect x="9" y="8" width="2" height="3" />
      <rect x="11" y="9" width="2" height="2" />
      <rect x="7" y="11" width="2" height="3" />
    </PxSvg>
  );
}

export function PxPower({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="7" y="1" width="2" height="7" />
      <rect x="3" y="4" width="2" height="2" />
      <rect x="11" y="4" width="2" height="2" />
      <rect x="2" y="6" width="2" height="5" />
      <rect x="12" y="6" width="2" height="5" />
      <rect x="3" y="11" width="2" height="2" />
      <rect x="11" y="11" width="2" height="2" />
      <rect x="5" y="13" width="6" height="2" />
    </PxSvg>
  );
}

export function PxDoor({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="3" y="2" width="8" height="12" />
      <rect x="5" y="4" width="4" height="8" fill="#fff4d8" />
      <rect x="8" y="8" width="1" height="1" />
      <rect x="11" y="7" width="3" height="2" />
      <rect x="12" y="5" width="2" height="2" />
      <rect x="12" y="9" width="2" height="2" />
    </PxSvg>
  );
}

export function PxLogin({ className }: IconProps) {
  return (
    <PxSvg className={className}>
      <rect x="2" y="7" width="6" height="2" />
      <rect x="6" y="5" width="2" height="2" />
      <rect x="6" y="9" width="2" height="2" />
      <rect x="8" y="7" width="2" height="2" />
      <rect x="10" y="2" width="4" height="2" />
      <rect x="12" y="4" width="2" height="8" />
      <rect x="10" y="12" width="4" height="2" />
    </PxSvg>
  );
}
