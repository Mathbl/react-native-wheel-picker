import {createContext, useContext} from 'react';
import type {Animated} from 'react-native';

/**
 * Internal context of the infinite mode. It is `null` when infinite mode is off.
 */
type ContextValue = {
  /** The scroll offset modulo the period height. */
  periodicOffset: Animated.AnimatedInterpolation<number>;
  /** The number of items in one period. */
  periodLength: number;
} | null;

export const InfiniteScrollContext = createContext<ContextValue>(null);

export const useInfiniteScroll = () => useContext(InfiniteScrollContext);
