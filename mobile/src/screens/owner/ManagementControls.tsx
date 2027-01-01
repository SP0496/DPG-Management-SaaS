import React from 'react';
import { pgApi } from '../../api/pgApi';
import type { BookingItem } from '../../types/domain';
import { BackHandler, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { TYPOGRAPHY } from '../../theme/tokens';
import { AppInput } from '../../components/AppInput';

export function ManagementHeader({title,subtitle,back,action,onAction}: {
  title:string; subtitle?:string; back?:()=>void; action?:string; onAction?:()=>void;
}) {
  const {width,fontScale} = useWindowDimensions();
  useFocusEffect(React.useCallback(() => {
    if (!back) return;
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {back();return true;});
    return () => handler.remove();
  }, [back]));
  return <View style={{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'}}>
    {back && <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Back"
      style={{width:48,height:48,alignItems:'center',justifyContent:'center',marginLeft:-12}}>
      <Ionicons name="arrow-back" size={24} color="#111827"/>
    </Pressable>}
    <View style={{flex:1,minWidth:action && width/fontScale<225?180:125,gap:4}}>
      <Text accessibilityRole="header" style={TYPOGRAPHY.h2}>{title}</Text>
      {!!subtitle && <Text style={TYPOGRAPHY.caption}>{subtitle}</Text>}
    </View>
    {!!action && onAction && <Pressable onPress={onAction} accessibilityRole="button"
      style={{minHeight:48,paddingHorizontal:12,borderRadius:12,backgroundColor:'#635BFF',justifyContent:'center'}}>
      <Text style={{fontFamily:'InterSemiBold',fontSize:14,color:'#FFFFFF'}}>{action}</Text>
    </Pressable>}
  </View>;
}

export function SummaryRow({values}: {values:Record<string,number|string>}) {
  const {width,fontScale} = useWindowDimensions();
  const entries = Object.entries(values);
  const twoByTwo = width/fontScale<360 || (entries.length>=4 && width/fontScale<390);
  return <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>
    {entries.map(([label,value]) => <View key={label} style={{flexGrow:1,flexBasis:twoByTwo?'40%':60,
      gap:4,borderRadius:12,paddingVertical:12,paddingHorizontal:4,backgroundColor:'#F5F7FA',alignItems:'center'}}>
      <Text style={TYPOGRAPHY.caption}>{label}</Text>
      <Text style={[TYPOGRAPHY.h3,{fontVariant:['tabular-nums'],color:label==='Vacant'?'#047857':label==='Maintenance'?'#92400E':'#111827'}]}>{value}</Text>
    </View>)}
  </View>;
}

export function ManagementSearch({label,value,setValue,onSearch,testID}:{
  label:string; value:string; setValue:(value:string)=>void; onSearch:()=>void; testID?:string;
}) {
  return <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
    <View style={{flex:1,minWidth:0}}>
      <AppInput hideLabel label={label} placeholder={label} value={value} onChangeText={setValue}
        onSubmitEditing={onSearch} returnKeyType="search" testID={testID && testID+'-input'}/>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onSearch} testID={testID && testID+'-button'}
      style={{height:48,width:48,alignItems:'center',justifyContent:'center',backgroundColor:'#EBEAFF',borderRadius:12}}>
      <Ionicons name="search" size={21} color="#463ED1"/>
    </Pressable>
  </View>;
}


// The check-in tab can be paginated or filtered independently of a room or tenant.
export function useDetailStays(propertyId:string | undefined, page: BookingItem[], showDetail:boolean) {
  const [history, setHistory] = React.useState<BookingItem[]>();
  useFocusEffect(React.useCallback(() => {
    setHistory(undefined);
    if (!propertyId || !showDetail) return;
    let active = true;
    pgApi.listBookings().then(items => {
      if (active) setHistory(items.filter(item => item.propertyId === propertyId));
    }).catch(() => {
      // Keep any already loaded stays visible when the full history is unavailable.
    });
    return () => {active = false;};
  }, [propertyId, showDetail, page]));
  return history ?? page;
}
