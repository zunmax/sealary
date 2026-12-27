/** An error in Sealary's own words. An agent may read it, while the text of another error can come from a server, which could
write instructions for the agent into it. */
export class Refusal extends Error {
  override readonly name = "Refusal";
}
