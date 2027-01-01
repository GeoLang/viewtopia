let holds = 0;

export const isViewHeld = () => holds > 0;

export async function withHeldView<Result>(work: () => Promise<Result>): Promise<Result> {
  holds += 1;
  try {
    return await work();
  } finally {
    holds -= 1;
  }
}
