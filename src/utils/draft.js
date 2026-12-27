/** Answers that are not sent yet, kept until this browser tab is closed. */
export function readDraft(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}

export function writeDraft(key, answers) {
  try {
    if (answers) sessionStorage.setItem(key, JSON.stringify(answers));
    else sessionStorage.removeItem(key);
  } catch {
    // private mode: answers are kept only while the page is open
  }
}
