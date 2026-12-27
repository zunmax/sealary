"use client";

import { useAction } from "./use-action";

/** Every action that moves money into, out of or between a person's account and their wallet. They change the same
balances, so while one runs, `isMoving` blocks the others. `rereadSalaries` runs after an employee's salaries are added. */
export function useWalletMoves(
  reread: () => Promise<unknown>,
  rereadSalaries?: () => Promise<unknown>,
) {
  const moves = {
    sending: useAction(reread),
    adding: useAction(() => Promise.all([reread(), rereadSalaries?.()])),
    unshielding: useAction(reread),
    shielding: useAction(reread),
    buying: useAction(reread),
  };
  return { ...moves, isMoving: Object.values(moves).some(({ isBusy }) => isBusy) };
}

export type WalletMoves = ReturnType<typeof useWalletMoves>;
