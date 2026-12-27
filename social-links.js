/* An agency's own social media pages: the names and signs on its page, and the links typed in the form.
 * The signs are drawn here in one colour, so nothing is loaded from the networks. The server checks every link again. */
export const NETS = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube']];
export const SIGNS = {
  facebook: 'M14 21v-7h3l.5-3.5H14V8.5c0-1 .5-1.7 1.8-1.7h1.9V3.6a16 16 0 0 0-2.5-.2c-2.7 0-4.2 1.6-4.2 4.5v2.6H8V14h3v7',
  instagram: 'M8 3.5h8A4.5 4.5 0 0 1 20.5 8v8a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 16V8A4.5 4.5 0 0 1 8 3.5zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM17 7h.01',
  tiktok: 'M13.5 3.5v11.7a3.8 3.8 0 1 1-3.8-3.8M13.5 3.5c.3 2.8 2.3 4.8 5.5 5', linkedin: 'M5.5 10v9M5.5 5.5h.01M10.5 19v-9M10.5 14a4 4 0 0 1 8 0v5',
  youtube: 'M5.5 5.5h13a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3zM10 9l5 3-5 3z' };
/** An account page, never a single post or video. The same rule is in AgentProfiles.gs and worker.ts. */
const PAGE = /^https:\/\/www\.(?:facebook\.com\/(?:(?!.*\.php)[A-Za-z0-9][A-Za-z0-9.]{1,79}|profile\.php\?id=\d{5,20}|share\/[\w-]{5,40}|(?:p|people|pages)\/[\w.%-]{1,120}(?:\/\d{5,20})?)|instagram\.com\/[A-Za-z0-9_][A-Za-z0-9._]{0,29}|tiktok\.com\/@[\w.]{2,30}|linkedin\.com\/(?:company|in)\/[\w.%-]{2,120}|youtube\.com\/(?:@[\w.%-]{3,120}|channel\/UC[\w-]{22}|(?:c|user)\/[\w.%-]{1,120}))$/;
const NAME_PAGE = { facebook: '', instagram: '', tiktok: '@', youtube: '@' };

/** The safe link for what was typed: a full link, or a name like @lankahomes. '' when it is not a page on that network. */
export function socialLink(id, text) {
  let s = String(text || '').trim();
  const name = /^@?([\w.-]{2,60})$/.exec(s);
  if (name && id in NAME_PAGE && (s[0] === '@' || !/^www\.|\.com$/i.test(s))) s = `https://www.${id}.com/${NAME_PAGE[id]}${name[1]}`;
  s = s.replace(/^(?:https?:\/\/)?(?:[a-z-]+\.)?(?:(facebook|instagram|tiktok|linkedin|youtube)|fb)\.com\//i, (_, net) => `https://www.${(net || 'facebook').toLowerCase()}.com/`);
  s = (/\/profile\.php\?/.test(s) ? s.replace(/\?.*?\b(id=\d+).*$/, '?$1') : s.replace(/[?#].*$/, '')).replace(/\/+$/, '');
  return PAGE.test(s) && s.startsWith(`https://www.${id}.com/`) ? s : '';
}
/** What to show for a saved link: { id, net, name, url }, or null for anything that is not one of these pages. */
export function socialOf(url) {
  const s = String(url || ''), sample = /^#social-(\w+)$/.exec(s), id = sample ? sample[1] : (PAGE.exec(s) && /^https:\/\/www\.(\w+)/.exec(s)[1]), net = (NETS.find(n => n[0] === id) || [])[1];
  if (!net) return null;
  if (sample) return { id, net, name: '@youragency', url: s };
  const path = s.slice(`https://www.${id}.com/`.length), last = /^(?:profile\.php|share\/|channel\/)/.test(path) ? '' : path.replace(/^(?:p|people|pages|company|in|c|user)\//, '').replace(/\/\d+$/, '');
  let name = last; try { name = decodeURIComponent(last); } catch { /* shown as it is */ }
  // A link without a readable name shows the network's name.
  return { id, net, url: s, name: !name ? net : /^(?:company|in|c|user|p|people|pages)\//.test(path) ? name.replace(/-/g, ' ') : '@' + name.replace(/^@/, '') };
}
/** The form's boxes with something in them that is not a page on that network. */
export const socialProblems = social => NETS.map(n => n[0]).filter(id => String((social || {})[id] || '').trim() && !socialLink(id, social[id]));
/** The links to send, one for each network. */
export const socialList = social => NETS.map(([id]) => socialLink(id, (social || {})[id])).filter(Boolean);

export function createSocial(React) {
  const h = React.createElement;
  const Sign = ({ id }) => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: SIGNS[id] }));
  /** The names on an agency's page. Nothing when it gave none. */
  function SocialNames({ links }) {
    const all = (Array.isArray(links) ? links : []).map(socialOf).filter(Boolean);
    return all.length ? h('ul', { className: 'ag-social', 'aria-label': 'Social media' }, all.map(s => h('li', { key: s.url }, h('a', { href: s.url, 'aria-label': s.name === s.net ? s.net : `${s.net}: ${s.name}`, ...(s.url[0] === '#' ? {} : { target: '_blank', rel: 'noopener noreferrer nofollow' }) },
      h(Sign, { id: s.id }), h('span', null, s.name))))) : null;
  }
  /** The form's step: tap a network, then write its name or link. `value` holds only the open networks. */
  function SocialFields({ value, onChange, wrong }) {
    const box = React.useRef(null);
    const toggle = id => { const open = id in value; onChange(old => { const next = { ...old }; if (open) delete next[id]; else next[id] = ''; return next; }); if (!open) requestAnimationFrame(() => requestAnimationFrame(() => box.current?.querySelector('#ag-net-' + id)?.focus())); };
    return h('div', { ref: box, className: 'ag-people' },
      h('div', { className: 'ag-choices', role: 'group', 'aria-label': 'Your social media' }, NETS.map(([id, net]) => h('button', { key: id, type: 'button', className: 'ag-choice' + (id in value ? ' is-on' : ''), 'aria-pressed': id in value, onClick: () => toggle(id) }, h(Sign, { id }), net))),
      NETS.filter(([id]) => id in value).map(([id, net]) => { const url = socialLink(id, value[id]), bad = wrong.includes(id);
        return h('div', { key: id, className: 'ag-field' }, h('label', { htmlFor: 'ag-net-' + id }, id === 'linkedin' ? 'LinkedIn link' : `${net} name or link`),
          h('input', { id: 'ag-net-' + id, name: 'social', value: value[id], maxLength: 250, autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, placeholder: id === 'linkedin' ? 'linkedin.com/company/your-agency' : '@youragency', 'aria-invalid': bad || undefined, onChange: e => { const text = e.target.value; onChange(old => ({ ...old, [id]: text })); } }),
          bad ? h('small', { className: 'ag-wrong' }, id === 'linkedin' ? 'Copy the link of your LinkedIn page and paste it here.' : `Write your ${net} name, or paste the link of your page.`)
            : url && h('small', null, h('a', { href: url, target: '_blank', rel: 'noopener noreferrer nofollow' }, `Open ${socialOf(url).name} to check it`))); }));
  }
  return { SocialNames, SocialFields };
}
