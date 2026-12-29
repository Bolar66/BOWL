import type { ReactNode } from 'react';

// The app's own icons, drawn on a 24 × 24 grid with a line of the same width and the colour of the text
// around them. Emoji look different on every device, so they are used only for the hands of
// rock-paper-scissors and in the chat, where they are content and not a control.
const DRAWINGS = {
  back: <path d="M19 12H5.5M11.5 5.5 5 12l6.5 6.5" />,
  next: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  down: <path d="m5.5 9.5 6.5 6.5 6.5-6.5" />,
  check: <path d="m5 12.8 4.6 4.6L19 7.6" />,
  cross: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  erase: <path d="M9 5.5h11.5v13H9L3 12l6-6.5ZM12 9.5l5 5M17 9.5l-5 5" />,
  pause: <path d="M8.5 6v12M15.5 6v12" strokeWidth="3.2" />,
  sound: (
    <>
      <path d="M4 9.5v5h3.4L12 18.6V5.4L7.4 9.5H4Z" fill="currentColor" />
      <path d="M15.6 9.2a4 4 0 0 1 0 5.6M18.3 6.6a7.7 7.7 0 0 1 0 10.8" />
    </>
  ),
  soundOff: (
    <>
      <path d="M4 9.5v5h3.4L12 18.6V5.4L7.4 9.5H4Z" fill="currentColor" />
      <path d="m16 9.6 4.8 4.8M20.8 9.6 16 14.4" />
    </>
  ),
  friends: (
    <>
      <circle cx="9.2" cy="8.4" r="3.4" />
      <path d="M2.8 19.2c.5-3.4 3-5.2 6.4-5.2s5.9 1.8 6.4 5.2M15.6 5.2a3.4 3.4 0 0 1 0 6.4M18 14.4c1.8.8 2.9 2.4 3.2 4.8" />
    </>
  ),
  chat: (
    <>
      <path d="M6 4.8h12a2.7 2.7 0 0 1 2.7 2.7v6.2a2.7 2.7 0 0 1-2.7 2.7h-5.6L7.7 20v-3.6H6a2.7 2.7 0 0 1-2.7-2.7V7.5A2.7 2.7 0 0 1 6 4.8Z" />
      <path d="M9 9.2v.2M15 9.2v.2M9.2 12c1.7 1.4 3.9 1.4 5.6 0" />
    </>
  ),
  share: <path d="M12 14.5V4M8 7.6 12 3.6l4 4M7 11H5v9h14v-9h-2" />,
  bulb: <path d="M9.4 17.4h5.2M10.4 20.6h3.2M9.4 17.4c0-1.6-.6-2.4-1.5-3.3a6 6 0 1 1 8.2 0c-.9.9-1.5 1.7-1.5 3.3" />,
  crown: <path d="M4.4 18.2 3 7.8l5.2 3.8L12 5l3.8 6.6L21 7.8l-1.4 10.4H4.4Z" fill="currentColor" />,
  flame: <path d="M12.4 2.8c.7 3.6-4.9 5.6-5.9 9.8-.9-.5-1.4-1.3-1.5-2.4C3.7 12 3.7 13.4 3.8 14.3a8.2 8.2 0 0 0 16.4 0c.3-5.8-6-7.2-7.8-11.5Z" fill="currentColor" strokeWidth="0" />,
  heart: <path d="M12 20.4 4.5 12.9a4.9 4.9 0 0 1 0-6.9 4.9 4.9 0 0 1 6.9 0l.6.6.6-.6a4.9 4.9 0 0 1 6.9 0 4.9 4.9 0 0 1 0 6.9L12 20.4Z" fill="currentColor" strokeWidth="0" />,
  trophy: <path d="M7.2 4h9.6v5.6a4.8 4.8 0 0 1-9.6 0V4ZM7.2 5.8H3.9c0 3 1.3 4.8 3.6 5.2M16.8 5.8h3.3c0 3-1.3 4.8-3.6 5.2M12 14.4v3.2M8.2 20.2c0-1.6 1.5-2.6 3.8-2.6s3.8 1 3.8 2.6H8.2Z" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="12" cy="12" r=".6" fill="currentColor" />
    </>
  ),
  suitcase: <path d="M5.4 8h13.2A1.9 1.9 0 0 1 20.5 9.9v7.7a1.9 1.9 0 0 1-1.9 1.9H5.4a1.9 1.9 0 0 1-1.9-1.9V9.9A1.9 1.9 0 0 1 5.4 8ZM8.8 8V5.2h6.4V8M8 8v11.5M16 8v11.5" />,
  backpack: <path d="M8.6 5.6V4h6.8v1.6M6 20V10.4a6 6 0 0 1 12 0V20H6ZM9 20v-5.4h6V20M9.4 10.2h5.2" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.8 12h16.4M12 3.5c4.7 4.8 4.7 12.2 0 17M12 3.5c-4.7 4.8-4.7 12.2 0 17" />
    </>
  ),
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M8.5 8.5v.1M15.5 8.5v.1M12 12v.1M8.5 15.5v.1M15.5 15.5v.1" strokeWidth="2.6" />
    </>
  ),
  quiz: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.5 9.7a2.6 2.6 0 1 1 3.7 2.4c-.8.4-1.2.9-1.2 1.7M12 16.6v.1" />
    </>
  ),
  help: <path d="M8 8.4a4 4 0 1 1 5.9 3.5c-1.4.8-1.9 1.5-1.9 2.9M12 19v.1" strokeWidth="2.8" />,
  book: <path d="M12 6.6C10.4 5.2 7.8 4.7 4 4.8v13.4c3.8-.1 6.4.4 8 1.8 1.6-1.4 4.2-1.9 8-1.8V4.8c-3.8-.1-6.4.4-8 1.8ZM12 6.6V20" />,
  door: <path d="M6 20.5V4.8L15.5 3v18L6 20.5ZM15.5 5.2H19v15.3h-3.5M12.2 11.6v1.2M3.5 20.5H6" />,
  flag: <path d="M5.5 21V4M5.5 5c4-2.3 8.5 2.3 13 0v9c-4.5 2.3-9-2.3-13 0" />,
  pixels: <path d="M4.5 4.5h5v5h-5zM14.5 4.5h5v5h-5zM9.5 9.5h5v5h-5zM4.5 14.5h5v5h-5zM14.5 14.5h5v5h-5z" fill="currentColor" strokeWidth="0" />,
  tiles: <path d="M4 4h16v16H4V4ZM12 4v16M4 12h16" />,
  mirror: <path d="M12 3.5v17M8.5 7 3.5 17h5V7ZM15.5 7l5 10h-5V7Z" />,
  bell: <path d="M6 10a6 6 0 0 1 12 0c0 4.5 1.6 5.6 2 7H4c.4-1.4 2-2.5 2-7ZM10 20.2c1.2.9 2.8.9 4 0" />,
  chart: <path d="M4.5 20h15M7 16.5v-5M12 16.5V5M17 16.5V9" strokeWidth="2.6" />,
  theme: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17v-17Z" fill="currentColor" />
    </>
  ),
  home: <path d="M4 11.2 12 4l8 7.2V20h-5.5v-5.5h-5V20H4v-8.8Z" />,
  mail: <path d="M4 6h16v12.5H4V6ZM4.3 6.4 12 13l7.7-6.6" />,
  sleep: <path d="M5.5 11h6l-6 7.5h6M14 5h5l-5 6h5" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof DRAWINGS;

// Icons are decoration for a text or a named button, so screen readers skip them
export default function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {DRAWINGS[name]}
    </svg>
  );
}
