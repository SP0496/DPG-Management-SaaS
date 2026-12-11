declare module 'lucide-react-native/icons/*' {
  import type { ComponentType } from 'react';
  import type { SvgProps } from 'react-native-svg';

  type IconProps = SvgProps & { size?: string | number; absoluteStrokeWidth?: boolean };

  const Icon: ComponentType<IconProps>;
  export default Icon;
}
