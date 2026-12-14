const React = require('react');
const { View } = require('react-native');

/**
 * Creates a mock Lucide icon component.
 * Each icon is a forwardRef component that renders a View with a testID for testing.
 */
function createMockIcon(iconName) {
  return React.forwardRef((props, ref) =>
    React.createElement(View, {
      ...props,
      ref,
      testID: `mock-icon-${iconName}`,
      accessibilityLabel: iconName,
    })
  );
}

/**
 * List of all Lucide icons used in the application.
 * Add new icons here as they are imported in the codebase.
 */
const iconNames = [
  'Home',
  'Bed',
  'CreditCard',
  'AlertTriangle',
  'User',
  'LogOut',
  'Menu',
  // Add more icons as needed
];

const mockModule = {
  // Type export (for TypeScript)
  LucideIcon: 'LucideIcon',
};

// Add each icon as a named export
for (const name of iconNames) {
  mockModule[name] = createMockIcon(name);
}

// Support dynamic imports via Proxy for any icon not explicitly listed
const handler = {
  get(target, prop) {
    if (typeof prop === 'string' && prop in target) {
      return target[prop];
    }
    if (typeof prop === 'string') {
      return createMockIcon(prop);
    }
    return undefined;
  },
};

module.exports = new Proxy(mockModule, handler);