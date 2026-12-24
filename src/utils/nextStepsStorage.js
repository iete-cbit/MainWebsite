const STORAGE_KEY = 'cbit_iete_last_next_steps';

export function saveNextSteps(payload) {
  if (!payload) return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore private-mode storage errors
  }
}

export function loadNextSteps() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
