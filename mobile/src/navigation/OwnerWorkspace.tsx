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
  { label: 'Payments', Icon: Wallet, to: 'OwnerPayments' },
  { label: 'Expenses', Icon: Receipt, to: null },
  { label: 'Complaints & Maintenance', Icon: Wrench, to: 'OwnerComplaints' },
  { label: 'Staff Management', Icon: ClipboardList, to: null },
  { label: 'Reports & Analytics', Icon: ChartNoAxesCombined, to: 'Reports' },
  { label: 'Notifications', Icon: Bell, to: 'Notifications' },
  { label: 'Account Settings', Icon: CircleUserRound, to: 'OwnerProfile' },
  { label: 'Help & Support', Icon: CircleHelp, to: null },
] as const;

const propertyAddress = (property: PropertyItem) =>
  [property.addressLine1, property.addressLine2, property.city, property.state, property.postalCode].filter(Boolean).join(', ');

type WorkspaceProps = { route: Route; navigate: (name: Route) => void; children: ReactNode };
type WorkspaceData = Pick<ReturnType<typeof usePortalData>,
  'selectedProperty' | 'ownerProperties' | 'selectProperty' | 'propertyCatalogLoading' |
  'propertyCatalogError' | 'refreshAll' | 'mutating' | 'unreadNotificationsCount'>;

export function OwnerWorkspace(props: WorkspaceProps) {
  const portal = usePortalData();
  return (
    <WorkspaceView
      {...props}
      selectedProperty={portal.selectedProperty}
      ownerProperties={portal.ownerProperties}
      selectProperty={portal.selectProperty}
      propertyCatalogLoading={portal.propertyCatalogLoading}
      propertyCatalogError={portal.propertyCatalogError}
      refreshAll={portal.refreshAll}
      mutating={portal.mutating}
      unreadNotificationsCount={portal.unreadNotificationsCount}
    />
  );
}

