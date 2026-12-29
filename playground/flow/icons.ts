// The icons that scripts draw: on the flowchart page, in the gallery and in the header

import type { NodeKind } from "../../src/flow/index.ts";

export const svg = (body: string, name = ""): string => `<svg${name && ` class="${name}"`} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const KIND_ICONS: Record<NodeKind, string> = {
  start: svg('<rect x="2.5" y="7" width="19" height="10" rx="5" fill="currentColor"/>'),
  step: svg('<rect x="3" y="5.5" width="18" height="13" rx="2.6"/>'),
  choice: svg('<path d="M12 3.5 21 12l-9 8.5L3 12Z"/>'),
  store: svg('<path d="M4.5 6.5v11c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-11"/><ellipse cx="12" cy="6.5" rx="7.5" ry="3"/>'),
  end: svg('<rect x="2.8" y="7.2" width="18.4" height="9.6" rx="4.8" stroke-width="2.6"/>'),
};

export const ICONS = {
  text: svg('<path d="M5 7V5h14v2M12 5v14M9 19h6"/>'),
  remove: svg('<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5"/>'),
  service: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="3" stroke-dasharray="3.4 3"/>'),
  fit: svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  dissolve: svg('<path d="M3.5 9V7.5a3 3 0 0 1 3-3H8M12 4.5h5.5a3 3 0 0 1 3 3V12M20.5 16v.5a3 3 0 0 1-3 3H16M12 19.5H6.5a3 3 0 0 1-3-3V13M4 21 20 3"/>'),
  fold: svg('<rect x="3.5" y="9.2" width="17" height="5.6" rx="1.8"/><path d="m9 2.6 3 2.9 3-2.9M9 21.4l3-2.9 3 2.9"/>'),
  open: svg('<rect x="3.5" y="9.2" width="17" height="5.6" rx="1.8"/><path d="m9 5.5 3-2.9 3 2.9M9 18.5l3 2.9 3-2.9"/>'),
  solid: svg('<path d="M3 12h15M14 7.5l5 4.5-5 4.5"/>'),
  dashed: svg('<path d="M3 12h3M9 12h3M15 12h3M14 7.5l5 4.5-5 4.5"/>'),
  pass: svg('<circle cx="12" cy="12" r="8.5"/><path d="m8.4 12.3 2.5 2.5 4.7-5.2"/>'),
  fail: svg('<circle cx="12" cy="12" r="8.5"/><path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6"/>'),
  restore: svg('<path d="M4 5v5h5"/><path d="M4.6 10A8 8 0 1 1 4 13.5"/>'),
  rename: svg('<path d="m5 19 .9-3.8L16.4 4.7a1.8 1.8 0 0 1 2.6 0l.3.3a1.8 1.8 0 0 1 0 2.6L8.8 18.1Z"/><path d="m14.6 6.6 2.8 2.8"/>'),
  copy: svg('<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.4"/><path d="M15.5 5.2A2.4 2.4 0 0 0 13.3 4H6.4A2.4 2.4 0 0 0 4 6.4v6.9c0 1 .5 1.8 1.2 2.2"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  chevron: svg('<path d="m6 9 6 6 6-6"/>'),
};
