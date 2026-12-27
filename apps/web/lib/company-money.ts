import { privateUsdc, publicBalances, type Balance } from "./balances";
import type { ReadySession } from "./stellar/session";

/** What a company holds, each named by its token and by who has it: the company's account or the connected wallet. Public
money in the account is listed only when there is some. */
export function companyMoney(session: ReadySession): [Balance, ...Balance[]] {
  const { account, connected } = publicBalances(session, "employer");
  const wallet = session.wallet?.name ?? "your wallet";
  const inAccount = (balance: Balance): Balance => ({
    ...balance,
    name: `${balance.token}, company`,
    place: "Company",
  });
  return [
    inAccount(privateUsdc(session)),
    ...connected.map((balance) => ({
      ...balance,
      name: `${balance.token}, ${wallet}`,
      place: wallet,
    })),
    ...account
      .filter(({ available }) => available !== null && available > 0n)
      .map((balance) => inAccount(balance)),
  ];
}
