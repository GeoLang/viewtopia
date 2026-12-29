import { useEffect, useState } from 'react';
import { listPropertyKeys, listPropertyValues, type PropertyValue } from './quantities';

export const CLASS_KEY = '@classFullName';
const COMMON_KEYS = [
  { value: CLASS_KEY, label: 'Class' },
  { value: '@storey', label: 'Storey' },
  { value: 'Type.Name', label: 'Type' },
  { value: 'Material[0].Name', label: 'Material (first layer)' },
];

function distinct<T>(lists: T[][]): T[] {
  return [...new Set(lists.flat())];
}

export function usePropertyKeyOptions(assetIds: string[], onError: (failure: unknown) => void) {
  const [otherKeys, setOtherKeys] = useState<string[]>([]);
  const joinedIds = assetIds.join(' ');

  useEffect(() => {
    let cancelled = false;
    Promise.all(joinedIds.split(' ').map(listPropertyKeys))
      .then((keysByModel) => {
        if (!cancelled) setOtherKeys(distinct(keysByModel).filter((key) => !COMMON_KEYS.some(({ value }) => value === key)));
      })
      .catch(onError);
    return () => {
      cancelled = true;
    };
  }, [joinedIds, onError]);

  return [...COMMON_KEYS, ...otherKeys];
}

export function usePropertyValues(
  assetIds: string[],
  propertyKey: string,
  onError: (failure: unknown) => void,
): PropertyValue[] {
  const [knownValues, setKnownValues] = useState<PropertyValue[]>([]);
  const joinedIds = assetIds.join(' ');

  useEffect(() => {
    let cancelled = false;
    setKnownValues([]);
    Promise.all(joinedIds.split(' ').map((assetId) => listPropertyValues(assetId, propertyKey)))
      .then((valuesByModel) => {
        if (!cancelled) setKnownValues(distinct(valuesByModel));
      })
      .catch(onError);
    return () => {
      cancelled = true;
    };
  }, [joinedIds, propertyKey, onError]);

  return knownValues;
}

export function valueOptionsOf(values: PropertyValue[]): { value: string; label: string }[] {
  const texts = [...new Set(values.map((value) => JSON.stringify(value)))];
  return texts.map((text) => ({ value: text, label: String(JSON.parse(text)) }));
}
