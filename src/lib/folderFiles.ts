export const isInFolder = (file: File) => Boolean(file.webkitRelativePath);
export const filePath = (file: File) => file.webkitRelativePath || file.name;

const isFolder = (entry: FileSystemEntry): entry is FileSystemDirectoryEntry => entry.isDirectory;

async function entriesIn(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = folder.createReader();
  const entries: FileSystemEntry[] = [];
  for (;;) {
    // chromium answers at most 100 entries per call, and an empty list at the end
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (batch.length === 0) return entries;
    entries.push(...batch);
  }
}

async function filesOf(entry: FileSystemEntry): Promise<File[]> {
  if (isFolder(entry)) return (await Promise.all((await entriesIn(entry)).map(filesOf))).flat();
  const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
  // browsers leave the path empty for dropped files and fill it for a chosen folder
  Object.defineProperty(file, 'webkitRelativePath', { value: entry.fullPath.slice(1) });
  return [file];
}

export async function droppedFiles(transfer: DataTransfer): Promise<File[]> {
  // browsers empty the transfer when the drop event ends, so everything is taken from it before the first await
  const files = [...transfer.files];
  const entries = [...transfer.items].flatMap((item) => item.webkitGetAsEntry() ?? []);
  const folders = entries.filter(isFolder);
  // a dropped folder is among the files too, as a file without contents
  const folderNames = folders.map(({ name }) => name);
  const looseFiles = files.filter(({ name }) => !folderNames.includes(name));
  return [...looseFiles, ...(await Promise.all(folders.map(filesOf))).flat()];
}
