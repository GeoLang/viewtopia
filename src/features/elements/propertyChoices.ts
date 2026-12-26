import { useEffect, useState } from 'react';
import { listPropertyKeys, listPropertyValues, type PropertyValue } from './quantities';

export const CLASS_KEY = '@classFullName';
const COMMON_KEYS = [
  { value: CLASS_KEY, label: 'Class' },
  { value: '@storey', label: 'Storey' },
  { value: 'Type.Name', label: 'Type' },
  { value: 'Material[0].Name', label: 'Material (first layer)' },
];

export function usePropertyKeyOptions(assetId: string, onError: (failure: unknown) => void) {
  const [otherKeys, setOtherKeys] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    listPropertyKeys(assetId)
      .then((keys) => {
        if (!cancelled) setOtherKeys(keys.filter((key) => !COMMON_KEYS.some(({ value }) => value === key)));
      })
      .catch(onError);
    return () => {
      cancelled = true;
    };
  }, [assetId, onError]);

  return [...COMMON_KEYS, ...otherKeys];
}

export function usePropertyValues(
  assetId: string,
  propertyKey: string,
  onError: (failure: unknown) => void,
): PropertyValue[] {
  const [knownValues, setKnownValues] = useState<PropertyValue[]>([]);

  useEffect(() => {
    let cancelled = false;
    setKnownValues([]);
    listPropertyValues(assetId, propertyKey)
      .then((values) => {
        if (!cancelled) setKnownValues(values);
      })
      .catch(onError);
    return () => {
      cancelled = true;
    };
  }, [assetId, propertyKey, onError]);

  return knownValues;
}

export function valueOptionsOf(values: PropertyValue[]): { value: string; label: string }[] {
  const texts = [...new Set(values.map((value) => JSON.stringify(value)))];
  return texts.map((text) => ({ value: text, label: String(JSON.parse(text)) }));
}
