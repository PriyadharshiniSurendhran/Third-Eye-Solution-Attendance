import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, AppState, KeyboardAvoidingView, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { createApi } from './api';

const address = process.env.EXPO_PUBLIC_API_URL;
const request = createApi(address);
const sessionKey = 'staff.employee.session';
const tabs = ['Home', 'Attendance', 'Tasks', 'Leave', 'Inbox', 'Account'];
const requestTypes = ['Full-Day Leave', 'Half-Day Leave', 'Short-Time Permission', 'Late Arrival Permission', 'Early Departure Permission'];
const taskActions = ['Assigned', 'In Progress', 'Rejected'];
const accepted = ['application/pdf', 'image/png', 'image/jpeg'];

function localDate(zone, offset = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const midnight = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day));
  return new Date(midnight + offset * 86400000).toISOString().slice(0, 10);
}
function time(value, zone, withDate = false) {
  return value ? new Intl.DateTimeFormat('en-IN', {
    timeZone: zone, ...(withDate ? { dateStyle: 'medium' } : {}), timeStyle: 'short',
  }).format(new Date(value)) : '—';
}
function Button({ label, onPress, disabled, secondary = false }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
  </Pressable>;
}
function Field({ label, multiline, secret, ...props }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text>
    <TextInput accessibilityLabel={label} style={[styles.input, multiline && styles.multiline]}
      placeholderTextColor="#68758b" multiline={multiline} secureTextEntry={secret}
      autoCapitalize="none" autoCorrect={false} {...props} />
  </View>;
}
function Card({ title, children }) {
  return <View style={styles.card}><Text style={styles.cardTitle}>{title}</Text>{children}</View>;
}
function Empty({ children }) { return <Text style={styles.muted}>{children}</Text>; }
function Status({ children }) { return <Text style={styles.status}>{children}</Text>; }

async function pickFile(types = accepted) {
  const result = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const file = new File(asset.uri);
  if (file.size > 10000000) throw new Error('Choose a file under 10 MB.');
  const inferred = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
  const mime = types.includes(asset.mimeType) ? asset.mimeType : inferred[asset.name.split('.').pop().toLowerCase()];
  if (!types.includes(mime)) throw new Error('Choose an allowed file type.');
  return { name: asset.name, mime, data: await file.base64() };
}

