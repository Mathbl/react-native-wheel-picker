import {type MutableRefObject, useEffect, useRef} from 'react';
import type {Animated} from 'react-native';
import {useStableCallback} from '@rozhkov/react-useful-hooks';
import {getPageIndex} from '@utils/scrolling';
import type {ListIndexes} from '../infinite';

const useValueEventsEffect = <ItemT>(
  // in
  {
    valueIndex,
    data,
    listIndexes,
    activeListIndexRef,
    itemHeight,
    offsetYAv,
  }: {
    valueIndex: number;
    data: ReadonlyArray<ItemT>;
    listIndexes: ListIndexes;
    // index in the rendered list (it is different from the data index in infinite mode)
    activeListIndexRef: MutableRefObject<number>;
    itemHeight: number;
    offsetYAv: Animated.Value;
  },
  // events
  {
    onValueChanging,
    onValueChanged,
  }: {
    onValueChanging:
      | ((event: {item: ItemT; index: number}) => void)
      | undefined;
    onValueChanged: ((event: {item: ItemT; index: number}) => void) | undefined;
  },
) => {
  // index in data
  const activeIndexRef = useRef(valueIndex);
  const getListIndex = useStableCallback((offset: number) =>
    getPageIndex(offset, {
      maxIndex: listIndexes.listLength - 1,
      pageLength: itemHeight,
    }),
  );

  useEffect(() => {
    const id = offsetYAv.addListener(({value: offset}) => {
      const listIndex = getListIndex(offset);
      activeListIndexRef.current = listIndex;
      const index = listIndexes.toDataIndex(listIndex);
      const activeIndex = activeIndexRef.current;
      if (index !== activeIndex) {
        activeIndexRef.current = index;
        onValueChanging?.({item: data[index]!, index});
      }
    });
    return () => {
      offsetYAv.removeListener(id);
    };
  }, [
    activeListIndexRef,
    data,
    getListIndex,
    itemHeight,
    listIndexes,
    offsetYAv,
    onValueChanging,
  ]);

  const onStableValueChanged = useStableCallback(() => {
    const activeIndex = activeIndexRef.current;
    if (activeIndex !== valueIndex) {
      onValueChanged?.({index: activeIndex, item: data[activeIndex]!});
    }
  });

  return {onScrollEnd: onStableValueChanged, activeIndexRef};
};

export default useValueEventsEffect;
