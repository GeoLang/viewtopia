export function numberText(value: number): string {
  return value.toLocaleString('en', { maximumSignificantDigits: 6 });
}