function PasswordForm({ mandatory, busy, onSave }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  return <Card title={mandatory ? 'Choose a new password' : 'Change password'}>
    {mandatory && <Empty>Update your temporary password to continue.</Empty>}
    <Field label="Current password" secret value={current} onChangeText={setCurrent} autoComplete="current-password" />
    <Field label="New password" secret value={password} onChangeText={setPassword} autoComplete="new-password" maxLength={128} />
    <Field label="Confirm new password" secret value={repeat} onChangeText={setRepeat} maxLength={128} />
    {repeat && repeat !== password ? <Empty>Passwords must match.</Empty> : null}
    <Button label="Update password" disabled={busy || !current || password.length < 12 || password !== repeat}
      onPress={() => onSave({ current, password }, () => { setCurrent(''); setPassword(''); setRepeat(''); })} />
  </Card>;
}
function SignIn({ busy, onSignIn }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  return <Card title="Employee sign-in">
    <Empty>Use the same employee ID and password as the Staff Management website.</Empty>
    <Field label="Employee ID" value={username} onChangeText={setUsername} autoComplete="username" />
    <Field label="Password" secret value={password} onChangeText={setPassword} autoComplete="current-password" />
    <Button label="Sign in" disabled={busy || !username.trim() || !password}
      onPress={() => onSignIn({ username: username.trim(), password })} />
  </Card>;
}
function Home({ data, zone }) {
  const row = data.daily[0];
  return <>
    <Card title="Today’s attendance">
      <Status>{row?.status || 'Off schedule'}</Status>
      <Text style={styles.body}>Shift {data.settings.start}–{data.settings.end}</Text>
      <Text style={styles.body}>Check-in {time(row?.check_in, zone)} · Check-out {time(row?.check_out, zone)}</Text>
      {row?.late > 0 && <Empty>{row.late} minutes late</Empty>}
    </Card>
    <Card title="Your work">
      <Text style={styles.body}>{data.tasks.filter(task => task.status !== 'Verified').length} open tasks</Text>
      <Text style={styles.body}>{data.requests.filter(item => item.status === 'Pending').length} pending leave or permission requests</Text>
    </Card>
  </>;
}
function Attendance({ data, zone, days, onRange, busy }) {
  return <>
    <View style={styles.row}>{[7, 30].map(value => <Button key={value} label={value + ' days'} secondary={days !== value}
      disabled={busy} onPress={() => onRange(value)} />)}</View>
    {data.length === 0 && <Empty>No attendance records in this period.</Empty>}
    {data.map(row => <Card key={row.date} title={row.date}>
      <Status>{row.status}</Status>
      <Text style={styles.body}>In {time(row.check_in, zone)} · Out {time(row.check_out, zone)}</Text>
      <Empty>Late {row.late} min · Overtime {row.overtime} min</Empty>
    </Card>)}
  </>;
}
function TaskCard({ item, zone, busy, act, send }) {
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  return <Card title={item.title}>
    <Status>{item.display_status}</Status>
    <Empty>{item.priority} priority · Due {time(item.due, zone, true)}</Empty>
    <Text style={styles.body}>{item.description}</Text>
    {item.review_comment && <Text style={styles.body}>Review · {item.review_comment}</Text>}
    {item.status === 'Assigned' && <Button label="Start task" secondary disabled={busy}
      onPress={() => act('/tasks/progress', { id: item.id }, 'Task started.')} />}
    {taskActions.includes(item.status) && <Button label={open ? 'Close submission' : item.status === 'Rejected' ? 'Resubmit' : 'Submit work'}
      secondary disabled={busy} onPress={() => setOpen(!open)} />}
    {open && taskActions.includes(item.status) && <>
      <Field label="Completion details" multiline value={description} onChangeText={setDescription} maxLength={5000} />
      <Button label={file?.name || (item.mandatory ? 'Attach required report' : 'Attach report')} secondary disabled={busy}
        onPress={() => send(async () => { const chosen = await pickFile(); if (chosen) setFile(chosen); })} />
      <Button label="Send submission" disabled={busy || !description.trim() || Boolean(item.mandatory && !file)}
        onPress={() => act('/tasks/submit', { id: item.id, description, file }, 'Submission sent.', () => {
          setOpen(false); setDescription(''); setFile(null);
        })} />
    </>}
  </Card>;
}
function Leave({ data, zone, busy, act, send }) {
  const [type, setType] = useState(requestTypes[0]);
  const [start, setStart] = useState(localDate(zone));
  const [end, setEnd] = useState(localDate(zone));
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [reason, setReason] = useState('');
  const [file, setFile] = useState(null);
  const timed = type !== requestTypes[0];
  return <>
    <Card title="New request">
      <View style={styles.row}>{requestTypes.map(value => <Button key={value} label={value} secondary={type !== value}
        onPress={() => setType(value)} disabled={busy} />)}</View>
      <Field label="Start date (YYYY-MM-DD)" value={start} onChangeText={setStart} />
      <Field label="End date (YYYY-MM-DD)" value={end} onChangeText={setEnd} />
      {timed && <>
        <Field label="Start time (HH:MM)" value={startTime} onChangeText={setStartTime} />
        <Field label="End time (HH:MM)" value={endTime} onChangeText={setEndTime} />
      </>}
      <Field label="Reason" multiline value={reason} onChangeText={setReason} maxLength={3000} />
      <Button label={file?.name || 'Attach supporting file'} secondary disabled={busy}
        onPress={() => send(async () => { const chosen = await pickFile(); if (chosen) setFile(chosen); })} />
      <Button label="Submit request" disabled={busy || !start || !end || !reason.trim() || (timed && (!startTime || !endTime))}
        onPress={() => act('/requests', { type, start_date: start, end_date: end, reason, file,
          ...(timed && { start_time: startTime, end_time: endTime }) }, 'Request sent.', () => { setReason(''); setFile(null); })} />
    </Card>
    {data.map(item => <Card key={item.id} title={item.type}>
      <Status>{item.status}</Status>
      <Empty>{item.start_date} to {item.end_date}</Empty>
      {item.comment && <Text style={styles.body}>{item.comment}</Text>}
      {item.status === 'Pending' && <Button label="Cancel request" secondary disabled={busy}
        onPress={() => act('/requests/cancel', { id: item.id }, 'Request cancelled.')} />}
    </Card>)}
  </>;
}
function Account({ user, busy, onProfile, onPassword, onLogout, send }) {
  const [phone, setPhone] = useState(user.phone || '');
  const [email, setEmail] = useState(user.email || '');
  const [photo, setPhoto] = useState(null);
  return <>
    <Card title={user.name}>
      <Empty>{[user.username, user.designation, user.department].filter(Boolean).join(' · ')}</Empty>
      <Field label="Phone" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
      <Field label="Email" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <Button label={photo?.name || 'Choose profile photo'} secondary disabled={busy}
        onPress={() => send(async () => {
          const chosen = await pickFile(['image/png', 'image/jpeg']); if (chosen) setPhoto(chosen);
        })} />
      <Button label="Save profile" disabled={busy} onPress={() => onProfile({ phone, email, photo }, () => setPhoto(null))} />
    </Card>
    <PasswordForm busy={busy} onSave={onPassword} />
    <Button label="Sign out" secondary disabled={busy} onPress={onLogout} />
  </>;
}

