let running = 0;

/** Browsers show their own words here and ignore any text the page gives. */
const askFirst = (event: BeforeUnloadEvent) => event.preventDefault();

/** Until `work` settles, the browser asks before this tab is closed or reloaded. Moving between Sealary's own pages does
not ask, because the work goes on there. */
export async function warnOnLeave<T>(work: Promise<T>): Promise<T> {
  if (++running === 1) window.addEventListener("beforeunload", askFirst);
  try {
    return await work;
  } finally {
    if (--running === 0) window.removeEventListener("beforeunload", askFirst);
  }
}
