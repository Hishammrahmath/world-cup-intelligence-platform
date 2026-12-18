// Tiny event bus so the album rail can switch the match shown on "/" without
// a full navigation (the dashboard reads ?match= only when it mounts).
export const SELECT_EVENT = "matchiq:select";
export const SHOWN_EVENT = "matchiq:shown";

export function requestMatch(matchId: number) {
  window.dispatchEvent(new CustomEvent(SELECT_EVENT, { detail: matchId }));
}

export function announceMatch(matchId: number) {
  window.dispatchEvent(new CustomEvent(SHOWN_EVENT, { detail: matchId }));
}
