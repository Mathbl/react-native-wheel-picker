import React, {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import type {TextStyle} from 'react-native';
import {
  type StyleProp,
  type ViewStyle,
  Animated,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import PickerItemComponent from '../item/PickerItem';
import {ScrollContentOffsetContext} from '../contexts/ScrollContentOffsetContext';
import {PickerItemHeightContext} from '../contexts/PickerItemHeightContext';
import useValueEventsEffect from './hooks/useValueEventsEffect';
import useSyncScrollEffect from './hooks/useSyncScrollEffect';
import useSilentScroll from './hooks/useSilentScroll';
import {
  createListIndexes,
  getPeriodCopies,
  getRepeatCount,
  getShift,
  repeatData,
} from './infinite';
import {InfiniteScrollContext} from '../contexts/InfiniteScrollContext';
import type {
  KeyExtractor,
  ListMethods,
  OnValueChanged,
  OnValueChanging,
  PickerItem,
  RenderItem,
  RenderItemContainer,
  RenderList,
  RenderOverlay,
  RenderPickerItem,
} from '../types';
import Overlay from '../overlay/Overlay';
import {calcPickerHeight, createFaces} from '../item/faces';
import PickerItemContainer from '../item/PickerItemContainer';
import {useBoolean} from '@utils/react';
import {useInit, useStableCallback} from '@rozhkov/react-useful-hooks';
import List from '../list/List';

export type PickerProps<ItemT extends PickerItem<any>> = {
  data: ReadonlyArray<ItemT>;
  value: ItemT['value'];
  extraValues?: unknown[];
  itemHeight?: number;
  visibleItemCount?: number;
  width?: number | 'auto' | `${number}%`;
  readOnly?: boolean;
  testID?: string;
  enableScrollByTapOnItem?: boolean;
  infinite?: boolean;

  onValueChanging?: OnValueChanging<ItemT>;
  onValueChanged?: OnValueChanged<ItemT>;

  keyExtractor?: KeyExtractor<ItemT>;
  renderItem?: RenderItem<ItemT>;
  renderItemContainer?: RenderItemContainer<ItemT>;
  renderOverlay?: RenderOverlay | null;
  renderList?: RenderList<ItemT>;

  style?: StyleProp<ViewStyle>;
  itemTextStyle?: StyleProp<TextStyle>;
  overlayItemStyle?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;

  scrollEventThrottle?: number;
  disableIntervalMomentum?: boolean;

  _enableSyncScrollAfterScrollEnd?: boolean;
  _onScrollStart?: () => void;
  _onScrollEnd?: () => void;
  /** Infinite mode: the minimum number of items on each side of the central copy. */
  _infiniteMinItemsPerSide?: number;
};

const defaultKeyExtractor: KeyExtractor<any> = (_, index) => index.toString();
const defaultRenderItem: RenderItem<PickerItem<any>> = ({
  item: {value, label},
  itemTextStyle,
}) => (
  <PickerItemComponent
    value={value}
    label={label}
    itemTextStyle={itemTextStyle}
  />
);
const defaultRenderItemContainer: RenderItemContainer<any> = ({
  key,
  ...props
}) => <PickerItemContainer key={key} {...props} />;
const defaultRenderOverlay: RenderOverlay = (props) => <Overlay {...props} />;
const defaultRenderList: RenderList<any> = (props) => {
  return <List {...props} />;
};

export const useValueIndex = (
  data: ReadonlyArray<PickerItem<any>>,
  value: any,
) => {
  return useMemo(() => {
    const index = data.findIndex((x) => x.value === value);
    return index >= 0 ? index : 0;
  }, [data, value]);
};

const Picker = <ItemT extends PickerItem<any>>({
  data,
  value,
  extraValues = [],
  width = 'auto',
  itemHeight = 48,
  visibleItemCount = 5,
  readOnly = false,
  enableScrollByTapOnItem,
  infinite = false,
  testID,

  onValueChanged,
  onValueChanging,

  keyExtractor = defaultKeyExtractor,
  renderItem = defaultRenderItem,
  renderItemContainer = defaultRenderItemContainer,
  renderOverlay = defaultRenderOverlay,
  renderList = defaultRenderList,

  style,
  itemTextStyle,
  overlayItemStyle,
  contentContainerStyle,

  _enableSyncScrollAfterScrollEnd = true,
  _onScrollStart,
  _onScrollEnd,
  _infiniteMinItemsPerSide,
  ...restProps
}: PickerProps<ItemT>) => {
  const valueIndex = useValueIndex(data, value);

  const [faces, pickerHeight] = useMemo(() => {
    const items = createFaces(itemHeight, visibleItemCount);
    const height = calcPickerHeight(items, itemHeight);
    return [items, height];
  }, [itemHeight, visibleItemCount]);

  // The index of the item at the scroll offset, in the rendered list.
  // It is set after the first render and updated by the scroll events.
  const activeListIndexRef = useRef<number | null>(null);

  // In infinite mode, the list renders several copies of data.
  // All indexes in the list (list index) must be converted to indexes in data.
  const periodCopies = infinite
    ? getPeriodCopies(data.length, faces.length)
    : 1;
  const repeatCount = getRepeatCount(
    data.length,
    infinite,
    periodCopies,
    _infiniteMinItemsPerSide,
  );
  const listIndexes = useMemo(
    () => {
      // When the copies change (e.g. the data length changes), shift them so that
      // the current scroll offset still shows the value. Thus the wheel does not move.
      // A scroll command at this time is not safe: Android can apply it before
      // the new content is mounted.
      const activeListIndex = activeListIndexRef.current;
      const shift =
        activeListIndex == null
          ? 0
          : getShift(activeListIndex, valueIndex, data.length);
      return createListIndexes(data.length, repeatCount, periodCopies, shift);
    },
    [data.length, repeatCount, periodCopies], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const listData = useMemo(
    () => repeatData(data, repeatCount, listIndexes.shift),
    [data, repeatCount, listIndexes.shift],
  );

  const initialIndex = useInit(() =>
    listIndexes.toCenteredListIndex(valueIndex),
  );
  if (activeListIndexRef.current == null) {
    activeListIndexRef.current = initialIndex;
  }
  const offsetY = useMemo(
    () =>
      new Animated.Value(
        // in infinite mode, the wheel is not always in the central copy
        (listIndexes.repeatCount === 1
          ? valueIndex
          : activeListIndexRef.current!) * itemHeight,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [readOnly], // when scrollEnabled changes, the events stop coming. Re-creating
  );
  const listRef = useRef<ListMethods>(null);
  const touching = useBoolean(false);

  // The default item container animates from the offset modulo the period,
  // so that a recenter (a jump by whole periods) does not change the image.
  const infiniteScroll = useMemo(() => {
    if (listIndexes.repeatCount === 1) {
      return null;
    }
    return {
      periodicOffset: Animated.modulo<number>(
        offsetY,
        listIndexes.periodLength * itemHeight,
      ),
      periodLength: listIndexes.periodLength,
    };
  }, [itemHeight, listIndexes, offsetY]);

  // The keys must be unique in all copies of data.
  const listKeyExtractor = useMemo<KeyExtractor<ItemT>>(() => {
    if (listIndexes.repeatCount === 1) {
      return keyExtractor;
    }
    return (item, listIndex) => {
      const dataIndex = listIndexes.toDataIndex(listIndex);
      // `listIndex - dataIndex` is the same for all items of one copy
      return `${listIndex - dataIndex}-${keyExtractor(item, dataIndex)}`;
    };
  }, [keyExtractor, listIndexes]);
  // `renderItem` always receives the index in data.
  const listRenderItem = useMemo<RenderItem<ItemT>>(() => {
    if (listIndexes.repeatCount === 1) {
      return renderItem;
    }
    return (props) =>
      renderItem({...props, index: listIndexes.toDataIndex(props.index)});
  }, [renderItem, listIndexes]);

  const renderPickerItem = useCallback<RenderPickerItem<ItemT>>(
    ({item, index, key}) =>
      renderItemContainer({
        listRef,
        key,
        item,
        index,
        faces,
        renderItem: listRenderItem,
        itemTextStyle,
        enableScrollByTapOnItem,
        readOnly,
      }),
    [
      enableScrollByTapOnItem,
      faces,
      itemTextStyle,
      readOnly,
      listRenderItem,
      renderItemContainer,
    ],
  );

  const {activeIndexRef, onScrollEnd: onScrollEndForValueEvents} =
    useValueEventsEffect(
      {
        data,
        valueIndex,
        listIndexes,
        activeListIndexRef: activeListIndexRef as MutableRefObject<number>,
        itemHeight,
        offsetYAv: offsetY,
      },
      {onValueChanging, onValueChanged},
    );
  // In infinite mode, scroll to the nearest copy of the value (the shortest path).
  const toSyncListIndex = useStableCallback((index: number) =>
    listIndexes.toNearestListIndex(index, activeListIndexRef.current!),
  );
  const {
    onScrollStart: onScrollStartForSyncScroll,
    onScrollEnd: onScrollEndForSyncScroll,
  } = useSyncScrollEffect({
    listRef,
    value,
    valueIndex,
    extraValues,
    activeIndexRef,
    touching: touching.value,
    enableSyncScrollAfterScrollEnd: _enableSyncScrollAfterScrollEnd,
    toListIndex: toSyncListIndex,
  });

  const silentScroll = useSilentScroll(listRef);
  const scrollToListIndexSilently = useStableCallback((listIndex: number) => {
    if (!silentScroll.scrollToIndexSilently(listIndex)) {
      return false;
    }
    activeListIndexRef.current = listIndex;
    return true;
  });

  // In infinite mode, move the wheel back near the central copy of data,
  // so that the user can always scroll in the two directions.
  const recenter = useStableCallback(() => {
    if (listIndexes.repeatCount === 1 || touching.value) {
      return;
    }
    const listIndex = activeListIndexRef.current!;
    const recenteredListIndex = listIndexes.toRecenteredListIndex(listIndex);
    if (listIndex !== recenteredListIndex) {
      scrollToListIndexSilently(recenteredListIndex);
    }
  });

  // After the copies change, the wheel can be far from the central copy
  // (e.g. in the first copy when infinite mode is turned on). Move it at the next
  // touch: the new content is mounted at this time, and the jump is a part of
  // the user scroll session (it is not silent, so no scroll end is lost).
  const recenterOnTouchRef = useRef(false);
  const recenterOnTouch = useStableCallback(() => {
    if (!recenterOnTouchRef.current) {
      return;
    }
    recenterOnTouchRef.current = false;
    const listIndex = activeListIndexRef.current!;
    const recenteredListIndex = listIndexes.toRecenteredListIndex(listIndex);
    if (listIndex !== recenteredListIndex && listRef.current != null) {
      activeListIndexRef.current = recenteredListIndex;
      listRef.current.scrollToIndex({
        index: recenteredListIndex,
        animated: false,
      });
    }
  });

  // When the copies change (infinite is toggled or the data length changes),
  // the shift keeps the value at the current offset. If the list is now too short
  // for the current offset, move the wheel to the value.
  const prevListIndexesRef = useRef(listIndexes);
  useEffect(() => {
    const prevListIndexes = prevListIndexesRef.current;
    prevListIndexesRef.current = listIndexes;
    if (
      prevListIndexes === listIndexes ||
      (prevListIndexes.repeatCount === 1 && listIndexes.repeatCount === 1)
    ) {
      return;
    }
    const activeListIndex = activeListIndexRef.current!;
    if (
      activeListIndex < listIndexes.listLength &&
      listIndexes.toDataIndex(activeListIndex) === valueIndex
    ) {
      activeIndexRef.current = valueIndex;
      recenterOnTouchRef.current = listIndexes.repeatCount > 1;
      // On web, the new content is in the DOM now, and a mouse wheel does not
      // send a touch, so move the wheel at once.
      if (Platform.OS === 'web') {
        recenter();
      }
      return;
    }
    // The list is shorter, so the target is in the old and the new content.
    const listIndex = listIndexes.toCenteredListIndex(valueIndex);
    if (!scrollToListIndexSilently(listIndex)) {
      return;
    }
    // The items have new keys, so they have new native animated nodes.
    // These nodes can connect after the scroll event and keep the old offset
    // (the wheel is empty until the next scroll). Set the offset to update them.
    offsetY.setValue(listIndex * itemHeight);
  }, [listIndexes]); // eslint-disable-line react-hooks/exhaustive-deps

  const emitScrollStart = useStableCallback(() => {
    onScrollStartForSyncScroll();
    _onScrollStart?.();
  });

  const onScrollStart = useStableCallback(() => {
    if (silentScroll.onScrollStart()) {
      return;
    }
    emitScrollStart();
  });

  const onScrollEnd = useStableCallback(() => {
    if (silentScroll.onScrollEnd()) {
      return;
    }
    // consistency matters
    _onScrollEnd?.();
    onScrollEndForValueEvents();
    onScrollEndForSyncScroll();
    recenterOnTouchRef.current = false;
    recenter();
  });

  const onTouchStart = useStableCallback(() => {
    touching.setTrue();
    if (silentScroll.onTouchStart()) {
      emitScrollStart();
    }
    recenterOnTouch();
  });

  // iOS can mount the picker list with a wrong initial contentOffset, and react-native-web
  // ignores the contentOffset prop, so re-apply the initial index after mount.
  // See https://github.com/quidone/react-native-wheel-picker/issues/67.
  useEffect(() => {
    if (Platform.OS === 'ios' || Platform.OS === 'web') {
      listRef.current?.scrollToIndex({index: initialIndex, animated: false});
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <ScrollContentOffsetContext.Provider value={offsetY}>
      <PickerItemHeightContext.Provider value={itemHeight}>
        <InfiniteScrollContext.Provider value={infiniteScroll}>
          <View
            testID={testID}
            style={[
              styles.root,
              style,
              {height: pickerHeight, width},
              // In infinite mode, the copies of the visible items have the same
              // animated style. They are out of the picker, so they must be clipped.
              infiniteScroll != null && styles.clip,
            ]}
          >
            {renderList({
              ...restProps,
              ref: listRef,
              data: listData,
              initialIndex,
              itemHeight,
              pickerHeight,
              visibleItemCount,
              readOnly,
              keyExtractor: listKeyExtractor,
              renderItem: renderPickerItem,
              scrollOffset: offsetY,
              onTouchStart,
              onTouchEnd: touching.setFalse,
              onTouchCancel: touching.setFalse,
              onScrollStart,
              onScrollEnd,
              contentContainerStyle,
            })}
            {renderOverlay &&
              renderOverlay({
                itemHeight,
                pickerWidth: width,
                pickerHeight,
                overlayItemStyle,
              })}
          </View>
        </InfiniteScrollContext.Provider>
      </PickerItemHeightContext.Provider>
    </ScrollContentOffsetContext.Provider>
  );
};

const styles = StyleSheet.create({
  root: {justifyContent: 'center', alignItems: 'center'},
  clip: {overflow: 'hidden'},
});

export default Picker;
