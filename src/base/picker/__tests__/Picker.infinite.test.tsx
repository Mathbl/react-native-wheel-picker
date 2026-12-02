import React, {forwardRef, useImperativeHandle} from 'react';
import renderer, {act, type ReactTestRenderer} from 'react-test-renderer';
import Picker from '../Picker';
import {INFINITE_MIN_ITEMS_PER_SIDE, getRepeatCount} from '../infinite';
import type {PickerItem, RenderList, RenderListProps} from '../../types';

const ITEM_HEIGHT = 10;
const DATA_LENGTH = 10;
const REPEAT_COUNT = getRepeatCount(DATA_LENGTH, true);
const CENTRAL_COPY_START = Math.floor(REPEAT_COUNT / 2) * DATA_LENGTH;

const createData = (length: number): PickerItem<number>[] =>
  Array.from({length}, (_, index) => ({value: index}));

let listProps: RenderListProps<PickerItem<number>>;
const scrollToIndex = jest.fn();

const FakeList = forwardRef((props: any, ref) => {
  listProps = props;
  useImperativeHandle(ref, () => ({scrollToIndex}), []);
  return null;
});
const renderList: RenderList<PickerItem<number>> = (props) => (
  <FakeList {...props} />
);

const scrollTo = (listIndex: number) => {
  act(() => {
    listProps.scrollOffset.setValue(listIndex * ITEM_HEIGHT);
  });
};
const scrollStart = () => act(() => listProps.onScrollStart?.());
const scrollEnd = () => act(() => listProps.onScrollEnd());

const renderPicker = (
  props: Partial<React.ComponentProps<typeof Picker>> = {},
) => {
  const handlers = {
    onValueChanging: jest.fn(),
    onValueChanged: jest.fn(),
    _onScrollStart: jest.fn(),
    _onScrollEnd: jest.fn(),
  };
  let currentProps = {
    data: createData(DATA_LENGTH),
    value: 0,
    infinite: true,
    itemHeight: ITEM_HEIGHT,
    renderList,
    ...handlers,
    ...props,
  };
  let root: ReactTestRenderer;
  act(() => {
    root = renderer.create(<Picker {...currentProps} />);
  });
  scrollToIndex.mockClear();

  return {
    handlers,
    update(nextProps: Partial<React.ComponentProps<typeof Picker>>) {
      currentProps = {...currentProps, ...nextProps};
      act(() => {
        root.update(<Picker {...currentProps} />);
      });
    },
    unmount() {
      act(() => root.unmount());
    },
  };
};

