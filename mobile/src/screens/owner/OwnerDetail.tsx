import React from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppScreen } from '../../components/AppScreen';
import { TYPOGRAPHY } from '../../theme/tokens';

export function OwnerDetail({title, close, footer, children, scrollable = true}: React.PropsWithChildren<{title: string; scrollable?: boolean; footer?: React.ReactNode; close: () => void}>) {
  return <Modal visible animationType="slide" onRequestClose={close}>
    <AppScreen scrollable={scrollable} edges={['top','left','right','bottom']} footer={footer} header={
      <View style={{flexDirection:'row', alignItems:'center', marginLeft:-12, gap:4}}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={close}
          style={{width:48,height:48,alignItems:'center',justifyContent:'center'}}>
          <Ionicons name="arrow-back" size={24} color="#111827"/>
        </Pressable>
        <Text style={[TYPOGRAPHY.h2,{flex:1}]}>{title}</Text>
      </View>
    }>
      {children}
    </AppScreen>
  </Modal>;
}

export function DetailRow({label, value}: {label:string; value?:string | null}) {
  return <View style={{flexDirection:'row', flexWrap:'wrap', alignItems:'center', gap:8}}>
    <Text style={[TYPOGRAPHY.body,{color:'#6B7280', flexGrow:1}]}>{label}</Text>
    <Text selectable style={[TYPOGRAPHY.bodyMedium,{maxWidth:'100%',fontVariant:['tabular-nums']}]}>{value || '—'}</Text>
  </View>;
}

export function useSubmission(onError:(message:string)=>void) {
  const pending = React.useRef(false);
  const [busy,setBusy] = React.useState(false);
  async function submit(action:()=>Promise<unknown>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try { await action(); }
    catch (error) { onError(error instanceof Error ? error.message : 'Unable to save. Please try again.'); }
    finally { pending.current = false; setBusy(false); }
  }
  return {busy,submit};
}
