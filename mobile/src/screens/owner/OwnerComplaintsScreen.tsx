import { OwnerDetail, DetailRow, useSubmission } from './OwnerDetail';
import { useNavigation } from '@react-navigation/native';
import { ManagementHeader, ManagementSearch } from './ManagementControls';
import React, { useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { EmptyState } from '../../components/EmptyState';
import { ErrorBanner } from '../../components/ErrorBanner';
import { FilterChips } from '../../components/FilterChips';
import { LoadingView } from '../../components/LoadingView';
import { StatusBadge } from '../../components/StatusBadge';
import { usePortalData } from '../../context/PortalDataContext';
import { PALETTE } from '../../theme/colors';
import { SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { ComplaintStatus } from '../../types/domain';
import { formatDateShort } from '../../utils/displayFormatters';

type StatusFilter = 'ALL' | ComplaintStatus;

export const OwnerComplaintsScreen: React.FC = () => {
  const { width, fontScale } = useWindowDimensions();
  const twoByTwo = width / fontScale < 360;
  const navigation = useNavigation();
  const {
    dashboardStats, selectedProperty, residents, bookings, rooms, ownerBeds,
    complaints,
    complaintsMeta,
    loading,
    refreshing,
    mutating,
    error,
    clearError,
    refreshAll,
    fetchComplaints,
    updateComplaintStatus,
  } = usePortalData();

  const [expanded,setExpanded] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});

  const [failure,setFailure] = useState('');
  const {busy,submit}=useSubmission(setFailure);
  const pretty = (value:string)=>value.toLowerCase().replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
  const unfiltered=statusFilter==='ALL' && !searchQuery.trim();
  const total=unfiltered ? complaintsMeta.totalElements : undefined;
  const resolved=unfiltered && !complaintsMeta.hasNext ? complaints.filter(c=>c.status==='RESOLVED').length : undefined;
  const applyFilter = async (nextStatus: StatusFilter, query: string) => {
    if (busy) return;
    setFailure('');
    await submit(async()=>{
      await fetchComplaints({
      status: nextStatus === 'ALL' ? undefined : nextStatus,
      search: query.trim() || undefined,
      page: 0,
      });
      setStatusFilter(nextStatus);
    });
  };

  if (loading && complaints.length === 0) {
    return <LoadingView fullscreen message="Loading tenant maintenance complaints..." />;
  }

  return (
    <AppScreen refreshing={refreshing} onRefresh={refreshAll} header={
      <ManagementHeader title="Complaints & Maintenance" subtitle={selectedProperty?.name} back={navigation.goBack} />
    }>
      <AppCard style={styles.actionsRow}>
        {([['Total',total,PALETTE.primary],['Open',dashboardStats?.openComplaintsCount,PALETTE.warningText],['In Progress',dashboardStats?.inProgressComplaintsCount,PALETTE.brand],['Resolved',resolved,PALETTE.successText]] as const).map(([label,count,color])=>
          <View key={label} style={{ flexBasis: twoByTwo ? '42%' : 64, flexGrow: 1, alignItems: 'center', gap: 4 }}>
            <Text style={TYPOGRAPHY.caption}>{label}</Text>
            <Text style={[TYPOGRAPHY.h2,{color, fontVariant:['tabular-nums']}]}>{count??'—'}</Text>
          </View>)}
      </AppCard>
      <ManagementSearch
        label="Search complaints"
        value={searchQuery}
        setValue={(value) => { setSearchQuery(value); if (!value) void applyFilter(statusFilter, ''); }}
        onSearch={() => applyFilter(statusFilter, searchQuery)}
      />
      {!!failure && !expanded && <ErrorBanner message={failure} onDismiss={()=>setFailure('')}/>}
      {error ? <ErrorBanner message={error} onDismiss={clearError} /> : null}

      <FilterChips branded
        options={[
          { value: 'ALL', label: 'All' },
          { value: 'OPEN', label: 'Open' },
          { value: 'IN_PROGRESS', label: 'In Progress' },
          { value: 'RESOLVED', label: 'Resolved' },
        ]}
        selectedValue={statusFilter}
        onSelect={(val) => applyFilter(val, searchQuery)}
      />

      {complaints.length === 0 ? (
        <EmptyState
          iconName="construct-outline"
          title="No Complaints in Queue"
          message="Tenant maintenance tickets will appear here for triage and resolution."
        />
      ) : (
        complaints.map((item) => {
          const resident = residents.find(r=>r.userId===item.residentId);
          const booking = bookings.find(b => b.id === item.bookingId);
          const room = rooms.find(r=>r.id===booking?.roomId);
          const bed = ownerBeds.find(b=>b.id===booking?.bedId);
          const location=[room && 'Room '+room.roomNumber,bed && 'Bed '+bed.bedCode].filter(Boolean).join(' · ');
          const status=<StatusBadge label={pretty(item.status)} tone={item.status==='RESOLVED'||item.status==='CLOSED'?'success':item.status==='IN_PROGRESS'?'brand':'warning'}/>;
          const category=<Text style={[TYPOGRAPHY.label, { flexShrink: 1 }]}><Text style={{color:item.priority==='URGENT'?PALETTE.error:PALETTE.secondaryText}}>{pretty(item.priority)}</Text> · {pretty(item.category)}</Text>;
          return <React.Fragment key={item.id}>
          <AppCard style={styles.card} onPress={()=>{setFailure('');setExpanded(item.id);}}>
            <View style={styles.headerRow}>{category}{status}</View>
            <Text style={TYPOGRAPHY.h3}>{item.title}</Text>
            <Text style={TYPOGRAPHY.caption}>{[resident?.fullName,location,formatDateShort(item.createdAt)].filter(Boolean).join(' · ')}</Text>
          </AppCard>
          {expanded===item.id && <OwnerDetail title="Complaint Details" footer={item.status !== 'RESOLVED' && item.status !== 'CLOSED' && <>
                <View style={styles.actionsRow}>
                  {item.status === 'OPEN' ? (
                    <AppButton
                      label="Mark In Progress"
                      variant="secondary"
                      loading={mutating||busy}
                      onPress={() => submit(()=>
                        updateComplaintStatus(
                          item.id,
                          'IN_PROGRESS',
                          notesMap[item.id]?.trim() || undefined
                        ))
                      }
                      style={styles.flexBtn}
                    />
                  ) : null}
                  <AppButton
                    label="Resolve"
                    disabled={!notesMap[item.id]?.trim()}
                    loading={mutating||busy}
                    onPress={() => submit(()=>
                      updateComplaintStatus(
                        item.id,
                        'RESOLVED',
                        notesMap[item.id]?.trim()
                      ))
                    }
                    style={styles.flexBtn}
                  />
                </View>
          </>} close={()=>{if(!busy)setExpanded('');}}>
            <AppCard style={styles.card}>
              <View style={styles.headerRow}>{category}{status}</View>
              <Text style={TYPOGRAPHY.h2}>{item.title}</Text>
              <Text style={TYPOGRAPHY.body}>{item.description}</Text>
              <DetailRow label="Tenant" value={resident?.fullName}/>
              <DetailRow label="Location" value={location}/>
            </AppCard>
            <AppCard style={styles.card}>
              <Text style={TYPOGRAPHY.h3}>Status Timeline</Text>
              <View style={styles.timelineItem}>
                <View style={[styles.dot, styles.dotDone]} />
                <View style={styles.timelineCopy}>
                  <Text style={TYPOGRAPHY.bodyMedium}>Complaint Submitted (Open)</Text>
                  <Text style={TYPOGRAPHY.caption}>{item.createdAt && new Date(item.createdAt).toLocaleString('en-IN')}</Text>
                </View>
              </View>
              {item.updatedAt && item.updatedAt !== item.createdAt && item.updatedAt !== item.resolvedAt &&
                <DetailRow label="Last update" value={new Date(item.updatedAt).toLocaleString('en-IN')} />}
              <View style={styles.timelineItem}>
                <View style={[styles.dot, ['IN_PROGRESS', 'RESOLVED', 'CLOSED'].includes(item.status) && styles.dotActive]} />
                <View style={styles.timelineCopy}>
                  <Text style={TYPOGRAPHY.body}>In Progress</Text>
                </View>
              </View>
              <View style={styles.timelineItem}>
                <View style={[styles.dot, (item.resolvedAt || item.status === 'RESOLVED' || item.status === 'CLOSED') && styles.dotDone]} />
                <View style={styles.timelineCopy}>
                  <Text style={TYPOGRAPHY.body}>Resolved</Text>
                  {item.resolvedAt ? <Text style={TYPOGRAPHY.caption}>{new Date(item.resolvedAt).toLocaleString('en-IN')}</Text> : null}
                </View>
              </View>
              {item.status === 'CLOSED' && (
                <View style={styles.timelineItem}>
                  <View style={[styles.dot, styles.dotDone]} />
                  <Text style={TYPOGRAPHY.body}>Closed</Text>
                </View>
              )}
            </AppCard>
            {!!failure && <ErrorBanner message={failure} onDismiss={()=>setFailure('')}/>}
            {item.resolutionNotes ? (
              <AppCard highlighted style={styles.card}>
                <Text style={TYPOGRAPHY.label}>Resolution Notes</Text>
                <Text style={TYPOGRAPHY.body}>{item.resolutionNotes}</Text>
              </AppCard>
            ) : null}

            {item.status !== 'RESOLVED' && item.status !== 'CLOSED' ? (
              <>
                <AppInput
                  label="Owner Update / Resolution Notes"
                  value={notesMap[item.id] ?? ''}
                  onChangeText={(txt) => setNotesMap((prev) => ({ ...prev, [item.id]: txt }))}
                  multiline placeholder="Technician assigned or issue fixed"
                />
                {!notesMap[item.id]?.trim() ? (
                  <Text style={TYPOGRAPHY.caption}>Add a resolution note above to enable Resolve.</Text>
                ) : null}
              </>
            ) : null}
            </OwnerDetail>}
          </React.Fragment>;
        })
      )}

      {complaintsMeta.hasNext ? (
        <AppButton
          label={`Load More Complaints (${complaints.length}/${complaintsMeta.totalElements})`}
          variant="secondary"
          onPress={() => submit(()=>
            fetchComplaints({
              status: statusFilter === 'ALL' ? undefined : statusFilter,
              search: searchQuery.trim() || undefined,
              page: complaintsMeta.page + 1,
              append: true,
            }))
          }
        />
      ) : null}
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  headerRow: { flexDirection: 'row', flexWrap:'wrap', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  actionsRow: { flexDirection: 'row', flexWrap:'wrap', gap: SPACING.sm },
  flexBtn: { flexGrow:1,flexBasis:128 },
  timelineItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  timelineCopy: { flex: 1, gap: 2 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 5, borderWidth: 2, borderColor: PALETTE.secondary, backgroundColor: PALETTE.neutral },
  dotActive: { borderColor: PALETTE.brand, backgroundColor: PALETTE.brand },
  dotDone: { borderColor: PALETTE.success, backgroundColor: PALETTE.success },
});
