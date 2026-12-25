/** Icônes au trait, grille de 24, dessinées pour l'application. */
const ICONS = {
  home: "M4 11.5 12 5l8 6.5M6 10v9h12v-9M10 19v-5h4v5",
  books: "M5 4v16M9 4v16M5 4h4M5 20h4M9 7h4v13H9M13.6 7.6l3.8-1 3.4 12.6-3.8 1z",
  journal: "M6 4h11a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6zM6 4v16M9.5 8.5H15M9.5 12H15M4 8h3M4 12h3M4 16h3",
  ranking: "M9 6h11M9 12h11M9 18h11M4 5l1.2-.8V8M4 11.2c.8-1 2.3-.6 2 .5C5.800 12.600 4 13.800 4 13.800h2.200M4 16.500h2l-1.200 1.300c1.800.1 1.500 2.200-.800 1.900",
  notebook: "M19 4c-6 0-11 4-12.500 11.500L5 20M8 14c5 1 9-2 11-10M9 11l4 .5",
  chart: "M4 20h16M7 20v-6M12 20V6M17 20v-9",
  search: "M10.500 4.500a6 6 0 1 1 0 12 6 6 0 0 1 0-12M15 15l5 5",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  heart: "M12 19.500C5 15 4 11.500 4 9.200A4.200 4.200 0 0 1 12 7a4.200 4.200 0 0 1 8 2.200c0 2.300-1 5.800-8 10.300Z",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  menu: "M5 8h14M5 12h14M5 16h9",
  back: "M14.500 5 8 12l6.500 7",
  next: "M9.500 5 16 12l-6.500 7",
  up: "M5 14.500 12 8l7 6.500",
  down: "M5 9.500 12 16l7-6.500",
  grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  edit: "M5 19l1-4L16 5l3 3L9 18zM14 7l3 3",
  trash: "M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7M10.500 11v5M13.500 11v5",
  filter: "M4 6h16M7 12h10M10 18h4",
  grid: "M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z",
  list: "M4 5h4v5H4zM11 6h9M11 9h6M4 14h4v5H4zM11 15h9M11 18h6",
  shelf: "M3 11h18M3 20h18M6 11V5h2v6M10 11V4h2v7M14.500 11l1.500-6 2 .5-1.400 5.500M6 20v-5h3v5M12 20v-6h2v6",
  leaf: "M5 19C4 10 9 5 19 5c0 10-5 15-14 14ZM5 19l8-8",
  quote: "M9.500 7C6.500 8 5 10.500 5 14v3h5v-5H7.500M18.500 7c-3 1-4.500 3.500-4.500 7v3h5v-5h-2.500",
  camera: "M4 8h4l1.500-2.500h5L16 8h4v11H4zM12 10.500a3 3 0 1 1 0 6 3 3 0 0 1 0-6",
  barcode: "M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M11 9v6M13.500 9v6M16 9v6",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01",
  download: "M12 4v11M7.500 11 12 15.500 16.500 11M5 19.500h14",
  upload: "M12 16V5M7.500 9 12 4.500 16.500 9M5 19.500h14",
  check: "M5 12.500 10 17.500 19 7",
  cloud: "M7 18a4 4 0 0 1-.5-8A5.500 5.500 0 0 1 17 9.500 4.300 4.300 0 0 1 17 18z",
  offline: "M7 18a4 4 0 0 1-.5-8M9.500 6.500A5.500 5.500 0 0 1 17 9.500a4.300 4.300 0 0 1 2.500 7.500M4 4l16 16",
  alert: "M12 4 3.500 19h17zM12 10v4M12 16.800v.01",
  clock: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16M12 8v4.500l3 1.500",
  eyeOff: "M4 12s3-5.500 8-5.500 8 5.500 8 5.500-3 5.500-8 5.500S4 12 4 12M5 19 19 5",
  pin: "M9 4h6l-1 6 3 3H7l3-3zM12 13v7",
  link: "M10 14l4-4M9 8l2-2a3.500 3.500 0 0 1 5 5l-1.500 1.500M15 16l-2 2a3.500 3.500 0 0 1-5-5l1.500-1.500",
  history: "M5 12a7.500 7.500 0 1 0 2.500-5.500L5 9M5 4.500V9h4.500M12 8.500V13l3 1.500",
  user: "M12 4.500a3.800 3.800 0 1 1 0 7.600 3.800 3.800 0 0 1 0-7.600M4.500 20c.8-4 3.600-5.500 7.500-5.500s6.700 1.500 7.500 5.500",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  film: "M4 5h16v14H4zM8 5v14M16 5v14M4 9.700h4M4 14.300h4M16 9.700h4M16 14.300h4",
  screen: "M4 5h16v11H4zM9 20h6M12 16v4",
  bookmark: "M7 4h10v16l-5-4-5 4z",
  dice: "M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01",
  eye: "M4 12s3-5.500 8-5.500 8 5.500 8 5.500-3 5.500-8 5.500S4 12 4 12M12 9.800a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400",
  calendar: "M5 6h14v14H5zM5 10h14M9 4v4M15 4v4",
  rotate: "M19 12a7 7 0 1 1-2.500-5.400L19 9M19 4.500V9h-4.500",
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, filled }: { name: IconName; size?: number; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="icon" fill={filled ? "currentColor" : "none"} stroke="currentColor"
      strokeWidth={name === "grip" || name === "more" ? 2.6 : 1.5} strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[name]} /></svg>
  );
}
