import React from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PALETTE } from '../../theme/colors';
import { AppCard } from '../../components/AppCard';

interface Props {
  label: string;
  value: string;
  caption: string;
  iconName: keyof typeof Ionicons.glyphMap;
  layout?: 'paired' | 'stacked';
  accent?: boolean;
  onPress?: () => void;
}

export function needsFullStatWidth(value: string, width: number, fontScale: number) {
  const fontSize = width < 360 ? 18 : 22;
  const available = (width - 44) / 2 - 34;
  return width / fontScale < 310 || value.length * fontSize * 0.63 * fontScale > available;
}

export function StatCard({label, value, caption, iconName, accent, layout, onPress}: Props) {
  const { width, fontScale } = useWindowDimensions();
  const fontSize = width < 360 ? 18 : 22;
  const wide = needsFullStatWidth(value, width, fontScale);
  const size = layout === 'stacked' ? {} : layout === 'paired'
    ? {flex: 1, minWidth: 0}
    : {flex: 1, minWidth: wide ? '100%' as const : '46%' as const};
  const tight = width < 350 && layout === 'paired';
  const positive = iconName === 'wallet' || iconName === 'wallet-outline';
  return (
    <AppCard onPress={onPress} style={{ ...size, gap: tight ? 6 : 8, justifyContent: layout ? 'flex-start' : 'space-between', padding: tight ? 12 : 16, backgroundColor:'#FFFFFF' }}>
      <View style={{flexDirection:'row', alignItems:'center', gap:4}}>
        <Text style={{flex:1, fontFamily:'InterMedium', color:PALETTE.secondaryText, fontSize: tight ? 11 : 12, lineHeight: tight ? 15 : 16}}>{label}</Text>
        <View style={{backgroundColor:accent ? '#FEE2E2' : positive ? '#D1FAE5' : '#F5F4FF', borderRadius:8, padding: tight ? 5 : 7}}>
          <Ionicons name={iconName} size={tight ? 16 : 18} color={accent ? PALETTE.error : positive ? '#002113' : PALETTE.brand} />
        </View>
      </View>
      <View style={{gap:4}}>
        <Text style={{fontVariant:['tabular-nums'],fontFamily:'InterBold', color:'#111827', fontSize, lineHeight:28, letterSpacing:-0.2}}>{value}</Text>
        <Text style={{fontFamily:'Inter', fontSize:13, lineHeight:18, color:accent ? '#DC2626' : '#6B7280'}}>{caption}</Text>
      </View>
    </AppCard>
  );
}
