import {
  INFINITE_MIN_ITEMS_PER_SIDE,
  createListIndexes,
  getPeriodCopies,
  getRepeatCount,
  getShift,
  repeatData,
} from '../infinite';

describe('getPeriodCopies', () => {
  test('makes a period longer than the faces', () => {
    const faceCount = 7;
    for (const length of [1, 2, 3, 7, 8, 12, 100]) {
      const periodCopies = getPeriodCopies(length, faceCount);
      expect(periodCopies * length).toBeGreaterThan(faceCount);
      expect((periodCopies - 1) * length).toBeLessThanOrEqual(faceCount);
    }
  });
});

describe('getRepeatCount', () => {
  test('returns 1 when infinite mode is off', () => {
    expect(getRepeatCount(10, false)).toBe(1);
  });

  test('returns 1 when data is empty', () => {
    expect(getRepeatCount(0, true)).toBe(1);
  });

  test('returns an odd count with enough items on each side', () => {
    for (const length of [1, 2, 7, 12, 31, 60, 99, 100, 101, 1000]) {
      const periodCopies = getPeriodCopies(length, 7);
      const repeatCount = getRepeatCount(length, true, periodCopies);
      expect(repeatCount % 2).toBe(1);
      expect(repeatCount).toBeGreaterThanOrEqual(3);
      // after a recenter, the wheel is at most half a period from the central copy
      const itemsPerSide =
        ((repeatCount - 1) / 2) * length -
        Math.floor(periodCopies / 2) * length;
      expect(itemsPerSide).toBeGreaterThanOrEqual(INFINITE_MIN_ITEMS_PER_SIDE);
    }
  });
});

describe('createListIndexes', () => {
  test('uses the same indexes when infinite mode is off', () => {
    const indexes = createListIndexes(5, 1);
    expect(indexes.listLength).toBe(5);
    expect(indexes.toDataIndex(3)).toBe(3);
    expect(indexes.toCenteredListIndex(3)).toBe(3);
    expect(indexes.toNearestListIndex(3, 0)).toBe(3);
  });

  test('converts list indexes to data indexes', () => {
    const indexes = createListIndexes(5, 3);
    expect(indexes.listLength).toBe(15);
    expect(indexes.toDataIndex(0)).toBe(0);
    expect(indexes.toDataIndex(4)).toBe(4);
    expect(indexes.toDataIndex(5)).toBe(0);
    expect(indexes.toDataIndex(14)).toBe(4);
  });

  test('converts data indexes to the central copy', () => {
    const indexes = createListIndexes(5, 3);
    expect(indexes.toCenteredListIndex(0)).toBe(5);
    expect(indexes.toCenteredListIndex(4)).toBe(9);
  });

  test('finds the nearest copy of an item', () => {
    const indexes = createListIndexes(10, 3);
    // same copy
    expect(indexes.toNearestListIndex(5, 13)).toBe(15);
    // next copy: 19 -> 21 is shorter than 19 -> 11
    expect(indexes.toNearestListIndex(1, 19)).toBe(21);
    // previous copy: 11 -> 9 is shorter than 11 -> 19
    expect(indexes.toNearestListIndex(9, 11)).toBe(9);
  });

  test('recenters by whole periods', () => {
    // data of 3 items, a period of 3 copies (9 items), 7 copies
    const indexes = createListIndexes(3, 7, 3);
    expect(indexes.periodLength).toBe(9);
    // the central copy starts at 9
    expect(indexes.toRecenteredListIndex(10)).toBe(10);
    // less than half a period from the central copy: no move
    expect(indexes.toRecenteredListIndex(8)).toBe(8);
    expect(indexes.toRecenteredListIndex(14)).toBe(14);
    // more than half a period: move by one period
    expect(indexes.toRecenteredListIndex(3)).toBe(12);
    expect(indexes.toRecenteredListIndex(19)).toBe(10);
    expect(indexes.toRecenteredListIndex(20)).toBe(11);
    // move by two periods
    expect(createListIndexes(3, 11, 3).toRecenteredListIndex(0)).toBe(18);
    // the data item does not change
    for (const listIndex of [0, 3, 8, 14, 19, 20]) {
      expect(
        indexes.toDataIndex(indexes.toRecenteredListIndex(listIndex)),
      ).toBe(indexes.toDataIndex(listIndex));
    }
  });

  test('recenters only near the list edges', () => {
    // 41 copies of 10 items, the central copy starts at 200
    const indexes = createListIndexes(10, 41, 1);
    expect(indexes.toRecenteredListIndex(150)).toBe(150);
    expect(indexes.toRecenteredListIndex(INFINITE_MIN_ITEMS_PER_SIDE)).toBe(
      INFINITE_MIN_ITEMS_PER_SIDE,
    );
    expect(indexes.toRecenteredListIndex(95)).toBe(205);
    expect(indexes.toRecenteredListIndex(320)).toBe(200);
  });

  test('uses more items on each side when asked', () => {
    expect(getRepeatCount(100, true, 1, 5000)).toBe(101);
  });

  test('recenters to the central copy when a period is one copy', () => {
    const indexes = createListIndexes(10, 3, 1);
    expect(indexes.toRecenteredListIndex(9)).toBe(19);
    expect(indexes.toRecenteredListIndex(21)).toBe(11);
    expect(indexes.toRecenteredListIndex(15)).toBe(15);
  });

  test('shifts the copies', () => {
    const shift = getShift(7, 2, 5);
    const indexes = createListIndexes(5, 3, 1, shift);
    expect(indexes.toDataIndex(7)).toBe(2);
    expect(repeatData([0, 1, 2, 3, 4], 3, shift)[7]).toBe(2);
    for (let dataIndex = 0; dataIndex < 5; dataIndex++) {
      const centered = indexes.toCenteredListIndex(dataIndex);
      // the central copy is [5, 10)
      expect(centered).toBeGreaterThanOrEqual(5);
      expect(centered).toBeLessThan(10);
      expect(indexes.toDataIndex(centered)).toBe(dataIndex);
      const nearest = indexes.toNearestListIndex(dataIndex, 0);
      expect(nearest).toBeGreaterThanOrEqual(0);
      expect(indexes.toDataIndex(nearest)).toBe(dataIndex);
    }
  });

  test('does not go out of the list to find the nearest copy', () => {
    const indexes = createListIndexes(10, 3);
    expect(indexes.toNearestListIndex(9, 1)).toBe(9);
    expect(indexes.toNearestListIndex(0, 28)).toBe(20);
  });
});

describe('repeatData', () => {
  test('returns the same array when the repeat count is 1', () => {
    const data = [1, 2, 3];
    expect(repeatData(data, 1)).toBe(data);
  });

  test('repeats the data', () => {
    expect(repeatData([1, 2, 3], 3)).toEqual([1, 2, 3, 1, 2, 3, 1, 2, 3]);
  });
});
