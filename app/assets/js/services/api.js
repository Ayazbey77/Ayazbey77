/**
 * Sunucu API istemcisi (PHP + MySQL). Sunucu yapılandırılmamışsa uygulama yerel modda çalışmaya devam eder.
 */
const BASE = (document.querySelector('meta[name="app-base"]')?.content || './').replace(/\/?$/, '/');
let csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';

async function call(action, { method = 'GET', body = null, form = null } = {}) {
  const url = `${BASE}api/?r=${encodeURIComponent(action)}`;
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf;
  let payload;
  if (form) payload = form;
  else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin' });
  } catch (e) {
    throw Object.assign(new Error('Sunucuya ulaşılamadı.'), { offline: true });
  }
  let data = null;
  try { data = await res.json(); } catch { /* JSON değil */ }
  if (data && data.csrf) csrf = data.csrf;
  if (!res.ok || !data || data.ok === false) {
    const err = new Error((data && data.error) || `Sunucu hatası (${res.status})`);
    err.status = res.status; err.offline = !data;
    throw err;
  }
  return data;
}

export const api = {
  health: () => call('health'),
  me: () => call('auth.me'),
  register: (email, password, name) => call('auth.register', { method: 'POST', body: { email, password, name } }),
  login: (email, password) => call('auth.login', { method: 'POST', body: { email, password } }),
  logout: () => call('auth.logout', { method: 'POST', body: {} }),
  listProjects: () => call('projects.list'),
  getProject: (id) => call('projects.get&id=' + encodeURIComponent(id)),
  saveProject: (project) => call('projects.save', { method: 'POST', body: { id: project.serverId || null, name: project.name, building_type: project.buildingType, data: project, share_with_firm: !!project.shareWithFirm } }),
  deleteProject: (id) => call('projects.delete', { method: 'POST', body: { id } }),
  versions: (id) => call('projects.versions&id=' + encodeURIComponent(id)),
  firm: () => call('firm.get'),
  firmCreate: (name) => call('firm.create', { method: 'POST', body: { name } }),
  firmInvite: (email) => call('firm.invite', { method: 'POST', body: { email } }),
  firmJoin: (code) => call('firm.join', { method: 'POST', body: { code } }),
  firmLeave: () => call('firm.leave', { method: 'POST', body: {} }),
  jobs: () => call('jobs.list'),
  backup: () => call('jobs.backup', { method: 'POST', body: {} }),
  readNotes: () => call('jobs.read', { method: 'POST', body: {} }),
  downloadUrl: (id) => `${BASE}api/?r=jobs.download&id=${encodeURIComponent(id)}`,
  uploadDocument: (file, projectId, docType) => {
    const fd = new FormData();
    fd.append('file', file);
    if (projectId) fd.append('project_id', projectId);
    fd.append('doc_type', docType || 'imar');
    return call('documents.upload', { method: 'POST', form: fd });
  },
};
