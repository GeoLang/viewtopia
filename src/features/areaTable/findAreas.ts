import type { AreaSource } from './areaSources';
import { areaCodeOf, type AreaTable } from './areaTable';

export interface FoundAreas {
  codeColumn: number;
  source: AreaSource;
  matchedCount: number;
  codeCount: number;
}

const LEAST_CODES = 2;
// the counts in a layer repeat, its codes rarely do
const LEAST_DISTINCT = 0.8;
const LONGEST_WAIT_SECONDS = 15;

function withinTime<Result>(work: Promise<Result>): Promise<Result> {
  const tooLate = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error(`no answer in ${LONGEST_WAIT_SECONDS} seconds`)), LONGEST_WAIT_SECONDS * 1000);
  });
  return Promise.race([work, tooLate]);
}

export const matchWeight = ({ matchedCount, codeCount }: FoundAreas) => (matchedCount * matchedCount) / codeCount;

export async function findAreas({ columns }: AreaTable, sources: AreaSource[]): Promise<{ found: FoundAreas[]; failures: string[] }> {
  const columnCodes = columns.map(({ index, isNumeric, cells }) => ({ index, isNumeric, codes: [...new Set([...cells].map(areaCodeOf))] }));
  const failures = new Set<string>();

  const inSource = async (source: AreaSource): Promise<FoundAreas[]> => {
    const candidates = columnCodes.filter(({ codes }) => {
      const alikeCount = codes.filter((code) => source.codePattern.test(code)).length;
      return alikeCount >= LEAST_CODES && alikeCount >= source.leastMatched * codes.length;
    });
    if (candidates.length === 0) return [];
    const editions = await withinTime(source.editions()).catch((failure: Error) => {
      failures.add(`${source.label}: ${failure.message}`);
      return [];
    });
    const outlined = editions.map(({ outlines }) => {
      const known = new Set(outlines.map(({ code }) => code));
      return { known, areDistinct: known.size >= LEAST_DISTINCT * outlines.length };
    });
    return candidates.flatMap(({ index, isNumeric, codes }) => {
      const usable = outlined.filter(({ areDistinct }) => areDistinct || !isNumeric);
      const matchedCount = Math.max(0, ...usable.map(({ known }) => codes.filter((code) => known.has(code)).length));
      const isEnough = matchedCount >= LEAST_CODES && matchedCount >= source.leastMatched * codes.length;
      return isEnough ? [{ codeColumn: index, source, matchedCount, codeCount: codes.length }] : [];
    });
  };

  const found = (await Promise.all(sources.map(inSource))).flat().sort((one, other) => matchWeight(other) - matchWeight(one));
  return { found, failures: [...failures] };
}
