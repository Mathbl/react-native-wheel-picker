/**
 * Helpers for the `infinite` mode.
 *
 * In infinite mode, the list renders the data several times (copies). The wheel starts
 * in the central copy. When a scroll ends near an edge of the list, the picker jumps
 * without animation by a whole number of periods, near the central copy.
 *
 * A period is one or more copies. The items calculate their animation from the scroll
 * offset modulo the period length. Thus a jump by whole periods does not change the
 * image, even if the platform applies the new animated values one frame after the new
 * scroll offset (Android does).
 */

/**
 * The minimum number of items between the wheel and an edge of the list.
 * When a scroll ends nearer to an edge, the picker recenters the wheel.
 * This value must be larger than the distance of a strong fling. If it is too small,
 * the wheel can touch the list edge before the scroll ends.
 */
export const INFINITE_MIN_ITEMS_PER_SIDE = 100;

/**
 * A virtualized list renders only the items near the scroll offset. After a jump,
 * it needs some frames to render the new items (the wheel is empty). Thus a
 * virtualized list uses many more items on each side, so that a recenter is rare.
 */
export const INFINITE_VIRTUALIZED_MIN_ITEMS_PER_SIDE = 5000;

/**
 * Returns the number of copies in one period. A period must be longer than all the
 * faces (visible items and hidden items at 90 degrees), so that an item can be visible
 * only one time in a period.
 */
export const getPeriodCopies = (dataLength: number, faceCount: number) => {
  if (dataLength === 0) {
    return 1;
  }
  return Math.ceil((faceCount + 1) / dataLength);
};

export const getRepeatCount = (
  dataLength: number,
  infinite: boolean,
  periodCopies = 1,
  minItemsPerSide = INFINITE_MIN_ITEMS_PER_SIDE,
) => {
  if (!infinite || dataLength === 0) {
    return 1;
  }
  // After a recenter, the wheel can be at half a period from the central copy.
  const copiesPerSide =
    Math.ceil(
      Math.max(minItemsPerSide, INFINITE_MIN_ITEMS_PER_SIDE) / dataLength,
    ) + Math.floor(periodCopies / 2);
  return copiesPerSide * 2 + 1;
};

const mod = (value: number, length: number) =>
  ((value % length) + length) % length;

/**
 * Returns the shift of the copies, so that the item at `listIndex` is the item
 * at `dataIndex` (`listData[listIndex] = data[(listIndex + shift) % dataLength]`).
 * When the copies change, the picker uses it to keep the value at the same offset.
 */
export const getShift = (
  listIndex: number,
  dataIndex: number,
  dataLength: number,
) => (dataLength === 0 ? 0 : mod(dataIndex - listIndex, dataLength));

export type ListIndexes = {
  /** The number of copies of the data in the list. It is 1 when infinite mode is off. */
  repeatCount: number;
  dataLength: number;
  listLength: number;
  /** See `getShift`. It is 0 when infinite mode is off. */
  shift: number;
  /** The number of items in one period (a multiple of the data length). */
  periodLength: number;
  /** Converts an index in the list to an index in the data. */
  toDataIndex: (listIndex: number) => number;
  /** Converts an index in the data to the index of the same item in the central copy. */
  toCenteredListIndex: (dataIndex: number) => number;
  /**
   * If the item is near an edge of the list, returns the index of the same item that is
   * a whole number of periods away and nearest to the central copy. Else returns the
   * same index. Use it to recenter the wheel without a visible change.
   */
  toRecenteredListIndex: (listIndex: number) => number;
  /**
   * Converts an index in the data to the index of the same item that is nearest
   * to `fromListIndex`. Use it to scroll by the shortest path.
   */
  toNearestListIndex: (dataIndex: number, fromListIndex: number) => number;
};

export const createListIndexes = (
  dataLength: number,
  repeatCount: number,
  periodCopies = 1,
  shift = 0,
): ListIndexes => {
  const listLength = dataLength * repeatCount;

  if (repeatCount === 1) {
    return {
      repeatCount,
      dataLength,
      listLength,
      shift: 0,
      periodLength: dataLength,
      toDataIndex: (listIndex) => listIndex,
      toCenteredListIndex: (dataIndex) => dataIndex,
      toRecenteredListIndex: (listIndex) => listIndex,
      toNearestListIndex: (dataIndex) => dataIndex,
    };
  }

  const periodLength = dataLength * periodCopies;
  const centralCopyStart = Math.floor(repeatCount / 2) * dataLength;
  const toDataIndex = (listIndex: number) => mod(listIndex + shift, dataLength);
  const toCenteredListIndex = (dataIndex: number) =>
    centralCopyStart + mod(dataIndex - shift - centralCopyStart, dataLength);

  return {
    repeatCount,
    dataLength,
    listLength,
    shift,
    periodLength,
    toDataIndex,
    toCenteredListIndex,
    toRecenteredListIndex: (listIndex) => {
      const edgeDistance = Math.min(listIndex, listLength - 1 - listIndex);
      if (edgeDistance >= INFINITE_MIN_ITEMS_PER_SIDE) {
        return listIndex;
      }
      const centeredListIndex = toCenteredListIndex(toDataIndex(listIndex));
      const periods = Math.round(
        (listIndex - centeredListIndex) / periodLength,
      );
      return listIndex - periods * periodLength;
    },
    toNearestListIndex: (dataIndex, fromListIndex) => {
      const sameCopy = fromListIndex - toDataIndex(fromListIndex) + dataIndex;
      let nearest = -1;
      for (const candidate of [
        sameCopy,
        sameCopy - dataLength,
        sameCopy + dataLength,
      ]) {
        if (
          candidate >= 0 &&
          candidate < listLength &&
          (nearest === -1 ||
            Math.abs(candidate - fromListIndex) <
              Math.abs(nearest - fromListIndex))
        ) {
          nearest = candidate;
        }
      }
      return nearest;
    },
  };
};

export const repeatData = <T>(
  data: ReadonlyArray<T>,
  repeatCount: number,
  shift = 0,
): ReadonlyArray<T> => {
  if (repeatCount === 1) {
    return data;
  }
  return Array.from(
    {length: data.length * repeatCount},
    (_, index) => data[mod(index + shift, data.length)]!,
  );
};