describe('Picker in infinite mode', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    scrollToIndex.mockClear();
  });

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  test('renders copies of data and starts in the central copy', () => {
    const picker = renderPicker({value: 3});

    expect(listProps.data).toHaveLength(DATA_LENGTH * REPEAT_COUNT);
    expect(listProps.initialIndex).toBe(CENTRAL_COPY_START + 3);

    picker.unmount();
  });

  test('creates unique keys and gives the data index to renderItem', () => {
    const keyExtractor = jest.fn((item: PickerItem<number>) => `${item.value}`);
    const renderItem = jest.fn(() => null);
    const renderItemContainer = jest.fn(
      ({item, index, itemTextStyle, renderItem: render}) =>
        render({item, index, itemTextStyle})!,
    );
    const picker = renderPicker({
      keyExtractor,
      renderItem,
      renderItemContainer,
    });

    const firstCopyKey = listProps.keyExtractor(listProps.data[2]!, 2);
    const secondCopyKey = listProps.keyExtractor(
      listProps.data[DATA_LENGTH + 2]!,
      DATA_LENGTH + 2,
    );
    expect(firstCopyKey).not.toBe(secondCopyKey);
    expect(keyExtractor).toHaveBeenLastCalledWith({value: 2}, 2);

    listProps.renderItem({
      item: listProps.data[DATA_LENGTH + 2]!,
      index: DATA_LENGTH + 2,
    });
    // the container needs the list index to animate and scroll the item
    expect(renderItemContainer).toHaveBeenCalledWith(
      expect.objectContaining({index: DATA_LENGTH + 2}),
    );
    expect(renderItem).toHaveBeenCalledWith(
      expect.objectContaining({index: 2, item: {value: 2}}),
    );

    picker.unmount();
  });

  test('sends data indexes in value events', () => {
    const picker = renderPicker({value: 0});

    scrollStart();
    // previous copy, last item
    scrollTo(CENTRAL_COPY_START - 1);
    expect(picker.handlers.onValueChanging).toHaveBeenLastCalledWith({
      index: DATA_LENGTH - 1,
      item: {value: DATA_LENGTH - 1},
    });

    scrollEnd();
    expect(picker.handlers.onValueChanged).toHaveBeenCalledWith({
      index: DATA_LENGTH - 1,
      item: {value: DATA_LENGTH - 1},
    });

    picker.unmount();
  });

  test('moves back to the central copy without animation after scroll end', () => {
    const picker = renderPicker({value: 0});

    scrollStart();
    scrollTo(CENTRAL_COPY_START - 1);
    scrollEnd();

    expect(scrollToIndex).toHaveBeenCalledWith({
      index: CENTRAL_COPY_START + DATA_LENGTH - 1,
      animated: false,
    });

    picker.unmount();
  });

  test('moves small data by whole periods', () => {
    // 3 items, 7 faces: a period is 3 copies (9 items)
    const data = createData(3);
    const picker = renderPicker({data, value: 0});
    const centralCopyStart = listProps.initialIndex;

    // far from the list edges: no move
    scrollStart();
    scrollTo(centralCopyStart - 5);
    scrollEnd();
    expect(scrollToIndex).not.toHaveBeenCalled();

    // near the list edge (less than 100 items): move by whole periods
    const listIndex = INFINITE_MIN_ITEMS_PER_SIDE - 1;
    scrollStart();
    scrollTo(listIndex);
    scrollEnd();
    const [[{index: target, animated}]] = scrollToIndex.mock.calls;
    expect(animated).toBe(false);
    expect((target - listIndex) % 9).toBe(0);
    expect(Math.abs(target - centralCopyStart)).toBeLessThanOrEqual(9 / 2 + 3);
    expect(listProps.data[target]).toEqual(listProps.data[listIndex]);

    picker.unmount();
  });

  test('does not move the wheel when the scroll ends in the central copy', () => {
    const picker = renderPicker({value: 0});

    scrollStart();
    scrollTo(CENTRAL_COPY_START + 4);
    scrollEnd();

    expect(scrollToIndex).not.toHaveBeenCalled();

    picker.unmount();
  });

  test('hides the scroll session of the jump', () => {
    const picker = renderPicker({value: 0});

    scrollStart();
    scrollTo(CENTRAL_COPY_START - 1);
    scrollEnd();
    expect(picker.handlers._onScrollStart).toHaveBeenCalledTimes(1);
    expect(picker.handlers._onScrollEnd).toHaveBeenCalledTimes(1);
    picker.handlers.onValueChanging.mockClear();
    picker.handlers.onValueChanged.mockClear();

    // the session of the jump
    scrollStart();
    scrollTo(CENTRAL_COPY_START + DATA_LENGTH - 1);
    scrollEnd();

    expect(picker.handlers._onScrollStart).toHaveBeenCalledTimes(1);
    expect(picker.handlers._onScrollEnd).toHaveBeenCalledTimes(1);
    expect(picker.handlers.onValueChanging).not.toHaveBeenCalled();
    expect(picker.handlers.onValueChanged).not.toHaveBeenCalled();

    // the next session is not silent
    scrollStart();
    scrollTo(CENTRAL_COPY_START + 2);
    scrollEnd();
    expect(picker.handlers._onScrollStart).toHaveBeenCalledTimes(2);
    expect(picker.handlers._onScrollEnd).toHaveBeenCalledTimes(2);

    picker.unmount();
  });

  test('sends the scroll start when the user touches the wheel during the jump', () => {
    const picker = renderPicker({value: 0});

    scrollStart();
    scrollTo(CENTRAL_COPY_START - 1);
    scrollEnd();

    // the session of the jump starts, then the user touches the wheel
    scrollStart();
    act(() => listProps.onTouchStart());
    expect(picker.handlers._onScrollStart).toHaveBeenCalledTimes(2);

    act(() => listProps.onTouchEnd());
    scrollTo(CENTRAL_COPY_START + 2);
    scrollEnd();
    expect(picker.handlers._onScrollEnd).toHaveBeenCalledTimes(2);
    expect(picker.handlers.onValueChanged).toHaveBeenLastCalledWith({
      index: 2,
      item: {value: 2},
    });

    picker.unmount();
  });

  test('does not move the wheel while the user touches it', () => {
    const picker = renderPicker({value: 0});

    act(() => listProps.onTouchStart());
    scrollStart();
    scrollTo(CENTRAL_COPY_START - 1);
    scrollEnd();

    expect(scrollToIndex).not.toHaveBeenCalled();

    picker.unmount();
  });

  test('syncs the value by the shortest path', () => {
    const picker = renderPicker({value: DATA_LENGTH - 1});

    picker.update({value: 0});
    act(() => {
      jest.runOnlyPendingTimers();
    });

    expect(scrollToIndex).toHaveBeenCalledWith({
      index: CENTRAL_COPY_START + DATA_LENGTH,
      animated: true,
    });

    picker.unmount();
  });

  test('keeps the value at the same offset when the data length changes', () => {
    const picker = renderPicker({value: 5});
    const activeListIndex = listProps.initialIndex;

    const nextData = createData(DATA_LENGTH - 1);
    picker.update({data: nextData});

    // the copies are shifted, so the wheel does not move
    expect(listProps.data).toHaveLength(
      nextData.length * getRepeatCount(nextData.length, true),
    );
    expect(listProps.data[activeListIndex]).toEqual({value: 5});
    expect(scrollToIndex).not.toHaveBeenCalled();

    // the keys are still unique
    const keys = new Set(
      listProps.data.map((item, index) => listProps.keyExtractor(item, index)),
    );
    expect(keys.size).toBe(listProps.data.length);

    // the value events use the new data indexes
    scrollStart();
    scrollTo(activeListIndex + 1);
    scrollEnd();
    expect(picker.handlers.onValueChanged).toHaveBeenLastCalledWith({
      index: 6,
      item: {value: 6},
    });

    picker.unmount();
  });

  test('keeps the value at the same offset when the value changes with the data', () => {
    const picker = renderPicker({value: DATA_LENGTH - 1});
    const activeListIndex = listProps.initialIndex;

    // e.g. the 31st day becomes the 30th day
    picker.update({data: createData(DATA_LENGTH - 1), value: DATA_LENGTH - 2});
    act(() => {
      jest.runOnlyPendingTimers();
    });

    expect(listProps.data[activeListIndex]).toEqual({value: DATA_LENGTH - 2});
    // the sync scroll stays at the same item
    for (const [params] of scrollToIndex.mock.calls) {
      expect(params.index).toBe(activeListIndex);
    }
    expect(picker.handlers.onValueChanged).not.toHaveBeenCalled();

    picker.unmount();
  });

  test('moves the wheel when infinite mode is toggled', () => {
    const picker = renderPicker({value: 5});

    // the list is shorter: move the wheel to the value
    picker.update({infinite: false});
    expect(listProps.data).toHaveLength(DATA_LENGTH);
    expect(scrollToIndex).toHaveBeenLastCalledWith({index: 5, animated: false});
    // the new items must receive the new offset
    expect((listProps.scrollOffset as any).__getValue()).toBe(5 * ITEM_HEIGHT);
    // the session of the jump is silent
    scrollStart();
    scrollEnd();
    expect(picker.handlers._onScrollStart).not.toHaveBeenCalled();
    expect(picker.handlers._onScrollEnd).not.toHaveBeenCalled();
    scrollToIndex.mockClear();

    // the list is longer: the offset shows the same item, the wheel does not move
    picker.update({infinite: true});
    expect(listProps.data).toHaveLength(DATA_LENGTH * REPEAT_COUNT);
    expect(listProps.data[5]).toEqual({value: 5});
    expect(scrollToIndex).not.toHaveBeenCalled();

    // the next touch moves the wheel near the central copy (not silently)
    act(() => listProps.onTouchStart());
    expect(scrollToIndex).toHaveBeenLastCalledWith({
      index: CENTRAL_COPY_START + 5,
      animated: false,
    });
    scrollStart();
    expect(picker.handlers._onScrollStart).toHaveBeenCalledTimes(1);
    act(() => listProps.onTouchEnd());
    scrollTo(CENTRAL_COPY_START + 4);
    scrollEnd();
    expect(picker.handlers._onScrollEnd).toHaveBeenCalledTimes(1);
    expect(picker.handlers.onValueChanged).toHaveBeenLastCalledWith({
      index: 4,
      item: {value: 4},
    });

    picker.unmount();
  });
});

describe('Picker without infinite mode', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    scrollToIndex.mockClear();
  });

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  test('renders data as is and does not move the wheel after scroll end', () => {
    const data = createData(DATA_LENGTH);
    const keyExtractor = jest.fn((_: unknown, index: number) => `${index}`);
    const picker = renderPicker({
      infinite: false,
      value: 3,
      data,
      keyExtractor,
    });

    expect(listProps.data).toBe(data);
    expect(listProps.keyExtractor).toBe(keyExtractor);
    expect(listProps.initialIndex).toBe(3);

    scrollStart();
    scrollTo(1);
    scrollEnd();
    expect(scrollToIndex).not.toHaveBeenCalled();
    expect(picker.handlers.onValueChanged).toHaveBeenCalledWith({
      index: 1,
      item: {value: 1},
    });

    picker.update({data: createData(DATA_LENGTH - 1)});
    expect(scrollToIndex).not.toHaveBeenCalled();

    picker.unmount();
  });
});
