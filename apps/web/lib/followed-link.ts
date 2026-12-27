import { hasSalaryKey } from "./salary-link";

type Reader = (link: string) => void;

/** The salary link that opened this page, kept in memory until someone who can use it has signed in. */
let waiting: string | null = null;
let reader: Reader | null = null;

/** The key must not stay in the address, where the browser would keep it in its history. */
function takeFromAddress(): void {
  const { hash, pathname, search } = window.location;
  if (!hasSalaryKey(hash)) return;
  window.history.replaceState(window.history.state, "", pathname + search);
  if (reader) reader(hash);
  else waiting = hash;
}

/** Takes a salary link out of the page's address, now and whenever one is opened in this tab later. */
export function watchSalaryLinks(): () => void {
  takeFromAddress();
  window.addEventListener("hashchange", takeFromAddress);
  return () => window.removeEventListener("hashchange", takeFromAddress);
}

/** Gives `read` the link that waits, if any, and those that are opened until the returned function is called. */
export function readFollowedLinks(read: Reader): () => void {
  reader = read;
  if (waiting !== null) read(waiting);
  waiting = null;
  return () => {
    if (reader === read) reader = null;
  };
}
