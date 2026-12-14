// Mock @react-navigation/drawer for tests - provides a simple stack-based navigator
// that doesn't require gesture handlers

const React = require('react');
const { View, Text } = require('react-native');

const createDrawerNavigator = () => {
  const DrawerNavigator = ({ children, initialRouteName, screenOptions, ...props }) => {
    // Render the first child's component directly
    const childrenArray = React.Children.toArray(children);
    const screenChild = childrenArray.find(
      (child) => React.isValidElement(child) && child.props?.name && child.props?.component
    );

    if (screenChild && screenChild.props?.component) {
      return React.createElement(screenChild.props.component, { ...screenChild.props, ...props });
    }

    return React.createElement(View, { testID: 'drawer-navigator' }, children);
  };

  DrawerNavigator.Screen = ({ name, component, options }) =>
    React.createElement(React.Fragment, { key: name }, component ? React.createElement(component) : null);

  return DrawerNavigator;
};

module.exports = {
  createDrawerNavigator,
  DrawerActions: {
    openDrawer: () => ({ type: 'OPEN_DRAWER' }),
    closeDrawer: () => ({ type: 'CLOSE_DRAWER' }),
    toggleDrawer: () => ({ type: 'TOGGLE_DRAWER' }),
  },
};