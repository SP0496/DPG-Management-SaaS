import { useSubmission, DetailRow } from './OwnerDetail';
import { useNavigation } from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ManagementHeader, ManagementSearch } from './ManagementControls';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { EmptyState } from '../../components/EmptyState';
import { ErrorBanner } from '../../components/ErrorBanner';
import { FilterChips } from '../../components/FilterChips';
import { LoadingView } from '../../components/LoadingView';
import { SectionHeader } from '../../components/SectionHeader';
import { StatCard, needsFullStatWidth } from './StatCard';
import { pgApi } from '../../api/pgApi';
import { currency } from './money';
import { StatusBadge } from '../../components/StatusBadge';
import { usePropertyRecords } from './usePropertyRecords';
import { usePortalData } from '../../context/PortalDataContext';
import { COLORS, PALETTE } from '../../theme/colors';
import { SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { AnnouncementPriority } from '../../types/domain';
import { formatDateShort, formatINR } from '../../utils/displayFormatters';

const PRIORITIES: { value: AnnouncementPriority; label: string }[] = [
  { value: 'NORMAL', label: 'Normal' },
  { value: 'IMPORTANT', label: 'Important' },
  { value: 'URGENT', label: 'Urgent' },
];

export const ReportsScreen: React.FC = () => {
  const { width, fontScale } = useWindowDimensions();
  const navigation = useNavigation();
  const {
    dashboardStats, bookings, bookingsMeta,
    ownerProperties, selectProperty,
    selectedProperty,
    announcements,
    announcementsMeta,
    loading,
    refreshing,
    mutating,
    error,
    clearError,
    refreshAll,
    fetchAnnouncements,
    createAnnouncement,
    deactivateAnnouncement,
  } = usePortalData();

  const [view,setView] = useState('Financial');
  const month = new Date(Date.now() + 330 * 60_000).toISOString().slice(0,7);
  const stays = usePropertyRecords(selectedProperty?.id, bookings, bookingsMeta, pgApi.searchBookings);
  const propertyStays = stays.records.filter(b => b.propertyId === selectedProperty?.id);
  const admissions = propertyStays.filter(b => b.status !== 'CANCELLED' && b.status !== 'PENDING' && b.checkInDate.startsWith(month));
  const exits = propertyStays.filter(b => b.status === 'CHECKED_OUT' && b.actualCheckOutDate?.startsWith(month));
  const [collection,setCollection] = useState<Record<string,number>>();
  const [collectionError,setCollectionError] = useState(false);
  const [request,setRequest] = useState(0);
  useEffect(() => {
    if (!selectedProperty || view !== 'Financial') return;
    let current = true;
    setCollection(undefined);
    setCollectionError(false);
    pgApi.getRentLedger({propertyId:selectedProperty.id,status:'CONFIRMED'}).then(entries => {
      if (!current) return;
      const sums:Record<string,number> = {};
      const now = new Date(month + '-01T00:00:00Z');
      for (let i=5; i>=0; i--) {
        const date = new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-i,1));
        sums[date.toISOString().slice(0,7)] = 0;
      }
      for (const entry of entries) {
        const key = entry.paymentDate?.slice(0,7);
        if (entry.propertyId === selectedProperty.id && entry.status === 'CONFIRMED' && key in sums)
          sums[key]+=entry.amountPaise;
      }
      setCollection(sums);
    }).catch(()=>{if(current)setCollectionError(true);});
    return () => {current=false;};
  },[request,view,month,selectedProperty?.id,dashboardStats?.collectedThisMonth]);

  const [showPublishForm, setShowPublishForm] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState<AnnouncementPriority>('IMPORTANT');
  const [selectedPropId, setSelectedPropId] = useState<string>(selectedProperty?.id ?? 'ALL');
  const [searchAnn, setSearchAnn] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const {busy,submit}=useSubmission(setFeedback);
  const [span,setSpan]=useState('6');
  const handlePublishAnnouncement = async () => {
    if (!title.trim() || !content.trim()) {
      setFeedback('Enter both announcement title and message body.');
      return;
    }
    const created = await createAnnouncement({
      propertyId: selectedPropId === 'ALL' ? undefined : selectedPropId,
      title: title.trim(),
      content: content.trim(),
      priority,
    });
    setFeedback(`Published announcement: ${created.title}`);
    setTitle('');
    setContent('');
    setShowPublishForm(false);
  };

  if (loading && !dashboardStats) {
    return <LoadingView fullscreen message="Loading analytics and notices..." />;
  }

  const compact = width / fontScale < 310;
  const expectedVal = dashboardStats?.expectedMonthlyRent == null ? '—' : formatINR(dashboardStats.expectedMonthlyRent);
  const collectedVal = formatINR(dashboardStats?.collectedThisMonth ?? 0);
  const outstandingVal = formatINR(dashboardStats?.pendingRentTotal ?? 0);
  const overdueVal = formatINR(dashboardStats?.overdueRentTotal ?? 0);
  const stack1 = compact || [expectedVal, collectedVal].some((v) => needsFullStatWidth(v, width, fontScale));
  const stack2 = compact || [outstandingVal, overdueVal].some((v) => needsFullStatWidth(v, width, fontScale));

  return (
    <AppScreen refreshing={refreshing} onRefresh={() => {setRequest(n=>n+1);void refreshAll();}} header={
      <ManagementHeader title="Reports & Analytics" back={navigation.goBack} />
    }>
      <Text style={TYPOGRAPHY.label}>Property</Text>
      <FilterChips branded options={ownerProperties.map(p=>({value:p.id,label:p.name}))} selectedValue={selectedProperty?.id || ''} onSelect={selectProperty} />
      <Text style={TYPOGRAPHY.label}>Report Section</Text>
      <FilterChips branded options={['Financial','Occupancy','Tenants'].map(value=>({value,label:value}))} selectedValue={view} onSelect={setView} />
      {view==='Financial' && (
        <>
          <Text style={TYPOGRAPHY.label}>Period</Text>
          <FilterChips branded options={[{value:'6',label:'Last 6 months'},{value:'3',label:'Last 3 months'},{value:'1',label:'This month'}]} selectedValue={span} onSelect={setSpan} />
        </>
      )}

      {error ? <ErrorBanner message={error} onDismiss={clearError} /> : null}
      {feedback ? (
        <AppCard highlighted>
          <Text style={TYPOGRAPHY.bodyMedium}>{feedback}</Text>
        </AppCard>
      ) : null}

      {view === 'Financial' && dashboardStats && <>
        <View style={stack1 ? styles.stack : styles.pair}>
          <StatCard layout={stack1 ? 'stacked' : 'paired'} label="Expected" value={expectedVal} caption="This month" iconName="home-outline" />
          <StatCard layout={stack1 ? 'stacked' : 'paired'} label="Collected" value={collectedVal} caption="This month" iconName="wallet-outline" />
        </View>
        <View style={stack2 ? styles.stack : styles.pair}>
          <StatCard layout={stack2 ? 'stacked' : 'paired'} label="Outstanding" value={outstandingVal} caption="Outstanding rent" iconName="time-outline" />
          <StatCard layout={stack2 ? 'stacked' : 'paired'} label="Overdue" value={overdueVal} caption="Overdue rent" iconName="alert-circle-outline" accent={(dashboardStats?.overdueInvoicesCount ?? 0) > 0} />
        </View>
        <AppCard style={{gap:12}}>
          <Text style={TYPOGRAPHY.h3}>Monthly Rent Collected</Text>
          <Text style={TYPOGRAPHY.caption}>Confirmed payments by date received</Text>
          {collectionError ? <ErrorBanner message="Unable to load rent history." onRetry={()=>setRequest(n=>n+1)} />
            : !selectedProperty ? <Text style={TYPOGRAPHY.body}>Select a property</Text>
            : !collection ? <LoadingView message="Loading rent history…" /> :
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chartRow}>
              {Object.entries(collection).slice(-Number(span)).map(([m, total]) => {
                const max = Math.max(1, ...Object.values(collection));
                const barHeight = Math.max(total > 0 ? 6 : 2, Math.round((120 * total) / max));
                return (
                  <View key={m} style={styles.barCol}>
                    <Text style={[TYPOGRAPHY.caption, { fontVariant: ['tabular-nums'] }]}>
                      {currency(total).replace(/\.00$/, '')}
                    </Text>
                    <View
                      style={{
                        width: 36,
                        backgroundColor: total > 0 ? PALETTE.brand : PALETTE.secondary,
                        borderTopLeftRadius: 6,
                        borderTopRightRadius: 6,
                        height: barHeight,
                      }}
                    />
                    <Text style={TYPOGRAPHY.label}>
                      {new Date(m + '-01').toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' })}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>}
        </AppCard>
      </>}
      {dashboardStats && view!=='Tenants' && <AppCard style={styles.formCard}>
        <Text style={TYPOGRAPHY.h3}>Occupancy Summary</Text>
        <Text style={[TYPOGRAPHY.hero,{color:'#635BFF'}]}>{dashboardStats.occupancyPercentage?.toFixed(1) ?? "—"}%</Text>
        <DetailRow label="Rooms" value={String(dashboardStats.totalRooms)}/>
        <DetailRow label="Beds" value={String(dashboardStats.totalBeds)}/>
        <DetailRow label="Occupied" value={String(dashboardStats.occupiedBeds)}/>
        <DetailRow label="Vacant" value={String(dashboardStats.vacantBeds)}/>
      </AppCard>}
      {dashboardStats && view!=='Occupancy' && <AppCard style={styles.formCard}>
        <Text style={TYPOGRAPHY.h3}>Tenant Movement</Text>
        <Text style={TYPOGRAPHY.caption}>{new Date(month+'-01').toLocaleDateString('en-IN',{month:'long',year:'numeric',timeZone:'UTC'})}</Text>
        {stays.loading || loading ? <LoadingView message="Loading stays…" /> :
          stays.failed ? <ErrorBanner message="Unable to load tenant movement." onRetry={stays.retry} /> :
          selectedProperty && <>
            <DetailRow label="Admissions" value={String(admissions.length)} />
            <DetailRow label="Exits" value={String(exits.length)} />
          </>}
        <DetailRow label="Active stays" value={String(dashboardStats.activeBookings)}/>
        <DetailRow label="Leaving · notice given" value={String(dashboardStats.noticeGivenCount)}/>
      </AppCard>}
      <SectionHeader
        title="Announcements Notice Board"
        actionLabel={showPublishForm ? 'Close' : 'Publish Notice'}
        onActionPress={() => setShowPublishForm((p) => !p)}
      />

      {showPublishForm ? (
        <AppCard highlighted style={styles.formCard}>
          <Text style={TYPOGRAPHY.h2}>Publish New Announcement</Text>
          <FilterChips branded
            options={[
              { value: 'ALL', label: 'All PGs' },
              ...ownerProperties.map((p) => ({ value: p.id, label: p.name })),
            ]}
            selectedValue={selectedPropId}
            onSelect={setSelectedPropId}
          />
          <FilterChips branded options={PRIORITIES} selectedValue={priority} onSelect={setPriority} />
          <AppInput label="Notice Title" value={title} onChangeText={setTitle} placeholder="Water Tank Maintenance" testID="announcement-title-input" />
          <AppInput label="Announcement Content" value={content} onChangeText={setContent} placeholder="Supply paused tomorrow 11 AM to 1 PM." multiline testID="announcement-content-input" />
          <AppButton label="Publish Announcement" onPress={()=>submit(handlePublishAnnouncement)} loading={busy||mutating} testID="publish-announcement-button" />
        </AppCard>
      ) : null}

      <ManagementSearch
        label="Search published notices"
        value={searchAnn}
        setValue={setSearchAnn}
        onSearch={() => fetchAnnouncements({ search: searchAnn.trim() || undefined, page: 0 })}
      />

      {announcements.length === 0 ? (
        <EmptyState
          iconName="megaphone-outline"
          title="No Active Notices"
          message="Publish announcements here to broadcast updates directly to tenant devices."
        />
      ) : (
        announcements.map((ann) => (
          <AppCard key={ann.id} style={styles.formCard}>
            <View style={styles.headerRow}>
              <Text style={[TYPOGRAPHY.h3, { flex: 1, minWidth: 110 }]}>{ann.title}</Text>
              <StatusBadge
                label={ann.priority}
                tone={ann.priority === 'URGENT' ? 'error' : ann.priority === 'IMPORTANT' ? 'warning' : 'neutral'}
              />
            </View>
            <Text style={TYPOGRAPHY.body}>{ann.content}</Text>
            <View style={styles.footerRow}>
              <Text style={styles.dateText}>Published {formatDateShort(ann.createdAt)}</Text>
              <AppButton
                label="Deactivate"
                variant="outline"
                disabled={busy || mutating}
                onPress={() =>
                  Alert.alert('Deactivate notice?', ann.title, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Deactivate', style: 'destructive', onPress: () => void submit(() => deactivateAnnouncement(ann.id)) },
                  ])
                }
              />
            </View>
          </AppCard>
        ))
      )}

      {announcementsMeta.hasNext ? (
        <AppButton
          label="Load More Announcements"
          variant="secondary"
          onPress={() => fetchAnnouncements({ search: searchAnn.trim() || undefined, page: announcementsMeta.page + 1, append: true })}
        />
      ) : null}
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  stack: { gap: SPACING.md },
  pair: { flexDirection: 'row', alignItems: 'stretch', gap: SPACING.md },
  chartRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, flexGrow: 1, justifyContent: 'space-around', borderBottomWidth: 1, borderBottomColor: PALETTE.secondary, paddingBottom: 8 },
  barCol: { minWidth: 44, alignItems: 'center', gap: 6 },
  headerRow: { flexDirection: 'row', flexWrap:'wrap', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  formCard: { gap: SPACING.sm },
  footerRow: { flexDirection: 'row', flexWrap:'wrap', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.xs },
  dateText: { ...TYPOGRAPHY.caption, color: COLORS.midnightNavyMuted },
});
