/** The services that `lib/stellar/config.ts` reads from the environment, for the tests and the type check. Nothing answers
at these addresses. */
process.env.NEXT_PUBLIC_RELAYER_URL = "http://relayer.invalid";
process.env.NEXT_PUBLIC_KEEPER_URL = "http://keeper.invalid";