function EmployeeApp() {
  const [session, setSession] = useState(null);
  const [phase, setPhase] = useState('loading');
  const [section, setSection] = useState('Home');
  const [days, setDays] = useState(7);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const running = useRef(false);
  const token = session?.token;
  const zone = session?.timezone || 'Asia/Kolkata';
  const sectionKey = section + ':' + days;

  async function clearSession() {
    await SecureStore.deleteItemAsync(sessionKey);
    setSession(null);
    setResult(null);
    setSection('Home');
    setPhase('ready');
  }
  async function loadSession(key) {
    const info = await request('/me', { token: key });
    if (info.user.role !== 'EMPLOYEE') throw new Error('Use an employee account. Admin accounts sign in on the website.');
    setSession({ ...info, token: key });
  }
  async function restore() {
    setPhase('loading');
    setMessage(null);
    try {
      const stored = await SecureStore.getItemAsync(sessionKey);
      const key = stored && JSON.parse(stored).origin === address ? JSON.parse(stored).token : null;
      if (key) await loadSession(key);
      setPhase('ready');
    } catch (error) {
      if (error.status === 401) await clearSession();
      else setPhase('retry');
      setMessage({ text: error.message, error: true });
    }
  }
  useEffect(() => { restore(); }, []);

  async function send(operation) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    try { await operation(); }
    catch (error) {
      if (error.status === 401 && token) await clearSession();
      setMessage({ text: error.message, error: true });
    } finally {
      setBusy(false);
      running.current = false;
    }
  }
  const urls = {
    Home: '/dashboard',
    Attendance: '/attendance?from=' + localDate(zone, 1 - days) + '&to=' + localDate(zone),
    Tasks: '/tasks',
    Leave: '/requests',
    Inbox: '/notifications',
  };
  const path = urls[section];
  async function refreshSection() {
    if (path) setResult({ key: sectionKey, data: await request(path, { token }) });
  }
  useEffect(() => {
    if (!token || session.user.must_change || !path) return;
    let active = true;
    async function refresh() {
      try {
        const data = await request(path, { token });
        if (active) setResult({ key: sectionKey, data });
      } catch (error) {
        if (!active) return;
        if (error.status === 401) await clearSession();
        if (active) setMessage({ text: error.message, error: true });
      }
    }
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => { active = false; subscription.remove(); };
  }, [token, session?.user.must_change, path, sectionKey]);

  function signIn(fields) {
    return send(async () => {
      const auth = await request('/login', { body: { ...fields, client: 'native' } });
      if (auth.user.role !== 'EMPLOYEE') {
        await request('/logout', { token: auth.token, body: {} }).catch(() => {});
        throw new Error('Use an employee ID. Administrator sign-in is available on the website.');
      }
      try {
        await SecureStore.setItemAsync(sessionKey, JSON.stringify({ origin: address, token: auth.token }));
        await loadSession(auth.token);
      } catch (error) {
        await SecureStore.deleteItemAsync(sessionKey);
        await request('/logout', { token: auth.token, body: {} }).catch(() => {});
        throw error;
      }
    });
  }
  function logout() {
    return send(async () => {
      await request('/logout', { token, body: {} });
      await clearSession();
    });
  }
  function password(body, done) {
    return send(async () => {
      await request('/password', { body, token });
      done();
      await loadSession(token);
      setMessage({ text: 'Password updated.' });
    });
  }
  function act(endpoint, body, confirmation, done) {
    return send(async () => {
      await request(endpoint, { body, token });
      done?.();
      setMessage({ text: confirmation });
      await refreshSection();
    });
  }

  const user = session?.user;
  const canNavigate = user && !user.must_change;
  const data = result?.key === sectionKey ? result.data : null;

  function content() {
    if (phase === 'loading') return <ActivityIndicator accessibilityLabel="Loading session" color="#4544bf" />;
    if (phase === 'retry') return <Button label="Retry connection" onPress={restore} />;
    if (!user) return <SignIn busy={busy} onSignIn={signIn} />;
    if (user.must_change) return <>
      <PasswordForm mandatory busy={busy} onSave={password} />
      <Button label="Sign out" secondary disabled={busy} onPress={logout} />
    </>;
    if (section === 'Account') return <Account user={user} busy={busy} onPassword={password} onLogout={logout} send={send}
      onProfile={(body, done) => send(async () => {
        await request('/profile', { token, body });
        done();
        await loadSession(token);
        setMessage({ text: 'Profile saved.' });
      })} />;
    if (!data) return message?.error ? null : <ActivityIndicator accessibilityLabel="Loading page" color="#4544bf" />;
    switch (section) {
      case 'Home': return <Home data={data} zone={zone} />;
      case 'Attendance': return <Attendance data={data} zone={zone} days={days} onRange={setDays} busy={busy} />;
      case 'Tasks': return data.length ? data.map(item => <TaskCard key={item.id} {...{ item, zone, busy, act, send }} />)
        : <Empty>No assigned tasks.</Empty>;
      case 'Leave': return <Leave {...{ data, zone, busy, act, send }} />;
      case 'Inbox': return <>
        <Button label="Mark all as read" secondary disabled={busy || !data.some(note => !note.read)}
          onPress={() => act('/notifications/read', {}, 'Inbox marked as read.')} />
        {data.length ? data.map(note => <Card key={note.id} title={note.message}>
          <Empty>{time(note.created, zone, true)}</Empty>
          {!note.read && <Status>Unread</Status>}
        </Card>) : <Empty>No notifications.</Empty>}
      </>;
    }
  }

  return <SafeAreaView style={styles.shell}>
    <KeyboardAvoidingView style={styles.shell} behavior="height">
      <View style={styles.header}>
        <Text style={styles.brand}>Staff Management</Text>
        <Text style={styles.headerText}>{user ? user.name : 'Employee app'}</Text>
      </View>
      {canNavigate && <View style={styles.tabs}>
        {tabs.map(tab => <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: tab === section }}
          disabled={busy} onPress={() => { setSection(tab); setMessage(null); }}
          style={[styles.tab, tab === section && styles.selectedTab]}>
          <Text style={[styles.tabText, tab === section && styles.selectedText]}>{tab}</Text>
        </Pressable>)}
      </View>}
      <ScrollView key={section} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {canNavigate && <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.heading}>{section}</Text>
          {path && <Button label="Refresh" secondary disabled={busy} onPress={() => send(refreshSection)} />}
        </View>}
        {message && <Text accessibilityLiveRegion="polite" style={[styles.message, message.error && styles.error]}>
          {message.text}
        </Text>}
        {content()}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
