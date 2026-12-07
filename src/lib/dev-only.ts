export function devOnly(value: string): string | undefined {
  return import.meta.env.DEV ? value : undefined;
}
