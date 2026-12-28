import { boundedMap } from '../src/utils/boundedMap';

it('fills free slots while a page is delayed and preserves order', async () => {
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  const seen: number[] = [];
  const result = boundedMap([1, 2, 3], 2, async page => {
    seen.push(page);
    if (page === 1) await first;
    return page;
  });
  expect(seen).toEqual([1, 2]);
  await Promise.resolve();
  expect(seen).toEqual([1, 2, 3]);
  release();
  await expect(result).resolves.toEqual([1, 2, 3]);
});

it('propagates catalogue failure without scheduling the remaining pages', async () => {
  const run = jest.fn().mockRejectedValue(new Error('offline'));
  await expect(boundedMap([1, 2], 1, run)).rejects.toThrow('offline');
  expect(run).toHaveBeenCalledTimes(1);
});
