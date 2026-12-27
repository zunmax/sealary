/** A wallet in a `WalletPicker`; one that is not installed links to `installUrl`, where it can be. */
export type PickerWallet = { id: string; name: string; icon: string; installUrl?: string };
