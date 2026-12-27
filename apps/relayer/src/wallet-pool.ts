import type { Signer } from "stellar-confidential-token-sdk";

type Request = { site: string; accept: (wallet: Signer) => void };

/** Wallets that each send one transaction at a time. */
export class WalletPool {
  /** Requests that wait for a wallet, the oldest first. */
  private readonly waiting = new Set<Request>();
  /** The site that each wallet works for. */
  private readonly inUse = new Map<Signer, string>();

  constructor(private readonly idle: Signer[]) {}

  /** The next free wallet, to be given back after use; `null` when none is free within `waitMs`. `site` tells who asks. */
  take(waitMs: number, site: string): Promise<Signer | null> {
    const wallet = this.idle.pop();
    if (wallet) {
      this.inUse.set(wallet, site);
      return Promise.resolve(wallet);
    }
    return new Promise((resolve) => {
      const request: Request = {
        site,
        accept: (next) => {
          clearTimeout(timer);
          this.waiting.delete(request);
          this.inUse.set(next, site);
          resolve(next);
        },
      };
      const timer = setTimeout(() => {
        this.waiting.delete(request);
        resolve(null);
      }, waitMs);
      this.waiting.add(request);
    });
  }

  /** The next one to get a wallet belongs to the site that uses the fewest, so nobody keeps all of them busy. */
  giveBack(wallet: Signer): void {
    this.inUse.delete(wallet);
    const used = (site: string) =>
      [...this.inUse.values()].filter((other) => other === site).length;
    let first: Request | undefined;
    for (const request of this.waiting)
      if (!first || used(request.site) < used(first.site)) first = request;
    if (first) first.accept(wallet);
    else this.idle.push(wallet);
  }
}
