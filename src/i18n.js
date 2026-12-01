/* Simple i18n: English is the source text, other languages translate it. Missing text falls back to English. */
import DICT from './i18n-dict';

const KEY = 'panel_lang';
let cur = 'en';
try { cur = localStorage.getItem(KEY) || 'en'; } catch { /* storage blocked */ }
if (cur !== 'en' && !DICT[cur]) cur = 'en';

export const LANGS = [
  ['en', 'English'], ['hi', 'हिन्दी'], ['bn', 'বাংলা'], ['te', 'తెలుగు'], ['mr', 'मराठी'],
  ['ta', 'தமிழ்'], ['gu', 'ગુજરાતી'], ['kn', 'ಕನ್ನಡ'], ['ml', 'മലയാളം'], ['pa', 'ਪੰਜਾਬੀ'],
];

export function t(s, v) {
  let r = (cur !== 'en' && DICT[cur]?.[s]) || s;
  if (v) r = r.replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
  return r;
}
export function setLang(l) {
  cur = DICT[l] || l === 'en' ? l : 'en';
  try { localStorage.setItem(KEY, cur); } catch { /* storage blocked */ }
  document.documentElement.lang = cur;
}
export const getLang = () => cur;
