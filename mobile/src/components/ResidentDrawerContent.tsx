import React, { useCallback, useMemo } from 'react';
import {
  Alert,
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Home from 'lucide-react-native/icons/house';
import Bed from 'lucide-react-native/icons/bed';
import CreditCard from 'lucide-react-native/icons/credit-card';
import AlertTriangle from 'lucide-react-native/icons/triangle-alert';
import User from 'lucide-react-native/icons/user';
import LogOut from 'lucide-react-native/icons/log-out';
import Menu from 'lucide-react-native/icons/menu';
import { StatusBar } from 'expo-status-bar';
import {
  DrawerContentComponentProps,
  DrawerNavigationProp,
  useDrawerStatus,
} from '@react-navigation/drawer';
import { DrawerActions } from '@react-navigation/native';
import type { ResidentTabParamList } from '../navigation/ResidentTabNavigator';
import type { ResidentDrawerParamList } from '../navigation/ResidentDrawerNavigator';
import { useAuth } from '../context/AuthContext';
import { usePortalData } from '../context/PortalDataContext';
import {
  RESIDENT_DRAWER_COLORS,
  RESIDENT_DRAWER_TYPOGRAPHY,
  RESIDENT_DRAWER_SHADOWS,
  RESIDENT_DRAWER_ICON_SIZE,
  RESIDENT_DRAWER_AVATAR_SIZE,
  RESIDENT_DRAWER_ITEM_HEIGHT,
  RESIDENT_DRAWER_SECTION_GAP,
  RESIDENT_DRAWER_SPACING,
  RESIDENT_DRAWER_RADII,
} from '../theme/residentDrawerTheme';

interface MenuSection {
  label: string;
  items: MenuItem[];
}

interface MenuItem {
  name: keyof ResidentTabParamList;
  label: string;
  icon: typeof Home;
  badge?: string | number;
}

const MENU_SECTIONS: MenuSection[] = [
  {
    label: 'MAIN',
    items: [
      { name: 'ResidentHome', label: 'Home', icon: Home },
      { name: 'MyRoom', label: 'My Room', icon: Bed },
      { name: 'MyPayments', label: 'My Payments', icon: CreditCard, badge: 0 },
      { name: 'ResidentComplaints', label: 'Complaints', icon: AlertTriangle, badge: 0 },
    ],
  },
  {
    label: 'SERVICES',
    items: [{ name: 'ResidentProfile', label: 'My Profile', icon: User }],
  },
];

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: RESIDENT_DRAWER_COLORS.surface,
  },
  safeArea: {
    flex: 1,
    backgroundColor: RESIDENT_DRAWER_COLORS.surface,
  },
  header: {
    backgroundColor: RESIDENT_DRAWER_COLORS.primaryDark,
    paddingTop: 16,
    paddingBottom: RESIDENT_DRAWER_SPACING.xl,
    paddingHorizontal: RESIDENT_DRAWER_SPACING.lg,
    borderBottomLeftRadius: RESIDENT_DRAWER_RADII.xl,
    borderBottomRightRadius: RESIDENT_DRAWER_RADII.xl,
    ...RESIDENT_DRAWER_SHADOWS.card,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: RESIDENT_DRAWER_SPACING.md,
    marginBottom: RESIDENT_DRAWER_SPACING.lg,
  },
  brandIconContainer: {
    width: 40,
    height: 40,
    borderRadius: RESIDENT_DRAWER_RADII.md,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTextContainer: {
    flex: 1,
  },
  brandTitle: RESIDENT_DRAWER_TYPOGRAPHY.brandTitle,
  brandSubtitle: RESIDENT_DRAWER_TYPOGRAPHY.brandSubtitle,
  residentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: RESIDENT_DRAWER_SPACING.md,
    padding: RESIDENT_DRAWER_SPACING.md,
    backgroundColor: RESIDENT_DRAWER_COLORS.pureWhite,
    borderRadius: RESIDENT_DRAWER_RADII.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  avatarContainer: {
    position: 'relative',
  },
  avatar: {
    width: RESIDENT_DRAWER_AVATAR_SIZE,
    height: RESIDENT_DRAWER_AVATAR_SIZE,
    borderRadius: RESIDENT_DRAWER_AVATAR_SIZE / 2,
    backgroundColor: RESIDENT_DRAWER_COLORS.primaryDark,
  },
  avatarInitials: {
    width: RESIDENT_DRAWER_AVATAR_SIZE,
    height: RESIDENT_DRAWER_AVATAR_SIZE,
    borderRadius: RESIDENT_DRAWER_AVATAR_SIZE / 2,
    backgroundColor: RESIDENT_DRAWER_COLORS.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitialsText: {
    fontSize: 20,
    fontWeight: '700',
    color: RESIDENT_DRAWER_COLORS.onPrimary,
  },
  residentInfo: {
    flex: 1,
    minWidth: 0,
  },
  residentName: RESIDENT_DRAWER_TYPOGRAPHY.residentName,
  residentPhone: RESIDENT_DRAWER_TYPOGRAPHY.residentMeta,
  residentProperty: RESIDENT_DRAWER_TYPOGRAPHY.residentMeta,
  content: {
    flex: 1,
    paddingHorizontal: RESIDENT_DRAWER_SPACING.md,
    paddingTop: RESIDENT_DRAWER_SPACING.lg,
  },
  sectionContainer: {
    marginBottom: RESIDENT_DRAWER_SECTION_GAP,
  },
  sectionLabel: {
    ...RESIDENT_DRAWER_TYPOGRAPHY.sectionLabel,
    marginBottom: RESIDENT_DRAWER_SPACING.sm,
    paddingHorizontal: RESIDENT_DRAWER_SPACING.sm,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: RESIDENT_DRAWER_ITEM_HEIGHT,
    paddingVertical: 8,
    paddingHorizontal: RESIDENT_DRAWER_SPACING.md,
    borderRadius: RESIDENT_DRAWER_RADII.md,
    gap: RESIDENT_DRAWER_SPACING.md,
  },
  menuItemActive: {
    backgroundColor: RESIDENT_DRAWER_COLORS.primaryDark,
  },
  menuItemInactive: {
    backgroundColor: 'transparent',
  },
  menuItemText: RESIDENT_DRAWER_TYPOGRAPHY.menuItem,
  menuItemTextActive: RESIDENT_DRAWER_TYPOGRAPHY.menuItemActive,
  menuItemTextMuted: RESIDENT_DRAWER_TYPOGRAPHY.menuItemMuted,
  iconContainer: {
    width: RESIDENT_DRAWER_ICON_SIZE,
    height: RESIDENT_DRAWER_ICON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeContainer: {
    marginLeft: 'auto',
    minWidth: 20,
    minHeight: 20,
    borderRadius: RESIDENT_DRAWER_RADII.pill,
    backgroundColor: RESIDENT_DRAWER_COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeContainerActive: {
    backgroundColor: RESIDENT_DRAWER_COLORS.tint,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: RESIDENT_DRAWER_COLORS.pureWhite,
    lineHeight: 14,
  },
  badgeTextActive: {
    color: RESIDENT_DRAWER_COLORS.primary,
  },
  divider: {
    height: 1,
    backgroundColor: RESIDENT_DRAWER_COLORS.line,
    marginVertical: RESIDENT_DRAWER_SPACING.xs,
    marginHorizontal: RESIDENT_DRAWER_SPACING.sm,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: RESIDENT_DRAWER_ITEM_HEIGHT,
    paddingVertical: 8,
    paddingHorizontal: RESIDENT_DRAWER_SPACING.md,
    borderRadius: RESIDENT_DRAWER_RADII.md,
    backgroundColor: RESIDENT_DRAWER_COLORS.errorRedSoft,
    gap: RESIDENT_DRAWER_SPACING.md,
  },
  logoutButtonActive: {
    backgroundColor: RESIDENT_DRAWER_COLORS.errorRed,
  },
  logoutText: RESIDENT_DRAWER_TYPOGRAPHY.footerButton,
  logoutTextActive: RESIDENT_DRAWER_TYPOGRAPHY.footerButtonActive,
});

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function ResidentDrawerContent(props: DrawerContentComponentProps) {
  const { navigation, state } = props;
  const typedNavigation = navigation as unknown as DrawerNavigationProp<ResidentDrawerParamList> & {
    navigate: (
      routeName: 'ResidentStack',
      params: { screen: 'ResidentTabs'; params?: { screen?: keyof ResidentTabParamList } }
    ) => void;
  };
  const { user, signOut } = useAuth();
  const { residentDashboard } = usePortalData();

  const activeDrawerRoute = state.routes[state.index];
  const stack = activeDrawerRoute.state;
  const tabs = stack?.routes.find((route) => route.name === 'ResidentTabs')?.state;
  const currentRouteName = tabs?.routes[tabs.index ?? 0]?.name ?? 'ResidentHome';
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const drawerStatus = useDrawerStatus();
  const compact = width / fontScale < 350;

  // Compute badge counts from resident dashboard data
  const badgeCounts = useMemo(() => {
    const outstanding = residentDashboard?.outstandingBalance ?? 0;
    const complaints = residentDashboard?.openComplaintsCount ?? 0;
    return {
      MyPayments: outstanding > 0 ? 1 : 0,
      ResidentComplaints: complaints,
    };
  }, [residentDashboard]);

  // Resident display info
  const residentName = useMemo(() => {
    return residentDashboard?.profile?.fullName || user?.fullName || 'Resident';
  }, [residentDashboard?.profile?.fullName, user?.fullName]);

  const residentPhone = useMemo(() => {
    return residentDashboard?.profile?.phone || user?.phone || '';
  }, [residentDashboard?.profile?.phone, user?.phone]);

  const residentProperty = useMemo(() => {
    const room = residentDashboard?.assignedRoom;
    if (!room) return '';
    const parts = [];
    if (room.propertyName) parts.push(room.propertyName);
    if (room.roomNumber) parts.push(`Room ${room.roomNumber}`);
    if (room.bedNumber) parts.push(`Bed ${room.bedNumber}`);
    return parts.join(' · ');
  }, [residentDashboard?.assignedRoom]);

  const avatarSource = user?.profilePhotoUrl;

  // Navigation handler for menu items
  const handleMenuPress = useCallback(
    (name: keyof ResidentTabParamList) => {
      if (currentRouteName !== name) {
        typedNavigation.navigate('ResidentStack', {
          screen: 'ResidentTabs',
          params: { screen: name },
        });
      }
      typedNavigation.dispatch(DrawerActions.closeDrawer());
    },
    [typedNavigation, currentRouteName]
  );

  // Logout handler
  const handleLogout = useCallback(() => {
    typedNavigation.dispatch(DrawerActions.closeDrawer());
    Alert.alert(
      'Log out of GrihaSutra?',
      'You can sign in again using your registered phone number.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: () => {
            requestAnimationFrame(() => {
              void signOut();
            });
          },
        },
      ],
      { cancelable: true }
    );
  }, [typedNavigation, signOut]);

  const isItemActive = (name: keyof ResidentTabParamList) => currentRouteName === name;

  const renderMenuItem = (
    { name, label, icon: Icon, badge }: MenuItem,
    sectionIndex: number,
    itemIndex: number
  ) => {
    const active = isItemActive(name);
    const badgeValue = badgeCounts[name as keyof typeof badgeCounts] ?? badge;
    const showBadge = typeof badgeValue === 'number' && badgeValue > 0;

    return (
      <TouchableOpacity
        key={`${sectionIndex}-${itemIndex}`}
        onPress={() => handleMenuPress(name)}
        style={[styles.menuItem, active ? styles.menuItemActive : styles.menuItemInactive]}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={label}
      >
        <View style={styles.iconContainer}>
          <Icon
            size={RESIDENT_DRAWER_ICON_SIZE}
            color={active ? RESIDENT_DRAWER_COLORS.pureWhite : RESIDENT_DRAWER_COLORS.muted}
            strokeWidth={active ? 2.5 : 2}
          />
        </View>
        <Text style={[active ? styles.menuItemTextActive : styles.menuItemText, { flexShrink: 1 }]}>{label}</Text>
        {showBadge && (
          <View style={[styles.badgeContainer, active && styles.badgeContainerActive]}>
            <Text style={[styles.badgeText, active && styles.badgeTextActive]}>
              {badgeValue > 9 ? '9+' : badgeValue}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const renderSection = (section: MenuSection, sectionIndex: number) => (
    <View key={section.label} style={styles.sectionContainer}>
      <Text style={styles.sectionLabel}>{section.label}</Text>
      {section.items.map((item, itemIndex) => renderMenuItem(item, sectionIndex, itemIndex))}
    </View>
  );

  return (
    <View style={[styles.safeArea, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {drawerStatus === 'open' && (
        <StatusBar style="light" backgroundColor={RESIDENT_DRAWER_COLORS.primary} />
      )}
      <ScrollView style={styles.container}>
        {/* Header with Brand & Resident Info */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.brandIconContainer}>
              <Menu size={24} color={RESIDENT_DRAWER_COLORS.onPrimary} strokeWidth={2.5} />
            </View>
            <View style={styles.brandTextContainer}>
              <Text style={styles.brandTitle}>GrihaSutra</Text>
              <Text style={styles.brandSubtitle}>Tenant</Text>
            </View>
          </View>

          <View style={[styles.residentCard, compact && { flexDirection: 'column', alignItems: 'flex-start' }]}>
            <View style={styles.avatarContainer}>
              {avatarSource ? (
                <Image source={{ uri: avatarSource }} style={styles.avatar} resizeMode="cover" />
              ) : (
                <View style={styles.avatarInitials}>
                  <Text style={styles.avatarInitialsText}>{getInitials(residentName)}</Text>
                </View>
              )}
            </View>
            <View style={[styles.residentInfo, compact && { flex: 0 }]}>
              <Text style={styles.residentName}>
                {residentName}
              </Text>
              {residentPhone && <Text style={styles.residentPhone}>{residentPhone}</Text>}
              {residentProperty && <Text style={styles.residentProperty}>{residentProperty}</Text>}
            </View>
          </View>
        </View>

        {/* Menu Content */}
        <View style={styles.content}>
          {MENU_SECTIONS.map((section, index) => renderSection(section, index))}

          <View style={styles.divider} />

          {/* Logout Button */}
          <TouchableOpacity
            onPress={handleLogout}
            style={styles.logoutButton}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Logout"
          >
            <View style={styles.iconContainer}>
              <LogOut
                size={RESIDENT_DRAWER_ICON_SIZE}
                color={RESIDENT_DRAWER_COLORS.errorRed}
                strokeWidth={2}
              />
            </View>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

export default ResidentDrawerContent;
