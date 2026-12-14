// Mock react-native-gesture-handler for tests
// This prevents "unmounted component" errors with Drawer navigator

const React = require('react');
const { View, Text } = require('react-native');

module.exports = {
  GestureHandlerRootView: ({ children }) =>
    React.createElement(View, { testID: 'gesture-handler-root' }, children),

  PanGestureHandler: ({ children }) =>
    React.createElement(View, null, children),

  TapGestureHandler: ({ children }) =>
    React.createElement(View, null, children),

  LongPressGestureHandler: ({ children }) =>
    React.createElement(View, null, children),

  State: {
    UNDETERMINED: 0,
    FAILED: 1,
    BEGAN: 2,
    CANCELLED: 3,
    ACTIVE: 4,
    END: 5,
  },

  Directions: {
    RIGHT: 1,
    LEFT: 2,
    UP: 4,
    DOWN: 8,
  },

  TouchableOpacity: ({ children, ...props }) =>
    React.createElement(View, { ...props, testID: 'touchable-opacity' }, children),

  FlatList: ({ children, ...props }) =>
    React.createElement(View, { ...props, testID: 'flat-list' }, children),

  ScrollView: ({ children, ...props }) =>
    React.createElement(View, { ...props, testID: 'scroll-view' }, children),

  Swipeable: ({ children, renderRightActions, ...props }) =>
    React.createElement(View, { ...props, testID: 'swipeable' }, children),

  gestureHandlerRootHOC: (Component) => Component,
};