import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import BedDouble from 'lucide-react-native/icons/bed-double';
import Bell from 'lucide-react-native/icons/bell';
import Building2 from 'lucide-react-native/icons/building-2';
import ChartNoAxesCombined from 'lucide-react-native/icons/chart-no-axes-combined';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import CircleHelp from 'lucide-react-native/icons/circle-help';
import CircleUserRound from 'lucide-react-native/icons/circle-user-round';
import ClipboardList from 'lucide-react-native/icons/clipboard-list';
import House from 'lucide-react-native/icons/house';
import LogOut from 'lucide-react-native/icons/log-out';
import Menu from 'lucide-react-native/icons/menu';
import Receipt from 'lucide-react-native/icons/receipt';
import UsersRound from 'lucide-react-native/icons/users-round';
import Wallet from 'lucide-react-native/icons/wallet';
import Wrench from 'lucide-react-native/icons/wrench';
import X from 'lucide-react-native/icons/x';
import { LogoutPrompt } from '../screens/owner/confirmLogout';
import { AppButton } from '../components/AppButton';
import { useSubmission } from '../screens/owner/OwnerDetail';
import { useAuth } from '../context/AuthContext';
import { usePortalData } from '../context/PortalDataContext';
import { PALETTE } from '../theme/colors';
import { PropertyItem } from '../types/domain';
import type { OwnerTabParamList } from './OwnerNavigator';

type Route = keyof OwnerTabParamList;
const menuItems = [
  { label: 'Dashboard', Icon: House, to: 'OwnerDashboard' },
  { label: 'Properties', Icon: Building2, to: 'Properties' },
  { label: 'Rooms & Beds', Icon: BedDouble, to: 'RoomsBeds' },
  { label: 'Tenants', Icon: UsersRound, to: 'Residents' },
  { label: 'Leaving Tenants', Icon: LogOut, to: 'LeavingResidents' },
  { label: 'Payments', Icon: Wallet, to: 'OwnerPayments' },
  { label: 'Expenses', Icon: Receipt, to: null },
  { label: 'Complaints & Maintenance', Icon: Wrench, to: 'OwnerComplaints' },
  { label: 'Staff Management', Icon: ClipboardList, to: null },
  { label: 'Reports & Analytics', Icon: ChartNoAxesCombined, to: 'Reports' },
  { label: 'Notifications', Icon: Bell, to: 'Notifications' },
  { label: 'Account Settings', Icon: CircleUserRound, to: 'OwnerProfile' },
  { label: 'Help & Support', Icon: CircleHelp, to: null },
] as const;

const menuSections: Partial<Record<Route,string>> = {
  OwnerDashboard:'Overview',
  Properties:'Property Management',
  OwnerPayments:'Finance',
  OwnerComplaints:'Operations',
  Reports:'Insights',
  OwnerProfile:'Account & Support',
};

const propertyAddress = (property: PropertyItem) =>
  [property.addressLine1, property.addressLine2, property.city, property.state, property.postalCode].filter(Boolean).join(', ');

type WorkspaceProps = {
  route: Route;
  navigate: (name: Route, settings?: boolean) => void;
  children: ReactNode;
};

type WorkspaceData = Pick<ReturnType<typeof usePortalData>,
  'selectedProperty' | 'ownerProperties' | 'selectProperty' | 'propertyCatalogLoading' |
  'propertyCatalogError' | 'refreshAll' | 'mutating' | 'unreadNotificationsCount'>;

export function OwnerWorkspace(props: WorkspaceProps) {
  const { dashboardStats, selectedProperty, ownerProperties, selectProperty, propertyCatalogLoading,
    propertyCatalogError, refreshAll, mutating, unreadNotificationsCount } = usePortalData();
  return <WorkspaceView {...props} noticeCount={dashboardStats?.noticeGivenCount}
    selectedProperty={selectedProperty} ownerProperties={ownerProperties} selectProperty={selectProperty}
    propertyCatalogLoading={propertyCatalogLoading} propertyCatalogError={propertyCatalogError}
    refreshAll={refreshAll} mutating={mutating} unreadNotificationsCount={unreadNotificationsCount} />;
}

