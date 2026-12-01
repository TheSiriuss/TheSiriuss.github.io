export const vurl = (u) => (window.__V ? u + (u.includes('?') ? '&' : '?') + 'v=' + window.__V : u);
