export interface DataFile {
  // with its folder when it came out of a zip or a folder
  path: string;
  file: File;
}

export const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;
export const extensionOf = (path: string) => /\.([^./\\]+)$/.exec(path)?.[1].toLowerCase() ?? '';
export const stemOf = (path: string) => baseName(path).replace(/\.[^.]+$/, '').toLowerCase();

const folderAndStem = (path: string) => path.toLowerCase().replace(/\.[^.\\/]+$/, '');

export function filesBeside(data: DataFile, files: DataFile[]): DataFile[] {
  return files.filter(({ path }) => path !== data.path && folderAndStem(path) === folderAndStem(data.path));
}
