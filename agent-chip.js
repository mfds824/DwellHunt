// "My profile" in the top bar: a signed-in agent's photo, opening a small menu: dashboard, edit profile, public page and
// sign out. Shown only while an agent is signed in on this device. A waiting applicant has no public page yet.
import { loadAgentSession, clearAgentSession, agentCall } from './agent-portal.js?v=20261228-ag12';
import { loadAgent, initials, openAgentDashboard } from './agent-profiles.js?v=20261228-ag12';

const safePhoto = url => typeof url === 'string' && /^https:\/\/res\.cloudinary\.com\//.test(url) ? url : '';

/** React component. `react` is passed in so both the homepage and the compiled app header can use it.
 * `inMenu` draws the same choices as a block that opens inside the side menu. */
export function AgentChip({ react: React, inMenu = false }) {
  const h = React.createElement;
  const [session, setSession] = React.useState(() => loadAgentSession());
  const [photo, setPhoto] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const box = React.useRef(null);
  React.useEffect(() => {
    // Sign-in and sign-out on this page send "dh-agent-session"; other tabs change storage.
    const sync = () => setSession(loadAgentSession());
    window.addEventListener('dh-agent-session', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('dh-agent-session', sync); window.removeEventListener('storage', sync); };
  }, []);
  const id = session && session.agent && session.agent.id;
  const pending = !!session && !!session.agent && session.agent.status === 'pending';
  React.useEffect(() => {
    if (!id || pending) { setPhoto(''); return; }
    let live = true;
    loadAgent(id).then(a => { if (live) setPhoto(a ? safePhoto(a.logo) : ''); });
    return () => { live = false; };
  }, [id, pending]);
  React.useEffect(() => {
    if (!open) return;
    const outside = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const escape = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  if (!id) return null;
  const name = session.agent.name || session.agent.agency || 'My profile';
  const signOut = async () => {
    setOpen(false);
    try { await agentCall('signout', { session: session.session }); } catch { /* the saved sign-in is removed either way */ }
    clearAgentSession();
    location.assign(location.pathname);
  };
  const item = (label, onClick) => h('button', { type: 'button', role: inMenu ? undefined : 'menuitem', onClick: () => { setOpen(false); onClick(); } }, label);
  const face = h('span', { className: 'dh-my-profile-photo', 'aria-hidden': 'true' }, photo ? h('img', { src: photo, alt: '' }) : initials(name));
  const items = [
    item('My dashboard', () => openAgentDashboard()),
    item('Edit profile', () => openAgentDashboard('profile')),
    !pending && item('View public page', () => {
      // On the homepage the profile opens over the page; elsewhere the homepage loads with the profile open.
      if (document.querySelector('.dh-home-header')) location.hash = 'agent=' + id;
      else location.assign(location.pathname + '?me=' + Date.now().toString(36) + '#agent=' + id);
    }),
    item('Sign out', signOut)];
  if (inMenu) return h('details', { className: 'dh-me' },
    h('summary', null, face, h('span', { className: 'dh-me-name' }, name, h('small', null, 'My profile')),
      h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M6 9l6 6 6-6' }))),
    h('div', null, ...items));
  return h('div', { ref: box, className: 'dh-my-profile-wrap' },
    h('button', { type: 'button', className: 'dh-my-profile', title: `My profile · ${name}`, 'aria-label': 'My profile menu',
      'aria-haspopup': 'menu', 'aria-expanded': open, onClick: () => setOpen(v => !v) },
      face,
      h('span', { className: 'dh-my-profile-label' }, 'My profile ▾')),
    open && h('div', { role: 'menu', className: 'dh-my-menu' },
      h('p', null, name),
      ...items));
}