export default function App() {
  return <SafeAreaProvider><EmployeeApp /></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: '#f5f7fb' },
  header: { backgroundColor: '#171c37', paddingHorizontal: 20, paddingVertical: 16, gap: 2 },
  brand: { fontSize: 22, color: '#fff', fontWeight: '800' },
  headerText: { fontSize: 14, color: '#d1d9f2' },
  tabs: { backgroundColor: '#fff', flexDirection: 'row', flexWrap: 'wrap', padding: 8, gap: 4, borderBottomWidth: 1, borderColor: '#e1e6ef' },
  tab: { paddingVertical: 10, paddingHorizontal: 8, minHeight: 44, justifyContent: 'center', borderRadius: 8 },
  selectedTab: { backgroundColor: '#efefff' },
  tabText: { color: '#40516a', fontSize: 14, fontWeight: '600' },
  selectedText: { color: '#3736a4' },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heading: { color: '#192334', fontSize: 29, fontWeight: '800' },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e1e6ef', borderRadius: 14, padding: 16, gap: 10 },
  cardTitle: { color: '#192334', fontSize: 19, fontWeight: '750' },
  body: { color: '#24334a', fontSize: 16, lineHeight: 23 },
  label: { color: '#35445b', fontSize: 14, fontWeight: '650' },
  muted: { color: '#56657d', fontSize: 14, lineHeight: 21 },
  status: { color: '#3736a4', backgroundColor: '#efefff', alignSelf: 'flex-start', borderRadius: 12, paddingVertical: 4, paddingHorizontal: 9, fontWeight: '700' },
  field: { gap: 5 },
  input: { color: '#192334', borderWidth: 1, borderColor: '#cbd4e4', backgroundColor: '#fff', borderRadius: 8, minHeight: 48, paddingHorizontal: 11, fontSize: 16 },
  multiline: { minHeight: 88, textAlignVertical: 'top', paddingTop: 11 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { backgroundColor: '#4544bf', borderWidth: 1, borderColor: '#4544bf', borderRadius: 9, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 11, paddingVertical: 7 },
  buttonText: { color: '#fff', fontSize: 14, textAlign: 'center', fontWeight: '700' },
  secondary: { backgroundColor: '#fff', borderColor: '#cbd4e4' },
  secondaryText: { color: '#353390' },
  disabled: { opacity: 0.52 },
  message: { backgroundColor: '#e3f6ec', color: '#12634a', padding: 12, borderRadius: 8, fontSize: 15 },
  error: { backgroundColor: '#ffe9ed', color: '#8d2037' },
});
