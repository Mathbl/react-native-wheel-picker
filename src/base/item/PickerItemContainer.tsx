import React, {memo, type RefObject, useMemo} from 'react';
import {
  type TextStyle,
  type StyleProp,
  Animated,
  TouchableWithoutFeedback,
} from 'react-native';
import {useScrollContentOffset} from '../contexts/ScrollContentOffsetContext';
import {usePickerItemHeight} from '../contexts/PickerItemHeightContext';
import {useInfiniteScroll} from '../contexts/InfiniteScrollContext';
import type {ListMethods, RenderItem} from '../types';
import type {Faces} from './faces';

type PickerItemContainerProps = {
  listRef: RefObject<ListMethods | null>;
  item: any;
  index: number;
  faces: ReadonlyArray<Faces>;
  renderItem: RenderItem<any>;
  itemTextStyle: StyleProp<TextStyle> | undefined;
  enableScrollByTapOnItem: boolean | undefined;
  readOnly: boolean | undefined;
};

const PickerItemContainer = ({
  listRef,
  index,
  item,
  faces,
  renderItem,
  itemTextStyle,
  enableScrollByTapOnItem,
  readOnly,
}: PickerItemContainerProps) => {
  const scrollOffset = useScrollContentOffset();
  const infiniteScroll = useInfiniteScroll();
  const height = usePickerItemHeight();

  const {opacity, rotateX, translateY} = useMemo(() => {
    let offset: Animated.Value | Animated.AnimatedInterpolation<number> =
      scrollOffset;
    let centers = [height * index];
    if (infiniteScroll != null) {
      // Animate from the offset modulo the period. The item is visible near its
      // position in the period, and also one period before and after it,
      // because the periodic offset goes back to 0 after each period.
      const {periodicOffset, periodLength} = infiniteScroll;
      const periodHeight = height * periodLength;
      const center = height * (index % periodLength);
      offset = periodicOffset;
      centers = [center - periodHeight, center, center + periodHeight];
    }
    const repeat = <T,>(values: T[]) => centers.flatMap(() => values);
    const inputRange = centers.flatMap((center) =>
      faces.map((f) => center + height * f.index),
    );
    return {
      opacity: offset.interpolate({
        inputRange: inputRange,
        outputRange: repeat(faces.map((x) => x.opacity)),
        extrapolate: 'clamp',
      }),
      rotateX: offset.interpolate({
        inputRange: inputRange,
        outputRange: repeat(faces.map((x) => `${x.deg}deg`)),
        extrapolate: 'extend',
      }),
      translateY: offset.interpolate({
        inputRange: inputRange,
        outputRange: repeat(faces.map((x) => x.offsetY)),
        extrapolate: 'extend',
      }),
    };
  }, [faces, height, index, infiniteScroll, scrollOffset]);

  const renderAnimatedView = () => {
    return (
      <Animated.View
        style={[
          {
            height,
            opacity,
            transform: [
              {translateY}, // first translateY, then rotateX for correct transformation.
              {rotateX},
              {perspective: 1000}, // without this line this Animation will not render on Android https://reactnative.dev/docs/animations#bear-in-mind
            ],
          },
        ]}
      >
        {renderItem({item, index, itemTextStyle})}
      </Animated.View>
    );
  };

  if (!enableScrollByTapOnItem || readOnly) {
    return renderAnimatedView();
  }

  const scrollToItem = () =>
    listRef.current?.scrollToIndex({index, animated: true});

  return (
    <TouchableWithoutFeedback onPress={scrollToItem}>
      {renderAnimatedView()}
    </TouchableWithoutFeedback>
  );
};

export default memo(PickerItemContainer);
