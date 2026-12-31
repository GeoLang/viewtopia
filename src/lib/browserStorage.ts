import { twinPageAddress } from './twinPageAddress';

type ReadWriteStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const NOTHING_KEPT: ReadWriteStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

export const browserStorage = (): ReadWriteStorage => (twinPageAddress() === null ? localStorage : NOTHING_KEPT);