// Keep the drawer and property chooser stable while other screens receive data.
const WorkspaceView = React.memo(function WorkspaceView({
  route, navigate, children, noticeCount, selectedProperty, ownerProperties, selectProperty,
  propertyCatalogLoading, propertyCatalogError, refreshAll, mutating, unreadNotificationsCount,
}: WorkspaceProps & WorkspaceData & { noticeCount?: number | null }) {
  const { user, signOut } = useAuth();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const {busy, submit} = useSubmission(setLogoutError);
  const requestLogout = () => {
    setDrawerOpen(false);
    setLogoutError('');
    setLogoutOpen(true);
  };
  const cancelLogout = () => { if (!busy) setLogoutOpen(false); };
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(330, width - 42);
  const title = selectedProperty?.name || (propertyCatalogLoading ? 'Loading properties' : 'GrihaSutra');
  const address = selectedProperty ? propertyAddress(selectedProperty) : '';
  const name = user?.fullName?.trim();
  const initial = name?.split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase() || '?';

  useEffect(() => {
    if (drawerOpen) setDrawerVisible(true);
    const animation = Animated.timing(progress, {
      toValue: drawerOpen ? 1 : 0, duration: drawerOpen ? 240 : 160, useNativeDriver: true,
    });
    animation.start(({ finished }) => { if (finished && !drawerOpen) setDrawerVisible(false); });
    return () => animation.stop();
  }, [drawerOpen, progress]);

  useEffect(() => {
    if (!drawerOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setDrawerOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [drawerOpen]);

  useEffect(() => { setDrawerOpen(false); setSheetOpen(false); }, [route]);
  useEffect(() => { setPhotoFailed(false); }, [user?.profilePhotoUrl]);

  const goTo = (name: Route, settings = false) => {
    setDrawerOpen(false);
    navigate(name, settings);
  };

  return (
    <SafeAreaView style={styles.workspace} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
          accessibilityState={{ expanded: drawerOpen }} testID="owner-menu-toggle"
          style={styles.iconButton} onPress={() => setDrawerOpen((open) => !open)}>
          {drawerOpen ? <X size={23} color={PALETTE.primary} /> : <Menu size={23} color={PALETTE.primary} />}
        </Pressable>
        <Pressable accessibilityRole="button"
          accessibilityLabel={selectedProperty ? `Switch property. Current property ${title}. ${address}` : 'Open property selector'}
          accessibilityState={{ expanded: sheetOpen }}
          testID="owner-property-trigger" style={styles.propertyTrigger}
          onPress={() => { setDrawerOpen(false); setSheetOpen(true); }}>
          <View style={styles.propertyTitleRow}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.propertyTitle}>{title}</Text>
            <View pointerEvents="none"><ChevronDown size={15} color={PALETTE.primary} /></View>
          </View>
          {address ? <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.address, styles.headerAddress]}>{address}</Text> : null}
        </Pressable>
        <View style={styles.headerActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Notifications, ${unreadNotificationsCount} unread`}
            testID="owner-notifications-button" onPress={() => goTo('Notifications')} style={styles.iconButton}>
            <Bell size={21} color={PALETTE.primary} />
            {unreadNotificationsCount > 0 ? <View testID="owner-unread-badge" style={styles.badge}><Text style={styles.count}>{unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}</Text></View> : null}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Account" testID="owner-avatar"
            onPress={() => goTo('OwnerProfile')} style={styles.avatarButton}>
            <View style={styles.avatar}>
              {user?.profilePhotoUrl && !photoFailed
                ? <Image source={{ uri: user.profilePhotoUrl }} style={styles.avatarPhoto} onError={() => setPhotoFailed(true)} />
                : <Text style={styles.avatarLetter}>{initial}</Text>}
            </View>
          </Pressable>
        </View>
      </View>
      <View style={styles.main} importantForAccessibility={drawerOpen ? 'no-hide-descendants' : 'auto'}>
        <LogoutPrompt.Provider value={requestLogout}>{children}</LogoutPrompt.Provider>
      </View>
      {drawerVisible ? (
        <View style={StyleSheet.absoluteFill} pointerEvents={drawerOpen ? 'auto' : 'none'} accessibilityElementsHidden={!drawerOpen}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Dismiss navigation menu" testID="owner-menu-backdrop"
              style={StyleSheet.absoluteFill} onPress={() => setDrawerOpen(false)} />
          </Animated.View>
          <Animated.View accessibilityViewIsModal style={[styles.drawer, { width: drawerWidth, paddingTop: insets.top, paddingBottom: insets.bottom,
            transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-drawerWidth, 0] }) }] }]}>
              <View style={styles.drawerHeader}>
                <View style={[styles.avatar, { marginRight: 12 }]}>
                  {user?.profilePhotoUrl && !photoFailed
                    ? <Image source={{ uri: user.profilePhotoUrl }} style={styles.avatarPhoto} onError={() => setPhotoFailed(true)} />
                    : <Text style={styles.avatarLetter}>{initial}</Text>}
                </View>
                <View style={styles.flex}>
                  <Text numberOfLines={1} style={styles.drawerTitle}>{name || 'Owner'}</Text>
                  <Text numberOfLines={1} style={styles.address}>{user?.phone}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Close drawer" testID="owner-menu-close"
                  style={styles.iconButton} onPress={() => setDrawerOpen(false)}><X size={21} color={PALETTE.primary} /></Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.menuList}>
                {selectedProperty ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Switch property. Current property ${title}`}
                    style={styles.propertyItem}
                    onPress={() => { setDrawerOpen(false); setSheetOpen(true); }}
                  >
                    <View style={styles.flex}>
                      <Text numberOfLines={1} style={styles.propertyTitle}>{title}</Text>
                      <Text numberOfLines={1} style={styles.address}>{address}</Text>
                    </View>
                    <Text style={styles.switchLink}>Switch</Text>
                  </Pressable>
                ) : null}
                {menuItems.map(({ label, Icon, to }) => {
                  const activeRoute = route === 'RentManagement' ? 'OwnerPayments' : route;
                  const isSelected = to === activeRoute;
                  return (
                  <React.Fragment key={label}>
                  {to && menuSections[to] && <Text style={styles.groupTitle}>{menuSections[to]}</Text>}
                  <Pressable accessibilityRole="button" accessibilityState={{ disabled: !to, selected: isSelected }}
                    disabled={!to} testID={to ? `owner-menu-${to}` : undefined}
                    onPress={() => { if (to) goTo(to, to === 'OwnerProfile'); }}
                    style={({ pressed }) => [styles.menuItem, (isSelected || pressed) && styles.selected]}>
                    <Icon size={19} color={to ? (isSelected ? PALETTE.brand : PALETTE.primary) : PALETTE.muted} />
                    <Text style={[styles.menuText, isSelected && { color: PALETTE.brandDark }, !to && styles.unavailable]}>{label}</Text>
                    {to==='LeavingResidents' && !!noticeCount &&
                      <Text style={styles.unread}>{noticeCount > 99 ? '99+' : noticeCount}</Text>}
                    {to==='Notifications' && unreadNotificationsCount>0 && <Text style={styles.unread}>{unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}</Text>}
                    {!to ? <Text style={[styles.address,{maxWidth:'34%',textAlign:'right'}]}>Coming Soon</Text> : null}
                  </Pressable>
                  </React.Fragment>
                  );
                })}
                <Pressable accessibilityRole="button" style={[styles.menuItem, styles.logout]}
                  onPress={requestLogout}>
                  <LogOut size={19} color={PALETTE.error} />
                  <Text style={[styles.menuText, { color: PALETTE.error }]}>Logout</Text>
                </Pressable>
              </ScrollView>
            </Animated.View>
        </View>
      ) : null}
      {logoutOpen && (
        <Modal transparent animationType="fade" visible onRequestClose={cancelLogout}>
          <SafeAreaView style={{flex:1, backgroundColor:PALETTE.backdrop}}>
            <ScrollView contentContainerStyle={{flexGrow:1, justifyContent:'center', padding:20}}>
              <View accessibilityViewIsModal style={styles.dialog}>
                <View style={{backgroundColor:'#FEE2E2', padding:14, borderRadius:28}}>
                  <LogOut size={26} color={PALETTE.error} />
                </View>
                <Text accessibilityRole="header" style={styles.dialogTitle}>Log out of GrihaSutra Kendra?</Text>
                <Text style={styles.dialogCopy}>Your properties, tenant records, and rent data stay safely saved. You will need mobile OTP verification to sign back in.</Text>
                {!!logoutError && <Text accessibilityRole="alert" style={{color:PALETTE.error}}>{logoutError}</Text>}
                <AppButton label="Log Out" testID="owner-confirm-logout" loading={busy}
                  style={{alignSelf:'stretch', backgroundColor:PALETTE.error}} onPress={() => submit(signOut)} />
                <AppButton label="Cancel" variant="outline" disabled={busy} style={{alignSelf:'stretch'}} onPress={cancelLogout} />
              </View>
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <View style={styles.sheetOverlay}>
          <Pressable accessibilityRole="button" accessibilityLabel="Dismiss property selector"
            testID="owner-property-backdrop" style={StyleSheet.absoluteFill} onPress={() => setSheetOpen(false)} />
          <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: Math.max(12, insets.bottom) }]}>
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <Text accessibilityRole="header" style={styles.drawerTitle}>Switch property</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close property selector"
                style={styles.iconButton} onPress={() => setSheetOpen(false)}><X size={21} color={PALETTE.primary} /></Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.propertyList}>
              {propertyCatalogLoading ? (
                <View style={styles.propertyState}>
                  <ActivityIndicator color={PALETTE.primary} />
                  <Text accessibilityLiveRegion="polite" style={styles.address}>Loading properties…</Text>
                </View>
              ) : propertyCatalogError ? (
                <View style={styles.propertyState}>
                  <Text accessibilityLiveRegion="polite" style={styles.address}>{propertyCatalogError}</Text>
                  <Pressable accessibilityRole="button" onPress={() => { void refreshAll(); }} style={styles.iconButton}>
                    <Text style={styles.menuText}>Retry</Text>
                  </Pressable>
                </View>
              ) : ownerProperties.length === 0 ? (
                <View style={styles.propertyState}>
                  <Text style={styles.propertyTitle}>No properties yet</Text>
                  <Pressable accessibilityRole="button" onPress={() => { setSheetOpen(false); goTo('Properties'); }}>
                    <Text style={styles.menuText}>Manage properties</Text>
                  </Pressable>
                </View>
              ) : null}
              {ownerProperties.map((property) => {
                const selected = selectedProperty?.id === property.id;
                return (
                  <Pressable key={property.id} testID={`owner-property-${property.id}`} accessibilityRole="button"
                    accessibilityState={{ selected, disabled: mutating || propertyCatalogLoading }} disabled={mutating || propertyCatalogLoading}
                    onPress={() => { selectProperty(property.id); setSheetOpen(false); }}
                    style={({ pressed }) => [styles.propertyItem, (selected || pressed) && styles.selected]}>
                    <Building2 size={21} color={PALETTE.primary} />
                    <View style={styles.flex}>
                      <Text style={styles.propertyTitle}>{property.name}</Text>
                      <Text style={styles.address}>{propertyAddress(property)}</Text>
                    </View>
                    {selected ? <Check size={20} color={PALETTE.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
});

const styles = StyleSheet.create({
  dialog: { backgroundColor:PALETTE.neutral, padding:24, borderRadius:24, gap:16, alignSelf:'center', width:'100%', maxWidth:400, alignItems:'center' },
  dialogTitle: { color:PALETTE.primary, textAlign:'center', fontFamily:'InterBold', fontSize:20 },
  dialogCopy: { color:PALETTE.secondaryText, textAlign:'center', fontFamily:'Inter', fontSize:14, lineHeight:21 },
  workspace: { flex: 1, backgroundColor: PALETTE.neutral },
  main: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 8, paddingVertical: 4, borderBottomWidth: 1, borderColor: PALETTE.secondary },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerActions: { flexShrink: 0, flexDirection: 'row', alignItems: 'center' },
  propertyTrigger: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', alignItems: 'flex-start', paddingHorizontal: 4 },
  headerAddress: { width: '100%' },
  propertyTitleRow: { flexDirection: 'row', alignItems: 'center', width: '100%', gap: 5 },
  propertyTitle: { minWidth: 0, flexShrink: 1, fontSize: 16, fontFamily: 'InterSemiBold', color: '#111827' },
  address: { fontFamily: 'Inter', color: PALETTE.secondaryText, fontSize: 12, lineHeight: 17 },
  avatarButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 35, height: 35, borderRadius: 18, backgroundColor: "#EBEAFF", justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  avatarPhoto: { width: '100%', height: '100%' },
  avatarLetter: { color: PALETTE.primary, fontFamily: 'InterSemiBold', fontSize: 12 },
  badge: { position: 'absolute', top: 4, right: 2, borderRadius: 10, backgroundColor: '#DC2626', minWidth:20, alignItems:'center', paddingHorizontal:4 },
  count: { color:'#FFFFFF', fontFamily:'InterMedium', fontSize:12, lineHeight:20 },
  backdrop: { backgroundColor: PALETTE.backdrop },
  drawer: { flex: 1, backgroundColor: PALETTE.neutral, borderRightWidth: 1, borderColor: PALETTE.secondary },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6, paddingVertical: 10, borderBottomWidth: 1, borderColor: PALETTE.secondary },
  groupTitle: {fontFamily:'InterMedium',fontSize:12,color:'#6B7280',paddingHorizontal:12,paddingVertical:8},
  switchLink: { color: PALETTE.brand, fontFamily: 'InterSemiBold' },
  unread: {flexShrink:0,fontFamily:'InterSemiBold',fontSize:12,color:PALETTE.error,backgroundColor:PALETTE.errorTint,paddingHorizontal:8,paddingVertical:4,borderRadius:12},
  drawerTitle: { color: PALETTE.primary, fontFamily: 'InterBold', fontSize: 18, letterSpacing: -0.45 },
  menuList: { padding: 9, gap: 2 },
  menuItem: { alignItems: 'center', flexDirection: 'row', gap: 11, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 11, minHeight: 46 },
  menuText: { flex: 1, minWidth: 0, fontSize: 14, fontFamily: 'InterSemiBold', color: '#111827' },
  unavailable: { color: PALETTE.muted },
  selected: { backgroundColor: "#EBEAFF" },
  logout: { marginTop: 8, borderTopWidth: 1, borderColor: PALETTE.secondary },
  sheetOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: PALETTE.backdrop },
  sheet: { maxHeight: '78%', paddingTop: 10, backgroundColor: PALETTE.neutral, borderTopLeftRadius: 23, borderTopRightRadius: 23 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 10 },
  handle: { alignSelf: 'center', width: 34, height: 4, borderRadius: 2, backgroundColor: "#EBEAFF" },
  propertyState: { gap: 10, padding: 14 },
  propertyList: { paddingHorizontal: 16, gap: 8, paddingBottom: 12 },
  propertyItem: { flexDirection: 'row', alignItems: 'center', gap: 13, borderRadius: 12, borderWidth: 1, borderColor: PALETTE.secondary, padding: 14 },
});
