export const shapes = {
  bolt: <path d="M-10 3 -1 -7 -2 -2 10 -4 0 7 2 1Z"/>,
  pulse: <path d="M-11 0H-5L-2 -6 1 6 4 0H11" fill="none" stroke="currentColor" strokeWidth="2.4"/>,
  arrows: <path d="M-10 -5H-5L0 0 -5 5H-10L-5 0Z M0 -5H5L10 0 5 5H0L5 0Z"/>,
  drop: <path d="M-10 0Q-5 -1 0 -5A6 6 0 1 1 0 5Q-5 1 -10 0Z"/>,
  wave: <path d="M-11 0Q-6 -7 0 0T11 0" stroke="currentColor" strokeWidth="3.2" fill="none"/>,
  beads: <><ellipse cx="4" cy="0" rx="6" ry="4.6"/><circle cx="-7" r="2.5" opacity=".7"/></>,
  wind: <path d="M-10 -4H2a2.4 2.4 0 1 0-2.4 -2.4M-6 0H10M-10 4H0a2.4 2.4 0 1 1-2.4 2.4" stroke="currentColor" strokeWidth="1.9" fill="none"/>,
  breeze: <path d="M-10 -4H2M-4 0H10M-8 4H-1" stroke="currentColor" strokeWidth="2.3"/>,
  bubbles: <><circle cx="-7" cy="2" r="2.2"/><circle cx="0" cy="-3" r="3"/><circle cx="7" cy="2" r="3.8" fill="none" stroke="currentColor" strokeWidth="1.8"/></>,
};

export function particleIcon(value: string) {
  const shape = value === "dash" ? <rect x="-9" y="-2.5" width="18" height="5" />
    : value === "" ? <path d="M-8 -7V1H8M3 -4L8 1 3 6" fill="none" stroke="currentColor" strokeWidth="2" />
    : Object.hasOwn(shapes, value) ? shapes[value as keyof typeof shapes] : null;
  return shape && <svg aria-hidden="true" width="26" height="20" viewBox="-13 -10 26 20"
    fill="currentColor" strokeLinecap="round" strokeLinejoin="round">{shape}</svg>;
}
