import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../navigation/AuthNavigator';
import { PALETTE } from '../../theme/colors';

function Mark({ size }: { size: number }) {
  return <Svg width={size} height={size} viewBox="16 12 224 232">
    <Path fillRule="evenodd" fill="#635BFF" d="M24 210V120A104 104 0 0 1 232 120V210H190V120A62 62 0 1 0 66 120V210Z" />
    <Path fillRule="evenodd" fill="#10B981" d="M84 210V132Q84 108.67 105 101L156 82V210L84 237Z" />
  </Svg>;
}

export function PortalScreen({ navigation }: NativeStackScreenProps<AuthStackParamList, 'Portal'>) {
  const [help, setHelp] = useState(false);
  return <SafeAreaView style={styles.page}>
    <ScrollView contentContainerStyle={styles.content}>
      <View>
        <View style={styles.row}>
          <Mark size={44} />
          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>GrihaSutra</Text>
            <Text style={styles.small}>PG &amp; Hostel Management System.</Text>
          </View>
          <Pressable style={styles.help} accessibilityLabel="Portal help" accessibilityRole="button"
            accessibilityState={{ expanded: help }} onPress={() => setHelp(!help)}>
            <Ionicons name={help ? 'close' : 'help-circle-outline'} color={PALETTE.muted} size={23} />
          </Pressable>
        </View>
        {help && <Text style={[styles.small, { marginTop: 16 }]}>Choose GrihaSutra Kendra if you manage a PG or hostel, or GrihaSutra Tenant if you are a resident.</Text>}
      </View>
      <View style={{ gap: 16 }}>
        <View style={{ marginBottom: 8 }}>
          <Text accessibilityRole="header" style={styles.headline}>Choose your portal</Text>
          <Text style={styles.body}>Select how you want to continue with GrihaSutra.</Text>
        </View>
        {(['OWNER', 'RESIDENT'] as const).map(portal => {
          const owner = portal === 'OWNER';
          return <Pressable key={portal} accessibilityRole="button" testID={owner ? 'owner-portal' : 'tenant-portal'}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            onPress={() => navigation.navigate('MobileLogin', { portal })}>
            <View style={styles.row}>
              <Mark size={32} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>GrihaSutra {owner ? 'Kendra' : 'Tenant'}</Text>
                <Text style={styles.small}>{owner ? 'Owner' : 'Tenant'} Portal</Text>
              </View>
              <Ionicons name="arrow-forward" color={PALETTE.brand} size={22} />
            </View>
            <Text style={styles.label}>{owner ? 'For PG owners and property managers.' : 'For people staying in a PG.'}</Text>
            <Text style={styles.small}>{owner ? 'Manage properties, rooms, tenants, rent and business operations.' : 'Manage your room, stay, rent, payments and complaints.'}</Text>
          </Pressable>;
        })}
      </View>
      <Text style={[styles.small, { textAlign: 'center' }]}>GrihaSutra · One platform for owners and tenants</Text>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PALETTE.canvas },
  content: { flexGrow: 1, gap: 36, justifyContent: 'space-between', width: '100%', alignSelf: 'center', maxWidth: 448, padding: 20, paddingVertical: 28 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  brand: { fontFamily: 'InterBold', fontSize: 21, color: PALETTE.primary },
  help: { backgroundColor: 'white', borderRadius: 22, padding: 9, borderWidth: 1, borderColor: PALETTE.secondary },
  headline: { fontFamily: 'InterBold', color: PALETTE.primary, fontSize: 25, lineHeight: 34 },
  name: { fontFamily: 'InterBold', fontSize: 18, color: PALETTE.primary },
  label: { fontFamily: 'InterSemiBold', marginTop: 10, fontSize: 14, color: PALETTE.primary },
  body: { fontFamily: 'Inter', fontSize: 15, color: PALETTE.muted, marginTop: 6, lineHeight: 22 },
  small: { fontFamily: 'Inter', fontSize: 13, color: PALETTE.muted, lineHeight: 20 },
  card: { backgroundColor: 'white', padding: 20, gap: 6, borderRadius: 16, borderWidth: 1, borderColor: PALETTE.secondary },
  pressed: { borderColor: PALETTE.brand, backgroundColor: '#EBEAFF' },
});
