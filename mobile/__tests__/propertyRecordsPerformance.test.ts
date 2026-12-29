import {renderHook, waitFor} from '@testing-library/react-native';
import {usePropertyRecords} from '../src/screens/owner/usePropertyRecords';

it('bounds snapshot concurrency and merges out-of-order pages in page order', async () => {
  const items: {id: string}[] = [];
  let active = 0;
  let peak = 0;
  const search = async ({page}: {page: number}) => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, page === 1 ? 20 : 1));
    active--;
    return {items: [{id: String(page)}], page, size: 100, totalElements: 401, totalPages: 5,
      hasNext: page < 4, hasPrevious: page > 0};
  };
  const {result} = renderHook(() => usePropertyRecords('property', items,
    {page: 0, totalPages: 5, totalElements: 401, hasNext: true}, search));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.records.map(item => item.id)).toEqual(['0', '1', '2', '3', '4']);
  expect(peak).toBe(3);
});
