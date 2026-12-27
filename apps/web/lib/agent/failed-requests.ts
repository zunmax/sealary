/** How many requests may fail before the user was asked, while names and amounts are hidden. */
const MAX_FAILED = 5;
const TOO_MANY =
  "Too many requests failed while the user hides names and amounts from you, so this one was not checked and nothing was done. The user can do it on the page, or turn on Show names and amounts on the AI agents page.";

/** Counts the requests that failed before the user was asked. Such an error can tell an agent what the user hides from it,
such as that the balance is lower than an amount, so without this it could find everything out by asking again and again. */
export class FailedRequests {
  private count = 0;

  /** Checks a request with `check`, unless too many failed since the user last approved one. */
  async limit<T>(canSeeDetails: boolean, check: () => Promise<T>): Promise<T> {
    if (canSeeDetails) {
      this.count = 0;
      return check();
    }
    if (this.count >= MAX_FAILED) throw new Error(TOO_MANY);
    try {
      return await check();
    } catch (e) {
      this.count++;
      throw e;
    }
  }

  /** Starts again, because the user approved a request. */
  reset(): void {
    this.count = 0;
  }
}
