import BedDouble from 'lucide-react-native/icons/bed-double';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import ClipboardList from 'lucide-react-native/icons/clipboard-list';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import Check from 'lucide-react-native/icons/check';
import Circle from 'lucide-react-native/icons/circle';
import Plus from 'lucide-react-native/icons/plus';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import Camera from 'lucide-react-native/icons/camera';
import React, { useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Text, View, Pressable, BackHandler } from 'react-native';
import Wrench from 'lucide-react-native/icons/wrench';
import { usePortalData } from '../../context/PortalDataContext';
import { ComplaintStatus, ComplaintCategory, ComplaintPriority } from '../../types/domain';
import { formatDateShort as date } from '../../utils/displayFormatters';
import { Page, t, Button, Link, Sheet, Field, Badge, Pair, HorizontalChoices, colors } from './TenantUI';

const categories: Record<ComplaintCategory, string> = {
  ELECTRICAL: 'Electrical',
  PLUMBING: 'Plumbing',
  CLEANING: 'Cleaning',
  INTERNET: 'Internet',
  SECURITY: 'Security',
  OTHER: 'Other',
};
const priorities: Record<ComplaintPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Normal',
  HIGH: 'High',
  URGENT: 'Urgent',
};
const filters = {
  ALL: 'All',
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};
const counters = {
  ALL: [ClipboardList, colors.primary],
  OPEN: [CircleAlert, colors.warning],
  IN_PROGRESS: [Wrench, colors.link],
  RESOLVED: [CircleCheck, colors.success],
} as const;
type Filter = 'ALL' | ComplaintStatus;
export function ResidentComplaintsScreen() {
  const {
    assignedRoom: r,
    complaints,
    complaintsMeta,
    mutating,
    createComplaint,
    fetchComplaints,
    error,
  } = usePortalData();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ComplaintCategory>('PLUMBING');
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [priority, setPriority] = useState<ComplaintPriority>('MEDIUM');
  const [form, setForm] = useState(false);
  const [history, setHistory] = useState(false);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [loadError, setLoadError] = useState('');
  const [issue, setIssue] = useState('');
  const [active, setActive] = useState('');
  const [timeline, setTimeline] = useState(false);
  useFocusEffect(
    React.useCallback(() => {
      if (!history) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        load('ALL');
        setHistory(false);
        setSearch('');
        return true;
      });
      return () => subscription.remove();
    }, [history, fetchComplaints])
  );
  const selected = complaints.find((c) => c.id === active);
  const trimmedSearch = search.trim().toLowerCase();
  const visibleHistory = trimmedSearch
    ? complaints.filter(
        (c) =>
          c.title.toLowerCase().includes(trimmedSearch) ||
          c.description.toLowerCase().includes(trimmedSearch) ||
          categories[c.category].toLowerCase().includes(trimmedSearch)
      )
    : complaints;
  async function submit() {
    if (title.trim().length < 3 || description.trim().length < 5) {
      setIssue('Add a short title and describe what needs attention.');
      return;
    }
    try {
      await createComplaint({
        title: title.trim(),
        description: description.trim(),
        category,
        priority,
      });
      setTitle('');
      setDescription('');
      setForm(false);
      setFilter('ALL');
      setHistory(false);
      setIssue('');
    } catch (e) {
      setIssue(e instanceof Error ? e.message : 'Could not submit your complaint.');
    }
  }
  function load(status: Filter, page = 0) {
    setLoadError('');
    setFilter(status);
    void fetchComplaints({
      status: status === 'ALL' ? undefined : status,
      page,
      append: page > 0,
    }).catch(() => setLoadError('Could not load complaints. Try the filter again.'));
  }
  return (
    <Page>
      <View style={t.row}>
        <Text style={t.heading}>{history ? 'Complaint History' : 'Complaints'}</Text>
        <Link
          onPress={() => {
            if (history) load('ALL');
            setHistory(!history);
          }}
        >
          {history ? 'Back' : 'History'}
        </Link>
      </View>
      {history ? (
        <View style={t.list}>
          <Field
            label="Search Complaints"
            placeholder="Search by title, issue or category..."
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
          />
          <HorizontalChoices
            options={Object.keys(filters) as Filter[]}
            value={filter}
            onChange={load}
            label={(v) => filters[v]}
          />
        </View>
      ) : complaints.length ? (
        <View style={{ gap: 12 }}>
          {([['ALL', 'OPEN'], ['IN_PROGRESS', 'RESOLVED']] as const).map((pair, rowIdx) => (
            <View key={rowIdx} style={{ flexDirection: 'row', gap: 12 }}>
              {pair.map((status) => {
                const [Icon, color] = counters[status];
                return (
                  <View
                    key={status}
                    style={[
                      t.card,
                      {
                        flex: 1,
                        minWidth: 0,
                        padding: 14,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      },
                    ]}
                  >
                    <View style={{ gap: 2, flexShrink: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={t.small}>
                        {status === 'ALL' ? 'Total' : filters[status]}
                      </Text>
                      <Text
                        style={[
                          t.heading,
                          { color: status === 'ALL' ? colors.ink : color, fontVariant: ['tabular-nums'] },
                        ]}
                      >
                        {status === 'ALL'
                          ? complaints.length
                          : complaints.filter((c) => c.status === status).length}
                      </Text>
                    </View>
                    <Icon size={22} color={color} />
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      ) : (
        <View style={[t.card, t.center]}>
          <View style={[t.icon, { backgroundColor: '#ECFDF5' }]}>
            <CircleCheck size={26} color={colors.success} />
          </View>
          <Text style={t.title}>No complaints raised</Text>
          <Text style={t.muted}>
            If you spot a maintenance or facility issue, report it here anytime.
          </Text>
        </View>
      )}
      {!!loadError && <Text accessibilityRole="alert" style={[t.body, { color: colors.negative }]}>{loadError}</Text>}
      {!history && complaintsMeta.hasNext && (
        <Text style={t.small}>
          Counts reflect the {complaints.length} complaints loaded. Open History to see more.
        </Text>
      )}
      {!history && (
        <Button
          disabled={!r}
          icon={<Plus size={18} color="#fff" />}
          onPress={() => setForm(true)}
        >
          Raise a Complaint
        </Button>
      )}
      {!history && complaints.length > 0 && (
        <View style={t.row}>
          <Text style={t.title}>Recent Complaints</Text>
          <Link onPress={() => setHistory(true)}>See all</Link>
        </View>
      )}
      <View style={t.list}>
        {(history ? visibleHistory : complaints.slice(0, 3)).map((c) => (
          <Pressable
            accessibilityRole="button"
            key={c.id}
            style={t.card}
            onPress={() => {
              setActive(c.id);
              setTimeline(false);
            }}
          >
            <View style={t.row}>
              <Text style={t.title}>{c.title}</Text>
              <Badge
                tone={c.status === 'OPEN' ? 'wait' : c.status === 'IN_PROGRESS' ? 'info' : 'good'}
              >
                {filters[c.status]}
              </Badge>
            </View>
            <Text style={t.muted}>
              {categories[c.category]} · Submitted {date(c.createdAt)}
            </Text>
            {c.resolutionNotes && (
              <Text style={t.body}>Owner Resolution Note: {c.resolutionNotes}</Text>
            )}
          </Pressable>
        ))}
      </View>
      {history && !visibleHistory.length && (
        <Text style={t.muted}>No complaints match this filter.</Text>
      )}
      {history && complaintsMeta.hasNext && (
        <Link onPress={() => load(filter, complaintsMeta.page + 1)}>Load more</Link>
      )}
      {form && (
        <Sheet
          title="Raise a Complaint"
          close={() => setForm(false)}
          footer={
            <Button testID="submit-complaint-button" disabled={mutating} onPress={submit}>
              Submit Complaint
            </Button>
          }
        >
          <View style={[t.info, t.row, { justifyContent: 'flex-start' }]}>
            <BedDouble color={colors.link} size={20} />
            <Text style={t.link}>{r?.propertyName} · Room {r?.roomNumber} · Bed {r?.bedNumber}</Text>
          </View>
          <View style={t.card}>
            <Text style={t.value}>Category</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Select category"
              onPress={() => setCategoryOpen(!categoryOpen)}
              style={[t.input, t.row, { justifyContent: 'space-between' }]}
            >
              <Text style={t.body}>{categories[category]}</Text>
              <ChevronDown size={18} color={colors.muted} />
            </Pressable>
            {categoryOpen && (
              <View style={[t.inset, { padding: 4, gap: 2, backgroundColor: '#fff' }]}>
                {(Object.keys(categories) as ComplaintCategory[]).map((opt) => (
                  <Pressable
                    key={opt}
                    accessibilityRole="button"
                    accessibilityState={{ selected: category === opt }}
                    onPress={() => {
                      setCategory(opt);
                      setCategoryOpen(false);
                    }}
                    style={[
                      t.row,
                      {
                        minHeight: 48,
                        paddingHorizontal: 12,
                        borderRadius: 8,
                        backgroundColor: category === opt ? colors.tint : 'transparent',
                      },
                    ]}
                  >
                    <Text style={[t.body, category === opt && { color: colors.link, fontFamily: 'InterSemiBold' }]}>
                      {categories[opt]}
                    </Text>
                    {category === opt && <Check size={16} color={colors.primary} />}
                  </Pressable>
                ))}
              </View>
            )}
            <Field
              testID="resident-complaint-title"
              label="Complaint Title"
              value={title}
              onChangeText={setTitle}
              maxLength={120}
            />
            <Field
              testID="resident-complaint-description"
              label="Description"
              value={description}
              onChangeText={setDescription}
              multiline
              maxLength={1000}
            />
            <Text style={t.value}>Priority</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(Object.keys(priorities) as ComplaintPriority[]).map((opt) => {
                const selectedOpt = priority === opt;
                return (
                  <Pressable
                    key={opt}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selectedOpt }}
                    onPress={() => setPriority(opt)}
                    style={[
                      t.row,
                      {
                        flexBasis: '46%',
                        flexGrow: 1,
                        minHeight: 48,
                        paddingHorizontal: 12,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: selectedOpt ? colors.primary : colors.line,
                        backgroundColor: selectedOpt ? colors.tint : '#fff',
                        justifyContent: 'flex-start',
                        gap: 8,
                      },
                    ]}
                  >
                    <View
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        borderWidth: 2,
                        borderColor: selectedOpt ? colors.primary : '#9CA3AF',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {selectedOpt && (
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: colors.primary,
                          }}
                        />
                      )}
                    </View>
                    <Text style={[t.value, selectedOpt && { color: colors.link }]}>
                      {priorities[opt]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={t.value}>Attach Photo (Optional)</Text>
            <View
              style={{
                borderWidth: 1,
                borderStyle: 'dashed',
                borderColor: '#D1D5DB',
                borderRadius: 12,
                minHeight: 52,
                paddingHorizontal: 12,
                paddingVertical: 12,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                backgroundColor: '#F9FAFB',
              }}
            >
              <Camera size={18} color={colors.muted} />
              <Text style={t.small}>Photo attachments unavailable</Text>
            </View>
          </View>
          {(issue || error) && (
            <Text accessibilityRole="alert" style={[t.body, { color: colors.negative }]}>{issue || error}</Text>
          )}
        </Sheet>
      )}
      {selected && (
        <Sheet
          title={timeline ? 'Status Timeline' : 'Complaint Details'}
          close={() => setActive('')}
          headerRight={
            <Badge
              tone={
                selected.status === 'OPEN'
                  ? 'wait'
                  : selected.status === 'IN_PROGRESS'
                    ? 'info'
                    : 'good'
              }
            >
              {filters[selected.status]}
            </Badge>
          }
          footer={
            <Button onPress={() => setTimeline(!timeline)}>
              {timeline ? 'Complaint Details' : 'View Status Timeline'}
            </Button>
          }
        >
          {timeline ? (
            <>
              <View style={t.card}>
                <Text style={t.title}>{selected.title}</Text>
                <Text style={t.small}>
                  {categories[selected.category]} · {priorities[selected.priority]}
                  {r ? ` · Room ${r.roomNumber}` : ''}
                </Text>
              </View>
              <View style={[t.card, { gap: 0 }]}>
                <TimelineStep
                  state="done"
                  title="Submitted"
                  subtitle={date(selected.createdAt)}
                  last={false}
                />
                {selected.status === 'OPEN' && (
                  <TimelineStep
                    state="current"
                    title="Open (Current)"
                    subtitle={
                      selected.updatedAt
                        ? `Updated ${date(selected.updatedAt)}`
                        : 'Awaiting owner action'
                    }
                    note={selected.resolutionNotes ?? undefined}
                    last={false}
                  />
                )}
                {selected.status === 'IN_PROGRESS' && (
                  <TimelineStep
                    state="current"
                    title="In Progress (Current)"
                    subtitle={
                      selected.updatedAt
                        ? `Updated ${date(selected.updatedAt)}`
                        : 'Work in progress'
                    }
                    note={selected.resolutionNotes ?? undefined}
                    last={false}
                  />
                )}
                <TimelineStep
                  state={
                    selected.status === 'RESOLVED' || selected.status === 'CLOSED'
                      ? 'done'
                      : 'pending'
                  }
                  title={selected.status === 'CLOSED' ? 'Closed' : 'Resolved'}
                  subtitle={
                    selected.resolvedAt
                      ? date(selected.resolvedAt)
                      : selected.status === 'RESOLVED' || selected.status === 'CLOSED'
                        ? date(selected.updatedAt ?? selected.createdAt)
                        : 'Pending completion'
                  }
                  note={
                    selected.status === 'RESOLVED' || selected.status === 'CLOSED'
                      ? (selected.resolutionNotes ?? undefined)
                      : undefined
                  }
                  last
                />
              </View>
            </>
          ) : (
            <>
              <View style={t.card}>
                <Text style={t.small}>
                  {categories[selected.category]} · {priorities[selected.priority]}
                  {r ? ` · Room ${r.roomNumber}` : ''}
                </Text>
                <Text style={t.heading}>{selected.title}</Text>
                <Text style={t.small}>Submitted on {date(selected.createdAt)}</Text>
                <View style={t.line} />
                <Text style={t.body}>{selected.description}</Text>
              </View>
              {selected.resolutionNotes && (
                <View style={t.info}>
                  <View style={t.row}>
                    <Text style={t.link}>Latest Owner Update</Text>
                    {selected.updatedAt ? (
                      <Text style={[t.small, { color: colors.link }]}>
                        {date(selected.updatedAt)}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[t.body, { color: colors.link }]}>{selected.resolutionNotes}</Text>
                </View>
              )}
              {selected.resolvedAt && (
                <View style={t.card}>
                  <Pair label="Resolved On">{date(selected.resolvedAt)}</Pair>
                </View>
              )}
            </>
          )}
        </Sheet>
      )}
    </Page>
  );
}

function TimelineStep({
  state,
  title,
  subtitle,
  note,
  last,
}: {
  state: 'done' | 'current' | 'pending';
  title: string;
  subtitle: string;
  note?: string;
  last: boolean;
}) {
  const bg = state === 'done' ? '#ECFDF5' : state === 'current' ? colors.primary : '#F3F4F6';
  const titleColor =
    state === 'current' ? colors.link : state === 'pending' ? colors.muted : colors.ink;
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'stretch' }}>
      <View style={{ alignItems: 'center', width: 36 }}>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: bg,
            borderWidth: state === 'pending' ? 1 : 0,
            borderColor: colors.line,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {state === 'done' ? (
            <Check size={16} color={colors.success} />
          ) : state === 'current' ? (
            <Wrench size={15} color="#fff" />
          ) : (
            <Circle size={14} color="#9CA3AF" />
          )}
        </View>
        {!last && (
          <View
            style={{
              width: 2,
              flex: 1,
              minHeight: 20,
              backgroundColor: state === 'done' ? '#A7F3D0' : colors.line,
              marginVertical: 4,
            }}
          />
        )}
      </View>
      <View style={{ flex: 1, gap: 2, paddingBottom: last ? 0 : 20 }}>
        <Text style={[t.title, { fontSize: 15, color: titleColor }]}>{title}</Text>
        <Text style={t.small}>{subtitle}</Text>
        {note ? (
          <Text style={[t.body, { fontSize: 13, marginTop: 4 }]}>Owner update: {note}</Text>
        ) : null}
      </View>
    </View>
  );
}
