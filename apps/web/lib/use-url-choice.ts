"use client";

import { useSearchParams } from "next/navigation";

const inAddress = (option: string) => option.toLowerCase().replaceAll(" ", "-");

/** One of `options`, kept in the page's address under `name`, so a reload and a shared link show the same view. The first
option is the one to start with, and leaves the address as it is. */
export function useUrlChoice<Option extends string>(
  name: string,
  options: readonly [Option, ...Option[]],
): [Option, (option: Option) => void] {
  const asked = useSearchParams().get(name);
  const chosen = options.find((option) => inAddress(option) === asked) ?? options[0];
  const choose = (option: Option) => {
    const url = new URL(window.location.href);
    if (option === options[0]) url.searchParams.delete(name);
    else url.searchParams.set(name, inAddress(option));
    window.history.replaceState(null, "", url);
  };
  return [chosen, choose];
}
