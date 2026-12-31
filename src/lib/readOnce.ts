export function readOnce<Result>(read: () => Promise<Result>): () => Promise<Result> {
  let result: Promise<Result> | null = null;
  return () => {
    result ??= read().catch((failure) => {
      result = null;
      throw failure;
    });
    return result;
  };
}
