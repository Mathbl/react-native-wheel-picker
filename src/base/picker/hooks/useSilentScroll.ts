import {type RefObject, useRef} from 'react';
import {useStableCallback} from '@rozhkov/react-useful-hooks';
import type {ListMethods} from '../../types';

type SilentScrollState = 'idle' | 'pending' | 'active';

/**
 * Scrolls the list without animation and hides the scroll session that it causes.
 *
 * The infinite mode uses it to move the wheel to the central copy of the data.
 * The list reports this jump as a usual scroll session (scroll start and scroll end).
 * The picker must not send this session to the other handlers, because
 * a PickerControl would then think that the picker is spinning.
 */
const useSilentScroll = (listRef: RefObject<ListMethods | null>) => {
  const stateRef = useRef<SilentScrollState>('idle');

  /**
   * Returns `true` if the list received the scroll command.
   */
  const scrollToIndexSilently = useStableCallback((index: number) => {
    if (listRef.current == null) {
      return false;
    }
    stateRef.current = 'pending';
    listRef.current.scrollToIndex({index, animated: false});
    return true;
  });

  /**
   * Returns `true` if the scroll session is silent and the caller must ignore it.
   */
  const onScrollStart = useStableCallback(() => {
    if (stateRef.current === 'pending') {
      stateRef.current = 'active';
      return true;
    }
    return false;
  });

  /**
   * Returns `true` if the scroll session is silent and the caller must ignore it.
   */
  const onScrollEnd = useStableCallback(() => {
    const wasActive = stateRef.current === 'active';
    // If the state is still 'pending', the list merged the jump into the current
    // session. The next session is not silent.
    stateRef.current = 'idle';
    return wasActive;
  });

  /**
   * The user can touch the wheel during a silent session. The list then merges
   * the user scroll into the silent session. Returns `true` if the caller must
   * send the scroll start now, so that the scroll end of this session is not lost.
   */
  const onTouchStart = useStableCallback(() => {
    const wasActive = stateRef.current === 'active';
    stateRef.current = 'idle';
    return wasActive;
  });

  return {scrollToIndexSilently, onScrollStart, onScrollEnd, onTouchStart};
};

export default useSilentScroll;
