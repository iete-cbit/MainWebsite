import { useEffect, useRef, useState } from 'react';
import { api } from '../../utils/api';

export const post = (action, body = {}, signal) => api(`/api/interview?action=${action}`, { method: 'POST', body, signal });

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * Keeps asking the server and gives its newest answer. `ask(seen, signal)` only comes back once
 * something changed, or after 20 seconds, so a change shows within a moment. It starts again when one of
 * `parts` changes. → { view, problem }; the last view stays while the connection is down.
 */
export function useLive(ask, parts, on = true) {
  const [view, setView] = useState(null);
  const [problem, setProblem] = useState(null);
  const asking = useRef(ask);
  asking.current = ask;
  useEffect(() => {
    if (!on) return undefined;
    const stop = new AbortController();
    (async () => {
      let seen = '';
      while (!stop.signal.aborted) {
        try {
          const next = await asking.current(seen, stop.signal);
          if (stop.signal.aborted) return;
          setProblem(null);
          if (next.same) await pause(200);
          else {
            seen = next.mark;
            setView(next);
          }
        } catch (err) {
          if (stop.signal.aborted) return;
          setProblem(err);
          // Not allowed any more is not going to change in a moment
          await pause([401, 403, 404].includes(err.status) ? 15000 : 2500);
        }
      }
    })();
    return () => stop.abort();
  }, [...parts, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return { view, problem };
}

/** The interview room as a panel member may see it. `inside` tells the server that they are in it. */
export const useRoom = (on, inside) => useLive((seen, signal) => api(`/api/interview?action=room&seen=${seen}${inside ? '&inside=1' : ''}`, { signal }), [inside], on);

/** The call does not take the password this page has. The server then makes a new one for everybody. */
export const passwordRefused = (who = {}) => post('refused', who).catch(() => {});

/** Tells the server who this person is in the call. Without that the interview cannot start, so it tries again. */
export async function report(action, body) {
  for (let i = 0; i < 20; i += 1) {
    try {
      await post(action, body);
      return;
    } catch (err) {
      if (err.status >= 400 && err.status < 500) return;
      await pause(2000);
    }
  }
}
