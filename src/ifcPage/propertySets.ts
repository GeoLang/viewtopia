// tiletopia adds these keys from the tag, type, material and storey relations of an element
const DERIVED_KEY = /^(Element|Type|Spatial|Material\[\d+\])\./;

export function isReadFromTheIfc(key: string): boolean {
  return !DERIVED_KEY.test(key);
}

export function splitPropertyKey(key: string): { setName: string; name: string } | null {
  const dot = key.indexOf('.');
  if (dot <= 0 || dot === key.length - 1 || !isReadFromTheIfc(key)) return null;
  return { setName: key.slice(0, dot), name: key.slice(dot + 1) };
}