const WorkspaceView = React.memo(function WorkspaceView({
  route, navigate, children, selectedProperty, ownerProperties, selectProperty,
  propertyCatalogLoading, propertyCatalogError, refreshAll, mutating, unreadNotificationsCount,
}: WorkspaceProps & WorkspaceData) {
  const { user, signOut } = useAuth();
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
  const initial = Array.from(name ?? '')[0]?.toLocaleUpperCase() ?? '?';

  useEffect(() => {
    if (drawerOpen) setDrawerVisible(true);
    const animation = Animated.timing(progress, {
      toValue: drawerOpen ? 1 : 0, duration: 210, useNativeDriver: true,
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

  const goTo = (name: Route) => {
    setDrawerOpen(false);
    navigate(name);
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
            <Text numberOfLines={1} style={styles.propertyTitle}>{title}</Text>
            <View pointerEvents="none"><ChevronDown size={15} color={PALETTE.primary} /></View>
          </View>
          {address ? <Text numberOfLines={1} style={styles.address}>{address}</Text> : null}
        </Pressable>
        <View style={styles.headerActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Notifications, ${unreadNotificationsCount} unread`}
            testID="owner-notifications-button" onPress={() => goTo('Notifications')} style={styles.iconButton}>
            <Bell size={21} color={PALETTE.primary} />
            {unreadNotificationsCount > 0 ? <View testID="owner-unread-badge" style={styles.badge} /> : null}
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
      <View style={styles.main}>
        <View style={styles.main} importantForAccessibility={drawerOpen ? 'no-hide-descendants' : 'auto'}>
          {children}
        </View>
        {drawerVisible ? (
          <View style={StyleSheet.absoluteFill} pointerEvents={drawerOpen ? 'auto' : 'none'} accessibilityElementsHidden={!drawerOpen}>
            <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]}>
              <Pressable accessibilityRole="button" accessibilityLabel="Dismiss navigation menu" testID="owner-menu-backdrop"
                style={StyleSheet.absoluteFill} onPress={() => setDrawerOpen(false)} />
            </Animated.View>
            <Animated.View accessibilityViewIsModal style={[styles.drawer, { width: drawerWidth, paddingBottom: insets.bottom,
              transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-drawerWidth, 0] }) }] }]}>
              <View style={styles.drawerHeader}>
                <View style={styles.flex}>
                  <Text numberOfLines={1} style={styles.drawerTitle}>{name || 'Owner'}</Text>
                  <Text numberOfLines={1} style={styles.address}>{selectedProperty?.name || user?.phone}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Close drawer" testID="owner-menu-close"
                  style={styles.iconButton} onPress={() => setDrawerOpen(false)}><X size={21} color={PALETTE.primary} /></Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.menuList}>
                {menuItems.map(({ label, Icon, to }) => (
                  <Pressable key={label} accessibilityRole="button" accessibilityState={{ disabled: !to, selected: to === (route === 'RentManagement' ? 'OwnerPayments' : route) }}
                    disabled={!to} testID={to ? `owner-menu-${to}` : undefined}
                    onPress={() => { if (to) goTo(to); }}
                    style={({ pressed }) => [styles.menuItem, (to === route || pressed) && styles.selected]}>
                    <Icon size={19} color={to ? PALETTE.primary : PALETTE.muted} />
                    <Text style={[styles.menuText, !to && styles.unavailable]}>{label}</Text>
                    {!to ? <Text style={styles.address}>Unavailable</Text> : null}
                  </Pressable>
                ))}
                <Pressable accessibilityRole="button" style={[styles.menuItem, styles.logout]}
                  onPress={() => { setDrawerOpen(false); void signOut(); }}>
                  <LogOut size={19} color={PALETTE.primary} />
                  <Text style={styles.menuText}>Logout</Text>
                </Pressable>
              </ScrollView>
            </Animated.View>
          </View>
        ) : null}
      </View>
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
  workspace: { flex: 1, backgroundColor: PALETTE.neutral },
  main: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 66, paddingHorizontal: 9, paddingVertical: 5, borderBottomWidth: 1, borderColor: PALETTE.secondary },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  propertyTrigger: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4 },
  propertyTitleRow: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%', gap: 5 },
  propertyTitle: { flexShrink: 1, fontSize: 16, fontWeight: '700', color: PALETTE.primary },
  address: { color: PALETTE.muted, fontSize: 12, lineHeight: 17 },
  avatarButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 35, height: 35, borderRadius: 18, backgroundColor: PALETTE.secondary, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  avatarPhoto: { width: '100%', height: '100%' },
  avatarLetter: { color: PALETTE.primary, fontWeight: '800', fontSize: 15 },
  badge: { position: 'absolute', width: 10, height: 10, borderRadius: 5, top: 8, right: 8, backgroundColor: PALETTE.primary, borderColor: PALETTE.neutral, borderWidth: 1.5 },
  backdrop: { backgroundColor: PALETTE.backdrop },
  drawer: { flex: 1, backgroundColor: PALETTE.neutral, borderRightWidth: 1, borderColor: PALETTE.secondary },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6, paddingVertical: 10, borderBottomWidth: 1, borderColor: PALETTE.secondary },
  drawerTitle: { color: PALETTE.primary, fontWeight: '700', fontSize: 20, letterSpacing: -0.45 },
  menuList: { padding: 9, gap: 2 },
  menuItem: { alignItems: 'center', flexDirection: 'row', gap: 11, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 11, minHeight: 46 },
  menuText: { flex: 1, fontSize: 14, fontWeight: '600', color: PALETTE.primary },
  unavailable: { color: PALETTE.muted },
  selected: { backgroundColor: PALETTE.secondary },
  logout: { marginTop: 8, borderTopWidth: 1, borderColor: PALETTE.secondary },
  sheetOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: PALETTE.backdrop },
  sheet: { maxHeight: '78%', paddingTop: 10, backgroundColor: PALETTE.neutral, borderTopLeftRadius: 23, borderTopRightRadius: 23 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 10 },
  handle: { alignSelf: 'center', width: 34, height: 4, borderRadius: 2, backgroundColor: PALETTE.secondary },
  propertyState: { gap: 10, padding: 14 },
  propertyList: { paddingHorizontal: 16, gap: 8, paddingBottom: 12 },
  propertyItem: { flexDirection: 'row', alignItems: 'center', gap: 13, borderRadius: 12, borderWidth: 1, borderColor: PALETTE.secondary, padding: 14 },
});
